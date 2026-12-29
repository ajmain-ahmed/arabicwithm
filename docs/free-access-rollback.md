# Coordinated rollback

Before release, compare the approved baseline's function definitions and ACLs
with production. If they differ, stop. This release preserves those ACLs.

To roll back, restore the preceding website Worker version and the preceding
versions of both audiobook-library and transcript-library. Then, in a reviewed
transaction, replay the captured baseline function definitions from
20261228120000_export_free_access_policy_baseline.sql. No customer or content
data is restored or deleted. Added policy helpers may remain unused.

Do not roll back only the website or only the database. Re-enable checkout only
after billing has been reviewed. A rollback is a separate production operation;
this document does not authorize executing it automatically.

The local PGlite regression exercises free access, authentication, ownership,
publication and restoration of the original function definitions. Existing
membership-mode tests explicitly enable the retained membership configuration.
