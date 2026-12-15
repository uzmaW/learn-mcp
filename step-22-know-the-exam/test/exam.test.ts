import { describe, expect, it } from "vitest";

import {
  BLUEPRINT,
  domainName,
  objectiveTitle,
  parseAnswerSheet,
  parseKey,
  parseQuestions,
  renderReport,
  score,
} from "../src/exam.ts";
import { blueprintTable } from "../src/practice.ts";

const QUESTIONS = `
**1.** What is the cause? *Choose one.*

- **A.** First
- **B.** Second
- **C.** Third
- **D.** Fourth

**2.** Another question? *Choose one.*

- **A.** One
- **B.** Two
- **C.** Three
- **D.** Four
`;

const KEY = `
**1. B.** Because of the reason. (A) is wrong. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [Read me](https://example.test/8-2)

**2. D.** Because of the other reason. *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [Read me](https://example.test/4-2)
`;

describe("the exam blueprint", () => {
  it("names the eight domains of the exam guide", () => {
    expect(BLUEPRINT).toHaveLength(8);
    expect(BLUEPRINT.map((domain) => domain.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(domainName(8)).toBe("Tools and MCP");
    expect(objectiveTitle("7.3")).toBe("API Key and Credential Handling");
  });

  it("renders the blueprint as a table", () => {
    const table = blueprintTable();
    expect(table).toContain("| 8 | Tools and MCP |");
    expect(table).toContain("8.3 Capability Mechanism Selection");
  });
});

describe("the question parser", () => {
  it("reads the questions and their options", () => {
    const questions = parseQuestions(QUESTIONS);
    expect(questions).toHaveLength(2);
    expect(questions[0].number).toBe(1);
    expect(questions[0].text).toContain("What is the cause?");
    expect(questions[0].options.map((option) => option.letter)).toEqual(["A", "B", "C", "D"]);
  });

  it("reads the key with the domain and the objective", () => {
    const key = parseKey(KEY);
    expect(key).toHaveLength(2);
    expect(key[0]).toMatchObject({
      number: 1,
      letter: "B",
      domain: 8,
      objectiveCode: "8.2",
      readUrl: "https://example.test/8-2",
    });
    expect(key[1].objectiveTitle).toBe("Failure-Mode Diagnosis");
  });
});

describe("the answer sheet parser", () => {
  it("reads a list of answers", () => {
    const answers = parseAnswerSheet("Practice: 1 B, 2 D, 3 A");
    expect(answers.get(1)).toBe("B");
    expect(answers.get(2)).toBe("D");
    expect(answers.get(3)).toBe("A");
  });

  it("reads one answer per line", () => {
    const answers = parseAnswerSheet("12. C\n13. A");
    expect(answers.get(12)).toBe("C");
    expect(answers.get(13)).toBe("A");
  });
});

describe("the scorer", () => {
  it("scores right and wrong answers", () => {
    const key = parseKey(KEY);
    const scorecard = score(key, parseAnswerSheet("1 B, 2 A"));
    expect(scorecard.total).toBe(2);
    expect(scorecard.correct).toBe(1);
    expect(scorecard.percent).toBe(50);
    expect(scorecard.answered).toBe(2);
    expect(scorecard.missed[0]).toMatchObject({ number: 2, given: "A", key: "D", domain: 4 });
  });

  it("counts an unanswered question as wrong and unanswered", () => {
    const key = parseKey(KEY);
    const scorecard = score(key, parseAnswerSheet("1 B"));
    expect(scorecard.answered).toBe(1);
    expect(scorecard.correct).toBe(1);
    expect(scorecard.missed[0].given).toBeNull();
  });

  it("scores each domain on its own", () => {
    const key = parseKey(KEY);
    const scorecard = score(key, parseAnswerSheet("1 B, 2 D"));
    expect(scorecard.domains).toHaveLength(2);
    expect(scorecard.domains[0]).toMatchObject({ domain: 4, correct: 1, total: 1, percent: 100 });
    expect(scorecard.domains[1]).toMatchObject({ domain: 8, correct: 1, total: 1, percent: 100 });
  });

  it("writes a report a learner can put in their work folder", () => {
    const key = parseKey(KEY);
    const report = renderReport(score(key, parseAnswerSheet("1 B, 2 A")), "Mock A");
    expect(report).toContain("# Mock A");
    expect(report).toContain("**Score: 1/2 (50%).**");
    expect(report).toContain("| 8 | Tools and MCP | 1 | 1 | 100% |");
    expect(report).toContain("https://example.test/4-2");
  });
});
