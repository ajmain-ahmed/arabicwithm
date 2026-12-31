# Word synchronization rollout (application rollout pending)

The production audit on 31 December 2026 found 133 eligible Watch transcript
representations and 194 ready imported/library representations, covering 221
distinct YouTube sources. Library media totals 23.78 hours; Watch-only sources
are additional. No usable word timestamps were present. There are currently
zero newly aligned transcripts; all 327 representations await alignment.
The approved production migration seeded 327 jobs: 133 episode and 194 library
jobs. Current states: pending 327; processing, succeeded, review, failed and
stale all zero. No provider calls have been made.

## Approved and applied migration

The owner approved the exact SQL in
`supabase/migrations/20261231164634_word_alignment_jobs.sql` on 31 December 2026.
SHA-256: `C26AF0A175FE03062064DB97705ABDF5851A2D251843CF67563EDC3C0E56646F`.
Supabase reported successful production application. It creates a service-only private queue and service-only RPCs,
hooks future source changes and seeds resumable jobs for existing content.
It does not edit original transcript JSON, translations, metadata, publication,
roles, ownership, user records or security rate limits. It calls no audio or
alignment provider and incurs no provider charges. RLS is enabled; anonymous
and authenticated roles have no queue or RPC access. Existing page authorization
must succeed before the website attaches derived alignment results.

Supabase's apply-migration API recorded this approved SQL under generated
history version `20261231174650`, name `word_alignment_jobs`. The reviewed
source file retains its approved name and checksum above. Do not blindly replay
it with CLI `db push`; reconcile that history mapping first during any future
CLI migration workflow.

Jobs use source-text/media revisions, unique keys, bounded claims and leases.
Edits invalidate old results. Reusable completed results avoid processing the
same media and text again. A provider request interrupted after dispatch is
marked `request_uncertain`, never blindly resubmitted or billed again. Derived
timings are exposed only after successful validation; review/failed/pending
jobs preserve ordinary segment-level playback.
The website reconstructs each source's current segment boundaries from the
ordered acoustic words, rather than trusting cached segment numbers. This
preserves reuse when identical text is split differently and handles partial
transcript views without assigning timings to repeated words by guesswork.

Local PGlite checks verify seeding/deduplication, unchanged source JSON,
service-only permissions, exclusive claims, invalidated revisions and uncertain
request handling. Post-application checks confirmed RLS enabled and denied
anonymous/authenticated execution of the read and claim RPCs.

Before/after production counts and complete-row digests matched:

| Data | Count | MD5 of ordered rows |
| --- | ---: | --- |
| Episodes | 140 | `994852c9b7364fbe617d7a553af7c161` |
| Library transcripts | 195 | `be1e7c0c910ed66e39cc3f4622f9e1f8` |
| Transcript segments | 14088 | `17c96be1fca73aa3d63d931c958840be` |

Account-role digest remained `621ddd33afa9eb6f6259a70154209318`;
public RLS-policy digest remained `9f5c3b10a583e00268a28cadef76cd4a`.
The migration contains no changes to existing user, subscription, publication,
ownership or rate-limit tables/functions. The new private queue is derived data.

## Rollback procedure

Before any production rollout, capture original transcript/role/publication
counts and digests and verify them unchanged afterwards. Stop workers before
rollback. Roll back the website/worker release together. In a separately
approved transaction, remove only the two `word_alignment_episode` and
`word_alignment_transcript` triggers to stop automatic queueing. Keep the
private queue and results dormant; original content needs no restoration.
The deletion-cleanup triggers may remain: they only purge derived private text
after an authorised source deletion. The service-only read RPC can remain unused. Do not delete original content or
user rows, and do not execute destructive down-migrations automatically.

## Execution prerequisites and accuracy

The owner confirms that neither a forced-alignment service nor source-audio
access is verified as configured. Both must be provisioned securely before
executing the backfill. YouTube embed URLs are not backend audio files. Do not
download protected music, circumvent protected media access, or synthesize
replacement speech. Use authorised source audio and exclude music-only content
from speech alignment. Provider credentials stay server-side.

Alignment must consume the original text and actual audio, retain real word
endpoints and silence gaps, reject mismatched/incomplete/overlapping results,
and never divide sentence durations equally. Acoustic accuracy requires a
manually checked Arabic speech sample, including seeking, pauses, silence,
speed changes and iPhone Safari. Synthetic clock tests alone are not evidence
of spoken-word alignment accuracy. No acoustic accuracy or production feature
completion is claimed at this stage.

## Prepared implementation and configuration

The common inline renderer and global persisted setting are integrated with
Watch, both feed presentations, Short/Full playback, standard Explore's shared
interactive subtitle overlay, Homepage previews and imported transcript viewers.
Published/owned/Admin source checks precede derived alignment reads. The server
read path is disabled until `WORD_ALIGNMENT_ENABLED=true` is configured during
the approved rollout. Missing/invalid alignments leave existing segment playback
intact. Original text and translations are never rewritten by the renderer.
Watch and standard Explore use versioned alignment-aware cache keys; while
alignment reads are enabled their cache revalidates every 60 seconds, so a
successful backfill can appear without an unrelated Admin content edit. Existing
Admin invalidation tags remain intact. Disabled-mode catalogue caching is unchanged.

`scripts/align-transcripts.mts` is a trusted Node 24 worker. Dry-run is the
default; execution requires `--run`, the enabled flag, service credentials, an
alignment API key and an authorised HTTPS audio resolver. The proposed adapter
uses the documented ElevenLabs forced-alignment endpoint, with original text
and actual audio. No credentials or audio connection are currently configured,
and no paid request has been made. The resolver contract accepts source kind,
ID, YouTube ID and revision and returns authorised `audio/*` bytes (at most
64 MiB); it must not bypass protected-media access or fetch protected music.

The prepared scheduled GitHub workflow is disabled unless the repository's
`WORD_ALIGNMENT_ENABLED` variable is explicitly enabled. Keys and the audio
resolver token belong in server/GitHub secrets, never client environment values.
Configure `WORD_ALIGNMENT_MAX_LOSS` only after acoustic calibration. Without
that calibration, structurally valid outputs remain `review` and are not
displayed as reliable word timings. Use queue aggregates to distinguish pending,
processing, succeeded, review, failed and stale work. Each invocation is bounded
to one to five videos; completed matching media/text revisions are reused.

## Validation evidence

- Final full unit/migration suite: 1,818 tests passed, eight existing skips,
  including five server-overlay tests covering cross-source segment reuse.
- TypeScript, complete source lint and the Cloudflare vinext production build
  passed on the pushed implementation.
- Sixteen browser cases passed across installed Chrome, Edge, Firefox and
  Playwright WebKit at 390px and 1440px. These exercise supplied test timestamps,
  exact word changes, silence gaps, pause/buffering, seeks, rate changes,
  Short/Full mode changes and the persisted setting across Watch, For You and
  the standard Explore interactive overlay.
- Two additional WebKit guest regressions passed in EN/AR at mobile/desktop
  widths: free access, absent membership promotions, pastel CEFR badges and
  denial of Admin/Grammar access remained intact.
- Production worker dry run connected successfully and returned 327 pending,
  zero succeeded/review/failed/processing/stale jobs. It claimed no jobs.
- Actual signed-out production API requests to the alignment stats, read and
  claim RPCs each returned PostgreSQL permission-denied code `42501`.

These are mechanical synchronization tests, not real-audio accuracy results or
native iPhone Safari certification. Application production rollout, actual
speech backfill and acoustic verification remain outstanding while authorised
audio and provider configuration are unavailable. The scheduled worker and
derived-timing reads remain disabled by default.
