import type { Scorecard } from "./exam.ts";
import { DRILLS, drillsForObjective, type Drill } from "./drills.ts";

export interface ObjectiveGap {
  objectiveCode: string;
  objectiveTitle: string;
  domain: number;
  correct: number;
  total: number;
  percent: number;
  drills: Drill[];
}

export interface RevisionPlan {
  generatedFrom: string;
  overallPercent: number;
  gaps: ObjectiveGap[];
  sessions: Array<{ objectiveCode: string; minutes: number; focus: string }>;
}

export interface PlanOptions {
  targetPercent?: number;
  sessionMinutes?: number;
}

function minutesFor(percent: number): number {
  if (percent >= 80) return 30;
  if (percent >= 60) return 45;
  return 60;
}

export function planRevision(
  scorecard: Scorecard,
  options: PlanOptions = {},
): RevisionPlan {
  const target = options.targetPercent ?? 75;
  const sessionMinutes = options.sessionMinutes ?? 60;

  const byObjective = new Map<string, { correct: number; total: number; domain: number; title: string }>();
  for (const domain of scorecard.domains) {
    for (const missed of scorecard.missed.filter((entry) => entry.domain === domain.domain)) {
      const bucket = byObjective.get(missed.objectiveCode) ?? {
        correct: 0,
        total: 0,
        domain: domain.domain,
        title: missed.objectiveTitle,
      };
      bucket.total += 1;
      byObjective.set(missed.objectiveCode, bucket);
    }
  }

  const gaps: ObjectiveGap[] = [...byObjective.entries()]
    .map(([objectiveCode, bucket]) => ({
      objectiveCode,
      objectiveTitle: bucket.title,
      domain: bucket.domain,
      correct: 0,
      total: bucket.total,
      percent: 0,
      drills: drillsForObjective(objectiveCode),
    }))
    .filter((gap) => gap.total > 0)
    .sort((left, right) => right.total - left.total || left.domain - right.domain);

  const sessions = gaps.map((gap) => ({
    objectiveCode: gap.objectiveCode,
    minutes: Math.min(sessionMinutes, minutesFor(gap.percent)),
    focus:
      gap.drills.length > 0
        ? `Re-read the objective, then run the drill "${gap.drills[0].title}".`
        : `Re-read the objective and the book section the missed questions name.`,
  }));

  return {
    generatedFrom: `${scorecard.correct}/${scorecard.total}`,
    overallPercent: scorecard.percent,
    gaps: gaps.filter((gap) => gap.percent < target),
    sessions,
  };
}

export function renderPlan(plan: RevisionPlan): string {
  const lines: string[] = [];
  lines.push("# Revision plan");
  lines.push("");
  lines.push(
    `Built from the scorecard ${plan.generatedFrom} (${plan.overallPercent}%). The weakest objectives come first.`,
  );
  lines.push("");
  lines.push("| Objective | Domain | Missed | Drills ready |");
  lines.push("| --- | --- | --- | --- |");
  for (const gap of plan.gaps) {
    lines.push(
      `| ${gap.objectiveCode} ${gap.objectiveTitle} | ${gap.domain} | ${gap.total} | ${gap.drills.length} |`,
    );
  }
  lines.push("");
  lines.push("## The sessions");
  lines.push("");
  for (const session of plan.sessions) {
    lines.push(
      `- **${session.objectiveCode}** (${session.minutes} minutes): ${session.focus}`,
    );
  }
  lines.push("");
  lines.push(`There are ${DRILLS.length} drills in the catalogue.`);
  lines.push("");
  return lines.join("\n");
}
