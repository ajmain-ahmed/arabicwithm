# Book Reader improvements

## Behavior

The shared pagination bar offers Next Chapter on the final page and Previous
Chapter on the first page when the server-provided ordered chapter list contains
an adjacent accessible chapter. Both reading views and Admin previews use these
links. Destination chapters open at page one with the selected reading language.
Client-side chapter routing retains the progress store and its unmount flush.
Chapter links disable eager prefetch so turning pages adds no chapter-content
requests before the reader chooses to navigate.

The reader and Settings previews share one font mapping. Three equal compact
cards display أَبْجَد at 28px in Naskh, Modern and Classic, with the font name
underneath. They remain in a single row, with gold highlighting the selected font.
Selection updates immediately and persists across chapters and browser refreshes.
Arabic and English reading-language choices appear directly beneath Reading view,
including chapters with audio.

## Settings spacing diagnosis

The horizontal Collapse containing an unavailable bilingual-language button used
`unmountOnExit={false}`. A browser measurement on a chapter without audio found
the hidden element had width 0px and height 65.1875px. Its mounted content
contributed to the height of the language-control row beneath Reading view.
Unavailable bilingual controls now unmount after their exit transition.

Additional contributors were 16px card padding, 16px gaps, and a wrapped mobile
Line by line button. Padding and gaps are now 12px, and the view buttons have
enough horizontal room for a single-line label at 390px. Structured chapters with
audio now use the Reading view card for reading-language choices.

Settings cards size to their content. The dialog scrolls within a viewport limit
and reserves clearance above the mobile floating navigation so Done remains
available. This limit also accounts for safe-area clearance.

## Screenshots

The screenshots show the real reader UI using isolated test books and sessions.

| Layout | Before | After |
| --- | --- | --- |
| Mobile | [Before](before-chrome-390.png) | [After](after-chrome-390.png) |
| Desktop | [Before](before-chrome-1440.png) | [After](after-chrome-1440.png) |
| Mobile chapter without audio | [Hidden control mounted](before-no-audio-390.png) | [Hidden control removed](after-no-audio-390.png) |

## Verification

The compact selector follow-up passed 13 focused Settings/preference unit tests,
TypeScript checking, lint, and six Chrome/WebKit browser cases at 320px, 390px
and 1440px widths. These verify equal card widths, a single row, absence of
horizontal overflow, the exact Arabic sample, real font loading, immediate font
application, persistence, and visible reading-language options. The slider grids
also shrink to their available width on narrow phones.

The earlier reader implementation's full unit suite passed 1,747 tests across 274 files, with 8 tests skipped.
Type checking passed. Changed-source lint has no errors and retains the existing
documented language-dependency warning in the progress effect.

All 16 reader browser cases passed across Chrome, Edge, Firefox and WebKit at
390px and 1440px widths with ordinary and Admin sessions. They exercise both
reading views, first/intermediate/final chapters, page-one entry, actual font
loading through `document.fonts.load`, immediate font application, selection
persistence, and mobile Done clearance.

Five publication/access browser cases passed for guest, free, Plus, editor and
Admin sessions, including draft chapters and unreleased-book Admin previews.
Four existing pagination/audiobook browser cases passed, checking lossless block
coverage, stable request counts during page turns, reading-position preservation
when switching views, active-line pairing and one continuous audiobook instance.
The existing tests now use the current Done button and mobile Audio settings tab.
After disabling eager chapter prefetch, the mobile ordinary-user navigation case
also passed again in Chrome and WebKit through the normal reader controls.

Physical iPhone Safari testing is unavailable in this environment. WebKit
coverage uses desktop and mobile viewport sizes. Deployment status is workspace
implementation with isolated production-build verification.
