# Admin cleanup and Phrase Library audit — 15 December 2026

Production project: `whbxgwucsoguqzpnpzjd`. This task used the Supabase skill. No schema migration was needed or applied.

## Admin

Removed Translations from the shared desktop/mobile navigation array. The guarded route, translation tables, records, API configuration, metadata worker, generation and localisation infrastructure remain. Removed cost/provider/fallback banners in metadata editors, provider labels on transcript cards and optional enrichment diagnostic panels in the ordinary editor. Grammar displays useful pending/failed counts without environment-variable/provider details. Underlying diagnostics and operational data remain available; phrase processing logs candidate/held counts on the server. Material paid-operation confirmations remain.

## Existing phrases and notes

Before: **130 phrases**. Backups retain full original rows and notes in ignored `backups/phrase-quality-2026-12-15/`, including `before-phrases.json`, source versions, discovery, reviewed/held candidates and exact SQL batches. Existing Notes contained 124 backfill/engineering descriptions and one literal gloss. All **125 poor notes** were removed or replaced. **30 existing phrases** now have reviewed practical usage guidance; **100 existing notes** are empty. Arabic, IDs, English, transliteration, CEFR and word glosses were preserved.

After additions: **160 phrases**, **49 contextual notes**, **111 empty notes** (including 11 new entries). No existing Phrase was deleted. The original 130-record content hash, excluding Notes and updated_at, remains `a64020b2540853aed61d1704549eef86`.

## Historical scan

| Source | Records discovered | Records inspected/scanned | New phrases attributed |
|---|---:|---:|---:|
| Books (parent metadata) | 23 | 23 | 0 |
| Chapters | 177 | 177 | 20 |
| Shows (parent metadata) | 25 | 25 | 0 |
| Episodes | 132 | 132 | 3 |
| Transcript Library | 191 | 186 eligible | 2 |
| Vocabulary entries and examples | 23,655 | 23,655 | 5 |
| Total | 24,203 | 24,198 | 30 |

All Chapters/Episodes were read without publication or completion filters. Books/Shows contribute parent metadata; their prose is counted under Chapters/Episodes. The scan also read all **13,650 segments** as transcript projections, not extra independent content. Raw/canonical/segment and Episode/Transcript mirrors were merged; **24,044 canonical documents**, **24,042 nonempty documents**, **76,110 Arabic units**. English-source Arabic translations were inspected alongside saved authored Arabic. Other JSON fields were inventoried: cover crops, timing maps, preferences, caches, suggestions, user session state and enrichment output are not independent canonical passages and were excluded from extraction.

Five transcript records were explicitly excluded under the existing eligibility policy: **four personal user imports**, **one unfinished source**. They were not marked processed. Thus this is complete for the existing eligible canonical corpus, not a claim that every stored/private/incomplete JSON record was published into the Phrase Library.

## Quality and duplicate checking

The initial narrow passage scan was expanded to include every vocabulary example. The final scan produced **2,058 distinct candidates** across **8,310 occurrences**; **6,252 repeated occurrences** were collapsed. **129 candidates matched existing phrases**. **58 expressions** passed the conservative reviewed-expression gate: **28 existing**, **30 genuinely new**. New source attribution uses one checked occurrence per expression, so the table sums to 30 without double counting.

**2,000 candidates are held for manual semantic/sense review**, including 101 existing identities and 1,899 possible additions. They were not newly inserted. Another **13 malformed lexical alternatives** were rejected before candidacy; **101 ambiguous lexical entries** are separately retained for review. These are distinct review buckets, not invented completed linguistic reviews. Full candidate context is in the private audit. Conservative discovery does not promise that a dictionary matcher finds every possible idiom in a corpus.

The matcher was expanded with reviewed B2–C2 expressions. Examples added include عَلَى قَدَمٍ وَسَاقٍ, رَجَعَ بِخُفَّيْ حُنَيْنٍ, بِشِقِّ الْأَنْفُسِ and عَلَى مَضَضٍ. An authored phrase label alone no longer crosses the automatic insertion threshold. Unknown/sense-ambiguous candidates remain held. Normalization strips optional diacritics, punctuation, tatweel and extra whitespace without collapsing distinct Arabic letters. The existing database writer serializes normalized identities; final normalized duplicate groups: **zero**. Existing curated translations and transliterations win.

## Durable processing and safety

Used existing `content_enrichment_jobs`, leases, hashes and `website_commit_enrichment`/`website_write_phrase`, with **49 bounded transactional batches**. Each source version was checked again before commit. Previously completed matching versions are skipped on retry, and a live lease aborts a conflicting batch. The first batch was verified in a rolled-back production transaction before applying. No job is marked processed before its scanned snapshot is validated and its accepted writes commit. Existing curated provenance was preserved; this additive crawl does not retire prior examples.

All **24,150 eligible source jobs** have scan results: **21,503 completed**, **2,647 warnings** identifying sources with held candidates. No Phrase jobs remain queued/processing/failed at this checkpoint. Warning status means semantic review remains, not that held candidates were approved. Historical Grammar jobs were preserved. SQL preparation is in `scripts/prepare-phrase-quality-backfill.mjs`; resumed batches are idempotent by source version. Notes updates have snapshots and compare-and-set checks.

Full-row before/after hashes match for **23 Books, 177 Chapters, 25 Shows, 132 Episodes, 191 transcripts and 13,650 segments**. No source JSON, user data or translation records were modified. Canonical phrase content was unchanged apart from the 30 additive rows and authorized Notes updates.

## Pagination and tests

The previous implementation already used server-side pages of **50**, not an actual 100-record database cap. The page now has exact totals, numbered pages, Previous/Next, page-size choices **25/50/100**, and server-side CEFR filtering. Search covers the complete collection, including unvocalised Arabic matching vocalised display forms. Reads remain bounded and ordered by unique ID. A request sequence guard prevents older search responses replacing newer results.

Chrome and WebKit passed **four desktop/mobile browser cases** at 390px and 1440px against 2,501 fixture phrases: pages 1–3, search beyond loaded rows, editing, reload and Arabic search. Screenshots in this folder are isolated authenticated fixtures. Live read-only Server Action verification passed against all **160** production phrases with no duplicate page IDs and working Arabic/English search. Focused pagination, enrichment, authorization, normalization, source triggers and retry tests passed; full-suite and release status follow below.

## Deployment and future discovery

Source-save triggers remain active for Chapters, Episodes, vocabulary, transcript rows and segments. Phrase failures retain durable retry state and warnings. Learner Notes now receive reviewed usage guidance rather than extraction metadata. Future automatic additions use the same conservative gate.

Application release and scheduled-worker activation are pending final validation. The existing Edge worker only dispatches enrichment when an optional URL secret is present. A canonical HTTPS default is prepared without changing token authentication. The endpoint returns 401 without credentials and is reachable without a Cloudflare challenge. Supabase CLI secret inspection was unavailable because no CLI management access token is configured; connected Supabase tools remain available. No credential was exposed.
