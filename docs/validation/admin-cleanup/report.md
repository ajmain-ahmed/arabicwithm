# Admin cleanup and mobile daily phrase

Production suggestion cleanup completed on 2026-12-15. One matching Auth account was identified by exact UUID, authenticated identity metadata and email: `e6cdac16-8747-4934-8292-16d263bf0019` (Maha Sy). A full private export is retained in `backups/admin-cleanup-2026-12-15/`, excluded from Git.

Exactly 19 pending content_suggestions rows were deleted in one transaction, with identity, record-count, exact exported-ID and unrelated-row hash assertions. Zero submissions remain for this author. All 3 other submissions retain their original row hash. No deletion triggers or incoming foreign keys exist on this table. The user account was not deleted.

Full row counts and hashes before and after agree for Books (23), Chapters (177), Shows (25), Episodes (131), Phrases (130), and book reviews (2). Canonical content, approved changes, and unrelated reviews were preserved. No schema migration was introduced.

The shared Admin navigation omits Reviews on desktop and mobile; review routes, permissions and infrastructure remain. The mobile Homepage phrase word-gloss row is hidden below 600px using the existing MUI breakpoints. The complete authored Arabic and English remain centered. No phrase data or selection code changed, and desktop styling is unchanged.

Validation: 16 focused Playwright tests passed in installed Chrome and Playwright WebKit (Safari engine), covering 320/390/430/768/1024/1440px, daily phrase reload/resize stability, and desktop/mobile Admin links including navigation between Books and Shows. Authenticated Admin tests use the isolated fixture backend, not production. 18 relevant unit tests, TypeScript and changed-source ESLint passed. Physical iOS Safari testing was not performed.

Live before-and-after screenshots and phrase reload stability checks passed in Chrome/Pixel 7 and WebKit/iPhone 13 emulation. Both live after checks show exactly one visible Arabic phrase followed by the complete English translation. The desktop daily phrase card remains hidden as before. Seven existing daily selections (December 9–15) have distinct phrase IDs, and the selection RPC and source remain unchanged.

Commit `6fd5eff05dd9a944149b89ef34babacd0e5290d9` deployed successfully to the production Cloudflare Worker at 11:19 UTC on December 15. Active Worker version: `a06d60f7-ac76-4029-b7fd-88a9f3e10d8e`, serving 100% of traffic. All pre-deployment gates passed, including 1,715 unit tests (8 skipped), typecheck, lint, and the critical, Admin reader, Learn, Grammar, mobile and localisation browser suites.

The workflow's overall status is failure because its final production Learn test received a Cloudflare HTTP 403 security challenge from the GitHub runner after deployment. The deployment itself succeeded, and this machine's independent live Homepage checks subsequently passed in both browsers. Authenticated production Admin navigation was not manually verified: the available browser bridge has no signed-in session. Desktop/mobile Admin navigation was verified through the isolated authenticated fixture tests.

Workflow: https://github.com/ajmain-ahmed/arabicwithm/actions/runs/49524394999

Evidence: `before-mobile-chrome.png`, `after-mobile-chrome.png`, `before-mobile-webkit.png`, `after-mobile-webkit.png`, and the corresponding production JSON results. Full desktop screenshots are retained locally and excluded from Git because of their size.
