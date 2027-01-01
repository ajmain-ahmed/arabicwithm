import copy
import tempfile
import unittest
from pathlib import Path
from whisperx_worker import cache_key, source_revision, validate_source, validate_words, atomic_json, execute_source


class SafetyTests(unittest.TestCase):
    def source(self):
        value = {'youtube_id':'abcdefghij0','authorised':True,'permission_reference':'owner-confirmed','language':'ar','segments':[{'position':0,'text':'أَهْلًا بِكَ','start':1,'end':3}]}
        value['source_revision'] = source_revision(value)
        return value

    def test_diacritics_and_original_strings_are_preserved(self):
        result = validate_words('أَهْلًا بِكَ',[{'word':'أهلا','start':1,'end':1.5,'score':.9},{'word':'بك','start':2,'end':2.5,'score':.8}],1,3)
        self.assertEqual([w['text'] for w in result],['أَهْلًا','بِكَ'])
        self.assertEqual(result[1]['start']-result[0]['end'],.5)

    def test_interpolation_missing_scores_and_overlaps_are_rejected(self):
        for result in [[{'word':'أهلا','start':1,'end':2}], [{'word':'أهلا','start':1,'end':2,'score':.8},{'word':'بك','start':1.5,'end':2.2,'score':.8}], [{'word':'أهلا','start':float('nan'),'end':2,'score':.8},{'word':'بك','start':2,'end':2.5,'score':.8}]]:
            with self.assertRaises(ValueError):validate_words('أَهْلًا بِكَ',result,1,3)

    def test_content_and_permission_changes_are_not_silently_accepted(self):
        source=self.source();validate_source(source)
        source['segments'][0]['text']='نص مختلف'
        with self.assertRaises(ValueError):validate_source(source)
        source=self.source();source['authorised']=False
        with self.assertRaises(ValueError):validate_source(source)

    def test_reuse_across_representations_and_invalidation(self):
        source=self.source();other=copy.deepcopy(source);other['source_id']='another-representation'
        self.assertEqual(cache_key(source,'audio-A','model-A'),cache_key(other,'audio-A','model-A'))
        self.assertNotEqual(cache_key(source,'audio-A','model-A'),cache_key(source,'audio-B','model-A'))
        self.assertNotEqual(cache_key(source,'audio-A','model-A'),cache_key(source,'audio-A','model-B'))
        self.assertEqual(source,self.source())

    def test_atomic_output_does_not_touch_source(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'result.json';atomic_json(path,{'state':'review'})
            self.assertTrue(path.is_file());self.assertFalse(path.with_suffix('.tmp').exists())

    def test_alignment_reuses_cache_without_rewriting_source_or_interpolating(self):
        class Audio:
            def __len__(self):return 48000
        class Engine:
            calls=0
            def align(self,*args,**kwargs):
                self.calls+=1
                self.options=kwargs
                return {'word_segments':[{'word':'أهلا','start':1.1,'end':1.6,'score':.9},{'word':'بك','start':2.1,'end':2.6,'score':.8}]}
        source=self.source();original=copy.deepcopy(source);engine=Engine()
        metadata={'dictionary':set('أهلابك'),'device':'cpu'}
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);audio=root/'source.wav';audio.write_bytes(b'sample')
            first=execute_source(source,audio,root/'output',None,metadata,engine,Audio(),'model-A')
            second=execute_source(source,audio,root/'output',None,metadata,engine,Audio(),'model-A')
            self.assertEqual(first['state'],'review');self.assertEqual(second['state'],'reused')
            self.assertEqual(engine.calls,1);self.assertEqual(engine.options['interpolate_method'],'ignore')
            self.assertEqual(source,original)
            # Simulate interruption before the final source result was retained.
            Path(first['file']).unlink()
            execute_source(source,audio,root/'output',None,metadata,engine,Audio(),'model-A')
            self.assertEqual(engine.calls,1)
            audio.write_bytes(b'changed sample')
            execute_source(source,audio,root/'output',None,metadata,engine,Audio(),'model-A')
            self.assertEqual(engine.calls,2)


if __name__=='__main__':unittest.main()
