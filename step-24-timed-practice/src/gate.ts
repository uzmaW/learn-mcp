import type { Scorecard } from "./exam.ts";

export interface SittingAnswer {
  question: number;
  letter: string;
  seconds: number;
}

export interface Sitting {
  name: string;
  startedAt: string;
  answers: SittingAnswer[];
}

export interface SittingResult {
  name: string;
  scorecard: Scorecard;
  durationSeconds: number;
  perQuestionSeconds: number;
  unanswered: number;
}

export function durationOf(sitting: Sitting): number {
  return sitting.answers.reduce((sum, answer) => sum + answer.seconds, 0);
}

export function resultFor(
  sitting: Sitting,
  scorecard: Scorecard,
): SittingResult {
  const durationSeconds = durationOf(sitting);
  const answered = sitting.answers.length;
  return {
    name: sitting.name,
    scorecard,
    durationSeconds,
    perQuestionSeconds:
      answered === 0 ? 0 : Math.round(durationSeconds / answered),
    unanswered: Math.max(0, scorecard.total - answered),
  };
}

export const GATE = {
  overallPercent: 85,
  weakestDomainPercent: 75,
  sittingsRequired: 2,
} as const;

export interface GateDecision {
  ready: boolean;
  reasons: string[];
  sittings: Array<{ name: string; percent: number; weakestDomain: number }>;
}

export function weakestDomainPercent(scorecard: Scorecard): number {
  if (scorecard.domains.length === 0) return 0;
  return Math.min(...scorecard.domains.map((domain) => domain.percent));
}

export function gateDecision(results: SittingResult[]): GateDecision {
  const reasons: string[] = [];
  if (results.length < GATE.sittingsRequired) {
    reasons.push(
      `Only ${results.length} sitting(s) recorded; the gate needs ${GATE.sittingsRequired}.`,
    );
  }

  const recent = results.slice(-GATE.sittingsRequired);
  for (const result of recent) {
    if (result.scorecard.percent < GATE.overallPercent) {
      reasons.push(
        `${result.name} scored ${result.scorecard.percent}%, below the ${GATE.overallPercent}% the gate needs.`,
      );
    }
    const weakest = weakestDomainPercent(result.scorecard);
    if (weakest < GATE.weakestDomainPercent) {
      reasons.push(
        `${result.name} has a domain at ${weakest}%, below the ${GATE.weakestDomainPercent}% floor.`,
      );
    }
  }

  return {
    ready: reasons.length === 0,
    reasons,
    sittings: recent.map((result) => ({
      name: result.name,
      percent: result.scorecard.percent,
      weakestDomain: weakestDomainPercent(result.scorecard),
    })),
  };
}

export function renderDecision(decision: GateDecision): string {
  const lines: string[] = [];
  lines.push("# Exam readiness");
  lines.push("");
  lines.push(
    decision.ready
      ? "**Ready to book.** The last two sittings meet the gate."
      : "**Not ready to book yet.**",
  );
  lines.push("");
  lines.push("| Sitting | Score | Weakest domain |");
  lines.push("| --- | --- | --- |");
  for (const sitting of decision.sittings) {
    lines.push(
      `| ${sitting.name} | ${sitting.percent}% | ${sitting.weakestDomain}% |`,
    );
  }
  if (decision.reasons.length > 0) {
    lines.push("");
    lines.push("## What is still open");
    lines.push("");
    for (const reason of decision.reasons) lines.push(`- ${reason}`);
  }
  lines.push("");
  return lines.join("\n");
}
