# CLAUDE.md: working rules for Claude on this repository

This repo holds the Solana in-store stock app (`solana-stock-pro/`). Read these before any change:

@solana-stock-pro/AGENTS.md
@solana-stock-pro/docs/BRAND.md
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
- **Never edit `package.json` / `package-lock.json` versions by hand.** Dependency updates come from Dependabot.
- Hand edits to package.json are allowed only when the task file names the packages; list every version change in the PR.
- **Tests use the test database only** (`DATABASE_URL_TEST`). Never point tests or scripts at the Render database. Data scripts are dry-run by default; **never run `--apply` yourself**, paste the dry-run output and let Marc run it.
- **The seed never runs automatically** and never updates existing rows. Live data is edited only in the app or through reviewed, dry-run-first scripts.
- **Copy rules:** Spanish UI, plain words, no em dashes or en dashes, no arrow glyphs (use Lucide icons with `aria-hidden`), correct Spanish plurals.
- **Design rules:** existing tokens and shared components only (`Button`, `Field`, `NumberStepper`, `Dialog`, `Toast`, `Skeleton`, `EmptyState`, `ErrorState`, `StockBar`, segmented control). No new `!important`, no hard-coded hex, no inline sizing. Targets ≥44px, body text ≥16px, contrast ≥4.5:1 (the contrast script in `npm run check` must pass).
- **Ask, don't guess,** when a task is ambiguous or conflicts with these rules.
- **Push finished work, not progress.** Do the whole task, then push. Avoid many small commits that each start CI. Before pushing to an existing PR branch, check the PR is still open (not merged).
- **CI levels:** a draft PR runs `npm run check`, the backend tests, the e2e tests tagged `@smoke` and the e2e spec files the PR adds or changes. Marking the PR ready for review (and every push to `main`) runs the full e2e suite. A PR that only changes `docs/**`, `*.md` or `.github/**` (other than `ci.yml`) skips e2e.
- **Tests with purpose:** each task adds unit tests for new logic, and at most one or two e2e tests for the main flow it changes. Write pixel or alignment e2e tests only when layout is the point of the task. Prefer a unit test when one can prove the same thing.
- **Screenshots only when the task file asks for them,** and only the screens it names. The workflow runs once when the `screenshots` label is added (remove and re-add it to refresh); viewports default to phone and laptop.
- **Send the link as soon as CI is green.** Do not wait for screenshots unless the task asks for them.
- Keep diffs focused. If another open PR touches the same files, say so and rebase rather than duplicate work.

## Usage limits (Pro plan)

Work one PR per session. Do not regenerate the full 164-image screenshot suite unless asked; capture only the screens the PR touches. Prefer reading the specific files a task names over scanning the whole repo.
