# Security notes

## Dependency alerts we leave open

The app only writes workbooks: `POST /api/exports/counts.xlsx` calls exceljs `xlsx.writeBuffer()`, which zips in memory with JSZip. It never reads, unzips or extracts an uploaded file. Workbooks are read only in tests, which load files our own code just generated.

- `unzipper` GHSA-2756-j7rr-9464 (high, via exceljs, backend and root): does not apply: we only write workbooks. exceljs uses unzipper only in its streaming reader (`unzip.Parse`), never to extract to disk. The fix (0.12.4) is outside exceljs's `^0.10.11`.
- `glob` GHSA-c6wh-w8c3-cv3g (moderate, via exceljs, archiver-utils and rimraf, backend and root): does not apply: we only write workbooks. exceljs never calls archiver's `glob()` or `directory()`, and our in-memory export does not use archiver at all. The fix (14.0.6) is not compatible with the glob 7 API those packages need.
- `exceljs`, `archiver`, `archiver-utils`, `zip-stream` and `rimraf` show up in `npm audit` only because they carry the two alerts above. They have no advisories of their own.
- `uuid` GHSA-w5hq-g745-h8pq (moderate, root only, dev dependency for the e2e tests): does not apply: we only write workbooks. The bug is in `v3`, `v5` and `v6` with a caller buffer; exceljs only calls `v4()`. In the backend it is fixed by the `overrides` pin to `uuid ^11.1.1`.
