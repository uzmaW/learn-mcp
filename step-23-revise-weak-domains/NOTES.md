# Step 23: Revise Weak Domains - implementation notes

## What this folder adds

The revision toolkit: it turns a scorecard into a plan, and it holds the
fault-drill catalogue and the pace drill. Like step 22 it adds no code to the
MCP server and creates no Worker.

## The files

```
src/exam.ts         the blueprint, the parsers and the scorer (copied from step 22)
src/planner.ts      scorecard -> revision plan with time boxes
src/drills.ts       the fault-drill catalogue and the drill renderer
src/pace.ts         the pace drill: time per question against the budget
src/plan-cli.ts     the command line: build a plan, print a drill
test/revision.test.ts  8 unit tests
e2e/run.mjs           5 checks against the real mock key
```

## The planner

`planRevision(scorecard)` groups the missed questions by objective, orders the
objectives by how many questions you missed, and gives each one a session with
a time box (30, 45 or 60 minutes). The plan says what to do in the session:
re-read the objective and run the drill that covers it, or read the book
section the missed question names.

## The drills

`DRILLS` holds six fault drills. Each one names the objective it covers, the
fault to plant, the symptom you should see, the questions to answer while the
AI is closed, and what proves the fix. The catalogue covers the faults that
cost marks: a tool that forgets the company, a tool that answers the wrong
caller, a loosened input schema, a list tool that returns everything, a key
that travels to the client, and state kept in the isolate.

A drill is planted on a throwaway branch, exactly as the step says. Nothing
here edits your server.

## The pace drill

`paceReport(entries, budgetSeconds)` sums the time you spent per domain,
gives the seconds per question and says whether you are inside the 120 minute
budget for a 70-question mock.

## The commands

```bash
cd step-23-revise-weak-domains
npm install
npm test           # 8 unit tests
npm run test:e2e   # 5 checks

# build a plan from a scorecard's key and your sheet
npm run plan -- --key ../step-22-know-the-exam/../step-24-timed-practice/mock/answers.md \
                --answers ./work/my-answers.md --out ./work/revision-plan.md

# print one drill
npm run plan -- --drill tenant-check-removed
```

## Notes and limits

- The plan can only point at drills that exist in the catalogue. An objective
  with no drill gets the book section instead, so the plan is never empty.
- The time boxes are a starting point. Move them after your first sitting.
- The drills are written for the Stockroom server you built in this bootcamp,
  because that is the code you can actually change.
