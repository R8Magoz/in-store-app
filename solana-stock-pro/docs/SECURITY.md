# Security notes

## Dependency alerts we leave open

The app only writes workbooks: `POST /api/exports/counts.xlsx` calls exceljs `xlsx.writeBuffer()`, which zips in memory with JSZip. It never reads, unzips or extracts an uploaded file. Workbooks are read only in tests, which load files our own code just generated.

- `unzipper` GHSA-2756-j7rr-9464 (high, via exceljs, backend and root): does not apply: we only write workbooks. exceljs uses unzipper only in its streaming reader (`unzip.Parse`), never to extract to disk. The fix (0.12.4) is outside exceljs's `^0.10.11`.
- `glob` GHSA-c6wh-w8c3-cv3g (moderate, via exceljs, archiver-utils and rimraf, backend and root): does not apply: we only write workbooks. exceljs never calls archiver's `glob()` or `directory()`, and our in-memory export does not use archiver at all. The fix (14.0.6) is not compatible with the glob 7 API those packages need.
- `exceljs`, `archiver`, `archiver-utils`, `zip-stream` and `rimraf` show up in `npm audit` only because they carry the two alerts above. They have no advisories of their own.

## Fixed by a pin

- `uuid` GHSA-w5hq-g745-h8pq (moderate, via exceljs): fixed in the backend and the root with `"overrides": {"exceljs": {"uuid": "^11.1.1"}}`. exceljs only calls `v4()`, which 11.1.1 still exports.

## Status on 11 December 2026

From `npm audit --package-lock-only` on main after #107. Counts are packages, as `npm audit` reports them, not advisories.

| Folder | Before #103 | Now | Production only |
|---|---|---|---|
| `solana-stock-pro` (root) | 8 | 7 (2 high, 5 moderate) | 0 (exceljs is a dev dependency here) |
| `backend` | 14 (2 critical) | 7 (2 high, 5 moderate) | 7 |
| `frontend` | 8 (2 critical) | 0 | 0 |

Everything left comes from the two exceljs advisories above, GHSA-2756-j7rr-9464 (unzipper) and GHSA-c6wh-w8c3-cv3g (glob), dismissed in GitHub as "Vulnerable code is not used". `solana-deploy/` has no lockfile, so it is not covered by `npm audit`. From here on, Dependabot's monthly grouped PRs are the normal path for updates.
