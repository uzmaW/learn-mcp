# Step 24: Timed Practice - implementation notes

## What this folder adds

The timed-practice toolkit: it scores a sitting, times it, and applies the
readiness gate. The two fixed mocks stay untouched: `mock/` and `mock-b/` with
their 70 questions and their answer keys.

## The files

```
src/exam.ts         the blueprint, the parsers and the scorer (copied from step 22)
src/sitting.ts      reading a sitting, scoring it, writing its report
src/gate.ts         the readiness gate and its decision
src/gate-cli.ts     the command line: score the sittings, write the decision
test/practice.test.ts  9 unit tests
e2e/run.mjs           5 checks against both real mocks
```

## A sitting

A sitting file lists the answers and the time each one took:

```
1. B (84s)
2. D (61s)
```

`loadSitting` reads the answers and the seconds, `scoreSitting` scores them
against the mock's key and returns the scorecard, the duration, the seconds
per question and the number of unanswered questions.

## The gate

`gateDecision(results)` applies the rule the step states:

- the last **two** sittings are the ones that count,
- each needs **85 percent or more** overall,
- and **no domain below 75 percent** in either of them.

The decision file says "Ready to book" or lists what is still open. One good
sitting is never enough, and a strong overall score with one weak domain is
not enough either.

## The commands

```bash
cd step-24-timed-practice
npm install
npm test           # 9 unit tests
npm run test:e2e   # 5 checks against mock A and mock B

# score two sittings and write the decision
npm run gate -- \
  --sitting "Mock A=mock/questions.md:mock/answers.md:work/mock/my-answers.md" \
  --sitting "Mock B=mock-b/questions.md:mock-b/answers.md:work/mock-b/my-answers.md" \
  --out work/decision.md
```

## Notes and limits

- The gate reads the last two sittings you give it, so run it with the two
  you want judged, not with every sitting you have ever done.
- The mock answers are not verified by an expert; the step says so. If you
  think a key is wrong, write what you found in `work/mock/review.md`.
- The timing comes from your own sheet. If you do not write the seconds, the
  pace numbers are zero and only the score matters.
