# Step 22: Know the Exam - implementation notes

## What this folder adds

The exam-preparation toolkit for the Connector Exam (CCDV-F 1.1). It adds no
code to the MCP server, creates no Worker and no database: it scores what you
already know and maps it to the exam's domains.

## The files

```
src/exam.ts         the blueprint, the markdown parsers, the scorer, the report
src/practice.ts     the blueprint table and the file helpers
src/score-cli.ts    the command line: score a sheet, write a scorecard
test/exam.test.ts   10 unit tests
e2e/run.mjs         5 checks against the real 70-question mock
```

## The blueprint

`BLUEPRINT` in `src/exam.ts` holds the eight domains and their objectives, with
the codes the answer keys use (`8.2`, `7.3`, ...). The counts per domain in a
mock (2, 16, 9, 10, 2, 5, 13, 13) come from the mock itself, so the scorer
never has to guess where a question belongs: every answer key entry names its
domain and its objective.

## The parsers

- `parseQuestions` reads `**12.**` and the `- **A.**` options.
- `parseKey` reads `**12. C.**` and the `*Domain 8, Tools and MCP (8.1 Tool
  Design and Response Shaping). Read:* [link](url)` that follows it.
- `parseAnswerSheet` reads both `Practice: 1 B, 2 D` and `12. B` lines, and
  the timed form `12. B (90s)`.

## The scorer

`score(key, answers)` returns the overall score, the answer count, one row per
domain and the list of missed questions with the objective and the book link to
read. `renderReport` writes it as the markdown evidence file you keep in
`work/`.

## The commands

```bash
cd step-22-know-the-exam
npm install
npm test           # 10 unit tests
npm run test:e2e   # 5 checks against step-24's mock

# score your own practice sheet
npm run score -- \
  --questions ../step-01-hello-world/README.md \
  --key ../step-01-hello-world/README.md \
  --answers ./work/my-answers.md \
  --out ./work/step-01-scorecard.md
```

## Notes and limits

- The scorer reads the practice questions in a step README: the questions and
  the answers share one file, and the key parser only reads the `**N. X.**`
  lines, which sit inside the answers block.
- The percentages are rounded to whole numbers, so a score of 69.5 percent
  shows as 70. Read the counts as well as the percentage.
- The practice questions are not graded. The scorecard is for you.
