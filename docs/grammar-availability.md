# Temporary website Grammar access

`app/lib/grammarAvailability.ts` is the website release switch. While
`GRAMMAR_ADMIN_ONLY` is true, `grammarAccess.ts` verifies the canonical database
Admin role before website Grammar routes, practice loaders and approved-note
loaders can return content. The learning endpoint returns a private, non-cacheable
403 response to other roles. The entire `/grammar` subtree redirects them to Learn.

Client entry points use the same policy with the existing server-verified account
snapshot. Unresolved access is hidden. Grammar engines also unmount when that
verified permission disappears. Never substitute user metadata or premium status.

To release website Grammar again, change this single switch to false and run the
role, Learn continuity and presentation checks before deployment. Existing session
requirements in dedicated Grammar pages and remote activity reads remain intact.
The Admin CMS retains its own canonical Admin guards regardless of this switch.

This restriction changes no lesson, activity, translation, progress, chapter JSON
or publication data. Shared database content and mobile-app RPCs are unchanged;
the restriction applies to the website's routes and server entry points.
