import { describe, expect, it } from "vitest";

import { parseAnswerSheet, parseKey, score } from "../src/exam.ts";
import {
  GATE,
  durationOf,
  gateDecision,
  renderDecision,
  resultFor,
  weakestDomainPercent,
  type Sitting,
  type SittingResult,
} from "../src/gate.ts";
import { loadSitting, reportFor, scoreSitting } from "../src/sitting.ts";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const KEY = `
**1. B.** Because. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [Read me](https://example.test/8-2)

**2. D.** Because. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [Read me](https://example.test/7-2)

**3. A.** Because. *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [Read me](https://example.test/4-2)
`;

const QUESTIONS = `
**1.** One?

- **A.** a
- **B.** b
- **C.** c
- **D.** d

**2.** Two?

- **A.** a
- **B.** b
- **C.** c
- **D.** d

**3.** Three?

- **A.** a
- **B.** b
- **C.** c
- **D.** d
`;

function result(percent: number, weakest = 100): SittingResult {
  const scorecard = score(parseKey(KEY), new Map());
  scorecard.percent = percent;
  scorecard.domains = scorecard.domains.map((domain) => ({
    ...domain,
    percent: weakest,
  }));
  return {
    name: "sitting",
    scorecard,
    durationSeconds: 3600,
    perQuestionSeconds: 120,
    unanswered: 0,
  };
}

describe("a sitting", () => {
  it("measures how long the answers took", () => {
    const sitting: Sitting = {
      name: "Mock A",
      startedAt: "2026-12-15T09:00:00Z",
      answers: [
        { question: 1, letter: "B", seconds: 90 },
        { question: 2, letter: "D", seconds: 60 },
      ],
    };
    expect(durationOf(sitting)).toBe(150);
  });

  it("reads a sheet with the time on each answer", () => {
    const dir = mkdtempSync(join(tmpdir(), "step-24-"));
    const path = join(dir, "answers.md");
    writeFileSync(path, "1. B (90s)\n2. D (60s)\n", "utf8");
    const sitting = loadSitting({
      name: "Mock A",
      questionsPath: "questions.md",
      keyPath: "answers.md",
      answersPath: path,
    });
    expect(sitting.answers).toHaveLength(2);
    expect(sitting.answers[0]).toEqual({ question: 1, letter: "B", seconds: 90 });
  });

  it("scores a sitting from the files", () => {
    const dir = mkdtempSync(join(tmpdir(), "step-24-"));
    const questionsPath = join(dir, "questions.md");
    const keyPath = join(dir, "key.md");
    const answersPath = join(dir, "answers.md");
    writeFileSync(questionsPath, QUESTIONS, "utf8");
    writeFileSync(keyPath, KEY, "utf8");
    writeFileSync(answersPath, "1. B (60s)\n2. A (60s)\n3. A (60s)\n", "utf8");

    const scored = scoreSitting({
      name: "Mock A",
      questionsPath,
      keyPath,
      answersPath,
    });
    expect(scored.scorecard.correct).toBe(2);
    expect(scored.scorecard.percent).toBe(67);
    expect(scored.durationSeconds).toBe(180);
    expect(scored.perQuestionSeconds).toBe(60);

    const report = reportFor(
      { name: "Mock A", questionsPath, keyPath, answersPath },
      scored,
    );
    expect(report).toContain("# Mock A");
    expect(report).toContain("Unanswered: 0");
  });
});

describe("the readiness gate", () => {
  it("needs two sittings", () => {
    const decision = gateDecision([result(90)]);
    expect(decision.ready).toBe(false);
    expect(decision.reasons.join(" ")).toContain("Only 1 sitting");
  });

  it("needs 85 percent overall", () => {
    const decision = gateDecision([result(90), result(84)]);
    expect(decision.ready).toBe(false);
    expect(decision.reasons.join(" ")).toContain("84%");
  });

  it("needs every domain at 75 percent or more", () => {
    const decision = gateDecision([result(90, 74), result(90, 74)]);
    expect(decision.ready).toBe(false);
    expect(decision.reasons.join(" ")).toContain("74%");
  });

  it("passes when the last two sittings meet the gate", () => {
    const decision = gateDecision([result(90, 80), result(88, 76)]);
    expect(decision.ready).toBe(true);
    expect(decision.reasons).toEqual([]);
    expect(renderDecision(decision)).toContain("Ready to book");
  });

  it("uses the gate numbers the bootcamp states", () => {
    expect(GATE.overallPercent).toBe(85);
    expect(GATE.weakestDomainPercent).toBe(75);
    expect(GATE.sittingsRequired).toBe(2);
  });

  it("finds the weakest domain of a scorecard", () => {
    const scorecard = score(parseKey(KEY), parseAnswerSheet("1 B"));
    expect(weakestDomainPercent(scorecard)).toBe(0);
  });
});
