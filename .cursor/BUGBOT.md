# Bugbot review priorities

Review in this order. Ignore pure style.

1. **Authorization** — every write path has auth + role checks; users cannot hit admin APIs or mutate others’ restricted data.
2. **Data integrity** — multi-table writes use transactions; stock (if touched) follows the ledger rule (no stored stock column); migrations are additive (never edit an applied migration file).
3. **Spanish user-facing errors** — 400 / 403 / 409 (and similar) messages are clear Spanish for operators.
4. **Scope creep vs PR description** — flag files or behaviour outside the stated goal.
5. **Secrets in code** — no hardcoded passwords, session secrets, tokens, or production connection strings.
6. **Brand** — follow `solana-stock-pro/docs/BRAND.md`: no hex in `frontend/src` components; only Tailwind tokens; name is **Solana** (never "SOLANA"); logo only on sal/sol/oliva; no English UI copy.
