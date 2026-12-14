# Step builder

The steps 04 to 21 of this repository share one implementation: the Stockroom
MCP server. Each step is the same codebase sliced to the features that step
introduces, with its own migrations, bindings, tests and e2e suite.

These scripts do the slicing, so a change in the capstone can be pushed back
into the earlier steps.

## The order to run them

```bash
cd tools/step-builder

# 1. slice the capstone app into one folder per step
python3 build-steps.py

# 2. write the e2e suite of every step
python3 make-e2e.py

# 3. write NOTES.md of every step
python3 make-notes.py

# 4. copy the result into the repository and commit one branch per step
python3 make-branches.py
```

The scripts read the canonical implementation from
`step-21-capstone-mcp-app/` and write the generated folders to
`/tmp/mcp-learn-done-build/steps`. `make-branches.py` copies them into the
repository, keeps every branch cumulative (the branch of step N contains steps
01 to N) and commits with the git identity of the repository.

## What each script does

| Script | Job |
| --- | --- |
| `build-steps.py` | Cuts `src/`, `migrations/`, `wrangler.jsonc` and the tests into one folder per step and writes the per-step `src/mcp.ts` and `src/index.ts`. |
| `make-e2e.py` | Writes `e2e/e2e.mjs` for every step: the shared checks (root, auth, metadata, sign-up, tools/list, whoami) plus the checks of that step. |
| `make-notes.py` | Writes `NOTES.md` for every step: what the step adds, the implementation notes, the local run and test commands and the production notes. |
| `make-branches.py` | Copies the generated folders into the repository, one branch per step, with the manifest in `scripts/steps.json`. |

## Why the files are generated

A feature that is added in step 12 (the import queue) has to exist in steps 13
to 21 as well, and a feature that only starts in step 16 (the audit log) must
not exist in step 15. Keeping 18 copies of the same code by hand does not
scale, so the copies are generated and reviewed through the diff of the branch
commit.

## After a change

1. Make the change in `step-21-capstone-mcp-app/`.
2. Add or update the unit test of the step that owns the feature.
3. Run the scripts above.
4. Check the diff of the generated folders, then run the tests:

```bash
cd step-21-capstone-mcp-app && npm test && npm run test:e2e
node scripts/regression.mjs --all
```
