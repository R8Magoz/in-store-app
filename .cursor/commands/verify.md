# /verify — acceptance with evidence

1. From `solana-stock-pro/`, run `npm run check`.
2. Start backend + frontend (`npm run dev` in each app) using env vars — no hardcoded localhost in code.
3. Open **each changed screen** in the browser (desktop and ~375px if UI).
4. For every acceptance criterion in the task: report **PASS** or **FAIL** with evidence (command output, screenshot path, HTTP status, or console note).
5. Fail the verify if check fails, screens error, or any criterion is unmet.
