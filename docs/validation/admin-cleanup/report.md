# Admin cleanup and mobile daily phrase

Production suggestion cleanup completed on 2026-12-15. One matching Auth account was identified by exact UUID, authenticated identity metadata and email: `e6cdac16-8747-4934-8292-16d263bf0019` (Maha Sy). A full private export is retained in `backups/admin-cleanup-2026-12-15/`, excluded from Git.

Exactly 19 pending content_suggestions rows were deleted in one transaction, with identity, record-count, exact exported-ID and unrelated-row hash assertions. Zero submissions remain for this author. All 3 other submissions retain their original row hash. No deletion triggers or incoming foreign keys exist on this table. The user account was not deleted.

Full row counts and hashes before and after agree for Books (23), Chapters (177), Shows (25), Episodes (131), Phrases (130), and book reviews (2). Canonical content, approved changes, and unrelated reviews were preserved. No schema migration was introduced.

The shared Admin navigation omits Reviews on desktop and mobile; review routes, permissions and infrastructure remain. The mobile Homepage phrase word-gloss row is hidden below 600px using the existing MUI breakpoints. The complete authored Arabic and English remain centered. No phrase data or selection code changed, and desktop styling is unchanged.

Validation: 16 focused Playwright tests passed in installed Chrome and Playwright WebKit (Safari engine), covering 320/390/430/768/1024/1440px, daily phrase reload/resize stability, and desktop/mobile Admin links including navigation between Books and Shows. Authenticated Admin tests use the isolated fixture backend, not production. 18 relevant unit tests, TypeScript and changed-source ESLint passed. Physical iOS Safari testing was not performed.

Live before screenshots and phrase reload stability checks were captured in Chrome/Pixel 7 and WebKit/iPhone 13 emulation. Desktop daily phrase card remains hidden as before. Deployment and live after verification are pending.
