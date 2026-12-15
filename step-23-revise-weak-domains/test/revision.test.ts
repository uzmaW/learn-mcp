import { describe, expect, it } from "vitest";

import { DRILLS, drillById, drillsForObjective, renderDrill } from "../src/drills.ts";
import { planRevision, renderPlan } from "../src/planner.ts";
import { paceReport, renderPace } from "../src/pace.ts";
import { parseAnswerSheet, parseKey, score } from "../src/exam.ts";

const KEY = `
**1. B.** Because. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [Read me](https://example.test/8-2)

**2. D.** Because. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [Read me](https://example.test/7-2)

**3. A.** Because. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [Read me](https://example.test/8-1)
`;

describe("the drill catalogue", () => {
  it("has a drill for every objective it claims", () => {
    expect(DRILLS.length).toBeGreaterThanOrEqual(6);
    for (const drill of DRILLS) {
      expect(drill.id).toMatch(/^[a-z-]+$/);
      expect(drill.objective.code).toMatch(/^[0-9]+\.[0-9]+$/);
      expect(drill.diagnose.length).toBeGreaterThan(1);
      expect(drill.verify.length).toBeGreaterThan(1);
    }
  });

  it("finds the drills of an objective", () => {
    expect(drillsForObjective("7.2").length).toBeGreaterThanOrEqual(2);
    expect(drillsForObjective("9.9")).toEqual([]);
    expect(drillById("tenant-check-removed")?.objective.code).toBe("7.2");
    expect(drillById("nope")).toBeNull();
  });

  it("renders a drill the learner can follow without the AI", () => {
    const drill = drillById("tenant-check-removed");
    expect(drill).not.toBeNull();
    const text = renderDrill(drill as never);
    expect(text).toContain("## Plant the fault");
    expect(text).toContain("## Diagnose it yourself, with the AI closed");
    expect(text).toContain("## Prove the fix");
  });
});

describe("the revision planner", () => {
  const scorecard = score(parseKey(KEY), parseAnswerSheet("1 B, 2 A, 3 B"));

  it("lists the objectives with missed questions, weakest first", () => {
    const plan = planRevision(scorecard);
    expect(plan.gaps.length).toBeGreaterThan(0);
    expect(plan.gaps.map((gap) => gap.objectiveCode)).toContain("7.2");
    expect(plan.gaps.map((gap) => gap.objectiveCode)).toContain("8.1");
  });

  it("gives every gap a session with a time box", () => {
    const plan = planRevision(scorecard);
    expect(plan.sessions.length).toBeGreaterThan(0);
    for (const session of plan.sessions) {
      expect(session.minutes).toBeGreaterThan(0);
      expect(session.minutes).toBeLessThanOrEqual(60);
      expect(session.focus.length).toBeGreaterThan(10);
    }
  });

  it("writes a plan a learner can work through", () => {
    const plan = planRevision(scorecard);
    const text = renderPlan(plan);
    expect(text).toContain("# Revision plan");
    expect(text).toContain("7.2 Deterministic Guardrails");
    expect(text).toContain("drills in the catalogue");
  });
});

describe("the pace drill", () => {
  it("measures the time per question and the budget", () => {
    const report = paceReport(
      [
        { domain: 2, seconds: 600, questions: 16 },
        { domain: 7, seconds: 300, questions: 13 },
      ],
      7200,
    );
    expect(report.totalSeconds).toBe(900);
    expect(report.perQuestionSeconds).toBe(31);
    expect(report.overBudget).toBe(false);
    expect(report.slowest[0].domain).toBe(2);
  });

  it("says when the learner is over budget", () => {
    const report = paceReport([{ domain: 2, seconds: 8000, questions: 16 }], 7200);
    expect(report.overBudget).toBe(true);
    expect(renderPace(report)).toContain("You are over budget.");
  });
});
