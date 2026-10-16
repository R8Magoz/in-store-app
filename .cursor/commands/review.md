# /review — diff vs plan

1. Read the plan under `.cursor/plans/` for this work (latest matching plan).
2. Diff the current branch against its base (`main` unless specified).
3. Report **only**:
   - Correctness bugs
   - Missing or contradicted requirements from the plan
4. Do **not** report style, naming nits, or formatting.
5. If no plan file exists, say so and review against the PR/task description only.
