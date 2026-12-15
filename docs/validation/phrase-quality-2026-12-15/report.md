# Admin cleanup and Phrase Library audit — 15 December 2026

Production project: `whbxgwucsoguqzpnpzjd`. This task used the Supabase skill. No schema migration was needed or applied.

## Admin

Removed Translations from the shared desktop/mobile navigation array. The guarded route, translation tables, records, API configuration, metadata worker, generation and localisation infrastructure remain. Removed cost/provider/fallback banners in metadata editors, provider labels on transcript cards and optional enrichment diagnostic panels in the ordinary editor. Grammar displays useful pending/failed counts without environment-variable/provider details. Underlying diagnostics and operational data remain available; phrase processing logs candidate/held counts on the server. Material paid-operation confirmations remain.

## Existing phrases and notes

Before: **130 phrases**. Backups retain full original rows and notes in ignored `backups/phrase-quality-2026-12-15/`, including `before-phrases.json`, source versions, discovery, reviewed/held candidates and exact SQL batches. Existing Notes contained 124 backfill/engineering descriptions and one literal gloss. All **125 poor notes** were removed or replaced: **25 rewritten**, **100 cleared**. Another **five previously empty notes** received useful context, so **30 existing phrases** now have reviewed practical usage guidance; **100 existing notes** are empty. Arabic, IDs, English, transliteration, CEFR and word glosses were preserved.

After additions: **161 phrases**, **50 contextual notes**, **111 empty notes** (including 11 new entries). No existing Phrase was deleted. The original 130-record content hash, excluding Notes and updated_at, remains `a64020b2540853aed61d1704549eef86`.

## Historical scan

| Source | Records discovered | Records inspected/scanned | New phrases attributed |
|---|---:|---:|---:|
| Books (parent metadata) | 23 | 23 | 0 |
| Chapters | 177 | 177 | 20 |
| Shows (parent metadata) | 25 | 25 | 0 |
| Episodes | 132 | 132 | 3 |
| Transcript Library | 191 | 191 inspected (189 with saved content) | 3 |
| Vocabulary entries and examples | 23,655 | 23,655 | 5 |
| Total | 24,203 | 24,203 inspected | 31 |

All Chapters/Episodes were read without publication or completion filters. Books/Shows contribute parent metadata; their prose is counted under Chapters/Episodes. The scan also read all **13,650 segments** as transcript projections, not extra independent content. Raw/canonical/segment and Episode/Transcript mirrors were merged; **24,044 canonical documents**, **24,042 nonempty documents**, **76,110 Arabic units**. The scanner supports English-source Arabic translations alongside saved authored Arabic; the actual eligible production inventory currently has **zero records explicitly marked English-source**, so English-source extraction was verified with isolated fixtures rather than claimed against nonexistent live records. Other JSON fields were inventoried: cover crops, timing maps, preferences, caches, suggestions, user session state and enrichment output are not independent canonical passages and were excluded from extraction.

The automatic job view excludes four personal imports and one unfinished legacy source. A supplemental read-only audit therefore inspected all four personal records too: two ready records contained 31 Arabic units; a failed record retained three usable raw-text units; one failed record had no saved text. The unfinished legacy record also had no saved text. Thus all available stored transcript content was inspected, including failed raw content, without changing personal-source eligibility or marking failed sources successful. Total Arabic coverage is **76,144 units**. The extra source review found **غَيْضٌ مِنْ فَيْضٍ** with its paired English, "A drop in the ocean." It was added through the existing deduplicating writer with approved provenance and a source-hash check in one transaction. Its failed source retains a warning, not a completed job. The supplemental audit/SQL are retained in the private backup directory.

## Quality and duplicate checking

The initial narrow passage scan was expanded to include every vocabulary example. The final scan produced **2,058 distinct candidates** across **8,310 occurrences**; **6,252 repeated occurrences** were collapsed. **129 candidates matched existing phrases**. **58 expressions** passed the conservative reviewed-expression gate: **28 existing**, **30 genuinely new**. The supplemental raw-source review added one more independently checked expression, bringing accepted additions to **31** and reviewed distinct candidates to **2,059**. New source attribution uses one checked occurrence per expression, so the table sums to 31 without double counting (30 from the durable canonical scan, one from the supplemental failed-source review).

**2,000 candidates are held for manual semantic/sense review**, including 101 existing identities and 1,899 possible additions. They were not newly inserted. Another **13 malformed lexical alternatives** were rejected before candidacy; **101 ambiguous lexical entries** are separately retained for review. These are distinct review buckets, not invented completed linguistic reviews. Full candidate context is in the private audit. Conservative discovery does not promise that a dictionary matcher finds every possible idiom in a corpus.

The matcher was expanded with reviewed B2–C2 expressions. Examples added include عَلَى قَدَمٍ وَسَاقٍ, رَجَعَ بِخُفَّيْ حُنَيْنٍ, بِشِقِّ الْأَنْفُسِ and عَلَى مَضَضٍ. An authored phrase label alone no longer crosses the automatic insertion threshold. Unknown/sense-ambiguous candidates remain held. Normalization strips optional diacritics, punctuation, tatweel and extra whitespace without collapsing distinct Arabic letters. The existing database writer serializes normalized identities; final normalized duplicate groups: **zero**. Existing curated translations and transliterations win.

## Durable processing and safety

Used existing `content_enrichment_jobs`, leases, hashes and `website_commit_enrichment`/`website_write_phrase`, with **49 bounded transactional batches**. Each source version was checked again before commit. Previously completed matching versions are skipped on retry, and a live lease aborts a conflicting batch. The first batch was verified in a rolled-back production transaction before applying. No job is marked processed before its scanned snapshot is validated and its accepted writes commit. Existing curated provenance was preserved; this additive crawl does not retire prior examples.

All **24,150 eligible source jobs** have scan results: **21,503 completed**, **2,647 warnings** identifying sources with held candidates. A supplemental warning job records the manually reviewed failed raw source, bringing total recorded jobs to **24,151**, including **2,648 warnings**. No Phrase jobs remain queued/processing/failed at this checkpoint; the underlying failed transcript status is unchanged. Warning status means semantic review remains, not that held candidates were approved. Historical Grammar jobs were preserved. SQL preparation is in `scripts/prepare-phrase-quality-backfill.mjs`; resumed batches are idempotent by source version. Notes updates have snapshots and compare-and-set checks.

Full-row before/after hashes match for **23 Books, 177 Chapters, 25 Shows, 132 Episodes, 191 transcripts and 13,650 segments**. No source JSON, user data or translation records were modified. Canonical phrase content was unchanged apart from the 31 additive rows and authorized Notes updates.

## Pagination and tests

The previous implementation already used server-side pages of **50**, not an actual 100-record database cap. The page now has exact totals, numbered pages, Previous/Next, page-size choices **25/50/100**, and server-side CEFR filtering. Search covers the complete collection, including unvocalised Arabic matching vocalised display forms. Reads remain bounded and ordered by unique ID. A request sequence guard prevents older search responses replacing newer results.

Chrome, WebKit, Firefox and Edge passed **eight desktop/mobile browser cases** at 390px and 1440px against 2,501 fixture phrases: pages 1–3, search beyond loaded rows, editing, reload, Arabic search, changing to 100 rows per page, filtering to an absent CEFR level and restoring all levels. The mobile menu was opened to verify Translations is absent and Phrases remains accessible. Screenshots in this folder are isolated authenticated fixtures. Live read-only Server Action verification passed against all **160** production phrases at the initial checkpoint (161 after supplemental review) with no duplicate page IDs and working Arabic/English search. TypeScript/lint passed; the full unit suite passed **1,735 tests** (8 skipped), plus a final worker regression verified that manual-review warnings survive across chunks and arbitrary authored labels do not insert phrases. Five Deno generation-worker tests passed.

Live permission checks confirm anon/authenticated cannot execute the phrase writer or scan RPC and cannot update enrichment jobs. The public processing endpoint returns 401 without its worker credential. Replaying the first committed backfill batch left the collection at 160 phrases and 49 Notes, proving completed-version replay does not add duplicates.

## Deployment and future discovery

Source-save triggers remain active for Chapters, Episodes, vocabulary, transcript rows and segments. Phrase failures retain durable retry state and warnings. Learner Notes now receive reviewed usage guidance rather than extraction metadata. Future automatic additions use the same conservative gate.

Application commit `c0596882f56c15ff76579de1a89a3e17932f58bc` deployed on 15 December 2026 at 17:39 UTC. Cloudflare confirms version `7ea3a7e8-ca87-49f9-884a-fd96945cb007` serves **100%** of traffic. [Release run](https://github.com/ajmain-ahmed/arabicwithm/actions/runs/49599369152) passed types, lint, 1,735 unit tests and every pre-deployment browser gate. Build/upload succeeded. The overall workflow is red because its later public Learn check received a Cloudflare HTTP 403 challenge; public presentation readback was also blocked. Signed-in production Admin browser verification was unavailable, so browser coverage/screenshots use isolated authenticated fixtures and database checks use real production data.

The transcript-library Edge worker was updated from version 34 to **35**, preserving all 12 live source files except one default URL line. Token authentication and transcription/translation behavior remain unchanged. A private before-deploy snapshot is retained. The canonical default lets the existing dispatcher reach the application without depending on an optional URL secret. The endpoint returns 401 without credentials and is reachable without a Cloudflare challenge. Supabase CLI secret inspection was unavailable because no CLI management access token is configured; connected Supabase tools were used for deployment. No credential was exposed.

**Remaining blocker: phrase-only scheduled wake-up needs approval for a database function migration.** A safe probe requeued a previously completed empty Episode with zero provenance. The scheduler did not process it. Inspection confirmed `transcript_private.wake_worker()` exits when only enrichment work is pending: its guard checks transcript and translation work only. The cron job itself runs successfully every minute, but never dispatches a phrase-only queue. The probe was restored to its prior completed state and priority; no source, phrase or provenance was changed by that probe.

The exact proposed SQL is [phrase-worker-wake.sql](../../proposals/phrase-worker-wake.sql); the exported live definition is [phrase-worker-wake-before.sql](../../proposals/phrase-worker-wake-before.sql). It adds due enrichment work/expired leases to the existing wake condition, retaining the same schedule, credentials, function identity, security mode, owner and grants. It builds the same `{action:work}` payload with `jsonb_build_object`. Five isolated Postgres tests cover the existing failure, successful phrase-only dispatch, future retries/review warnings/unexpired leases, expired-lease recovery, original payload equivalence and unchanged transcript/translation dispatch/permissions. **No production schema/function migration has been applied.** Request Part 5 §15 explicitly requires approval first. Automatic phrase-only processing cannot be claimed verified until that approval, migration and live scheduled probe are complete.

Final production state: **161 phrases**, **50 contextual Notes**, **111 empty Notes**, **zero normalized duplicate groups**, **21,503 completed Phrase jobs**, **2,648 review-warning jobs**, **zero queued/processing/failed Phrase jobs**. The 2,000 candidate expressions and additional ambiguous lexical entries still require semantic review; they were not automatically approved.
