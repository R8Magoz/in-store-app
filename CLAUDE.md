# CLAUDE.md: working rules for Claude on this repository

This repo holds the Solana in-store stock app (`solana-stock-pro/`). Read these before any change:

@solana-stock-pro/AGENTS.md
@solana-stock-pro/docs/BRAND.md
@solana-stock-pro/docs/CI-LOCKFILES.md
@.cursor/rules/core.mdc
@.cursor/rules/stock-ledger.mdc
@.cursor/rules/backend.mdc
@.cursor/rules/frontend.mdc
@.cursor/rules/migrations.mdc
@.cursor/rules/brand.mdc

## How we work (owner: Marc)

- **Never merge, never push to `main`.** One work package = one branch = one PR. Branch names: `cursor/<wp>-b749` (kept from the earlier workflow so history stays readable).
- **Stop after each PR** and report the PR link. Marc reviews (with a separate design reviewer) before the next one starts.
- **Stacked PRs** only when told: cut the branch from the previous PR branch and set the PR base to it.
- **This chat has no network: GitHub CI is the test runner.** Open every PR as a **draft**, wait for CI, read the results through GitHub, fix failures, and mark it ready only when CI is green.
- **Evidence in every PR description:** the CI run link with pass counts (`npm run check`, backend tests, e2e), not local output. When the task asks for screenshots, they come from the Screenshots workflow: label the PR `screenshots`, add a line `screenshots-only: 02-,03-` (prefixes of the touched screens) to the PR description, and link the resulting `review/screenshots-pr-<n>` branch (pushed by the workflow, with `INDEX.md`; never merged).
- **Dependency versions:** Dependabot's monthly grouped PRs are the normal path. Edit `package.json` by hand only when the task file names the packages, and list every version change in the PR. Lockfiles are regenerated only through the CI procedure in `docs/CI-LOCKFILES.md`.
- **Tests use the test database only** (`DATABASE_URL_TEST`). Never point tests or scripts at the Render database. Data scripts are dry-run by default; **never run `--apply` yourself**, paste the dry-run output and let Marc run it.
- **The seed never runs automatically** and never updates existing rows. Live data is edited only in the app or through reviewed, dry-run-first scripts.
- **Copy rules:** Spanish UI, plain words, no em dashes or en dashes, no arrow glyphs (use Lucide icons with `aria-hidden`), correct Spanish plurals.
- **Design rules:** existing tokens and shared components only (`Button`, `Field`, `NumberStepper`, `Dialog`, `Toast`, `Skeleton`, `EmptyState`, `ErrorState`, `StockBar`, segmented control, `Table`). No new `!important`, no hard-coded hex, no inline sizing. Text uses only the six text styles in BRAND.md (body 15px, nothing below 13px, inputs 16px; `scripts/check-type.mjs` in `npm run check` must pass) and every table uses `Table`. Targets ≥44px, contrast ≥4.5:1 (the contrast script in `npm run check` must pass).
- **Ask, don't guess,** when a task is ambiguous or conflicts with these rules.
- **Push finished work, not progress.** Do the whole task, then push. Avoid many small commits that each start CI.
- **Reviews have two verdicts only.** "Aprobado: fusiona" means Marc merges it now and you push nothing more to that branch. "Cambios: no fusiones" means you push the fixes to the same branch and report again. Any change after an approval goes in a new PR from main. If a push ever reaches a merged branch anyway, move the commit to a new PR from main and say so.
- **CI levels:** a draft PR runs `npm run check`, the backend tests, the e2e tests tagged `@smoke` and the e2e spec files the PR adds or changes. Marking the PR ready for review (and every push to `main`) runs the full e2e suite. A PR that only changes `docs/**`, `*.md` or `.github/**` (other than `ci.yml`) skips e2e.
- **Tests with purpose:** each task adds unit tests for new logic, and at most one or two e2e tests for the main flow it changes. Write pixel or alignment e2e tests only when layout is the point of the task. Prefer a unit test when one can prove the same thing.
- **Screenshots only when the task file asks for them,** and only the screens it names. The workflow runs once when the `screenshots` label is added (remove and re-add it to refresh); viewports default to phone and laptop.
- **Send the link as soon as CI is green.** Do not wait for screenshots unless the task asks for them.
- Keep diffs focused. If another open PR touches the same files, say so and rebase rather than duplicate work.
- **Design references are images.** The design canvas only opens from Marc's account. Marc attaches PNGs of the artboards with each task, and those images are the reference.
- **Access limits of this chat:** you cannot read or dismiss Dependabot alerts (403), and you cannot download workflow artifacts. Alert reports come from a temporary `npm audit --package-lock-only` step in CI (its counts are packages, not alerts). Marc does dismissals in GitHub.
- **Waiting on CI:** a run lookup that comes back empty is a finding, not something to wait on. Retry a bounded number of times, then report why there is no run (PR merged or closed, docs-only, workflow not triggered).
- **Links in docs and messages:** only github.com/advisories, osv.dev or nvd.nist.gov, or the advisory ID alone.

## Usage limits (Pro plan)

Work one PR per session. Do not regenerate the full 164-image screenshot suite unless asked; capture only the screens the PR touches. Prefer reading the specific files a task names over scanning the whole repo.
