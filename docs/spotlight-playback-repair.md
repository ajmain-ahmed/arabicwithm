# Homepage Spotlight playback repair

## Confirmed production fault

The Homepage itself returned HTTP 200, but the deferred Spotlight Server Action returned 500 before creating any YouTube iframe. Calling `home_for_you_spotlight` directly reproduced `P0001: English transcript classification is unavailable` in under one second. The required English root (`5b98c563-5c35-4696-98e1-06aa000eb622`) was absent.

Restoring that metadata row made the real selector and YouTube iframe load. It disappeared again during testing, demonstrating that a simple reinsert was insufficient; the actor responsible has not been established. The row is now marked `system_key=english_classification`, using the existing `protect_system_transcript_group` trigger. A transactional deletion probe was rejected by that trigger. No schema migration, video/source JSON change, transcript move, publication change or replacement video was used for this repair.

The Admin group action additionally rejects deletion of this canonical ID, and Manage Groups disables its Delete control.

## Player behaviour

Spotlight keeps autoplay false, shows the actual selected video's poster and an explicit Play button, waits for API readiness and invokes `playWithSound` synchronously from the user's click. Duplicate clicks cannot initialise another attempt. Playback/readiness have a 15-second deadline; failure preserves the poster, logs the technical cause and provides Retry for the same selected clip. A timeout pauses pending playback. No automatic alternate-video selection remains.

The small sound control beside Watch More reads the actual player state. Unmute no longer calls Play, and restoring a zero volume works without navigation or a restart. Initial Spotlight sound is independent of a saved Explore mute preference, satisfying the requested unmuted manual start. Shared player native mute/volume polling remains active.

Files: `SpotlightContent.tsx`, `useYouTubePlayer.ts`, `TranscriptGroups.tsx`, `app/actions/transcripts.ts`, and corresponding tests. Featured artwork, rotation, clip metadata, Watch More, responsive frame sizing and transcript subtitles remain in place.

## Validation so far

TypeScript and lint passed. 103 focused action/player/component tests passed. Eight unique desktop/mobile control cases passed across Chrome, Edge, Firefox and WebKit (Firefox desktop rerun with polling for asynchronous audio state). These use synthetic YouTube control fixtures and do not prove live media delivery.

The actual production YouTube embeds, API and posters are reachable. Real YouTube responses reported `status=OK`, `playableInEmbed=true` and available streams. However, headless Chrome subsequently reported YouTube HTML5-player error 5 and did not advance decoded video time. The old live component then silently replaced the selected video. This is additional real-player evidence, not successful playback. Firefox/visible Chrome checks are in progress. No physical iPhone Safari is available in this environment.

Production code deployment and successful actual live playback remain pending. Do not describe the playback issue as fixed until that verification succeeds. Private network/source evidence is retained under `backups/spotlight-playback/`.
