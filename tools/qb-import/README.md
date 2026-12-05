# QuickBooks history import (2026-12-05, batch `qb-2026-12-05`)

One-off. Invoices were read from QuickBooks read-only, extracted per `SPEC.md`,
then loaded by `load.py` into the 0059 tables (plus contacts and animals it
created, listed in `qb_import_rows`). Nothing was ever written to QuickBooks.

Undo: delete rows where `import_batch = 'qb-2026-12-05'` from the four 0059
tables, and the `contacts`/`animals` ids listed in `qb_import_rows`. A Neon
branch `backup-before-qb-import-2026-12-05` holds the pre-import data.
