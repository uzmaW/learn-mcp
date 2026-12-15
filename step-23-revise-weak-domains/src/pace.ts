export interface PaceEntry {
  domain: number;
  seconds: number;
  questions: number;
}

export interface PaceReport {
  totalSeconds: number;
  budgetSeconds: number;
  perQuestionSeconds: number;
  overBudget: boolean;
  slowest: PaceEntry[];
}

export function paceReport(
  entries: PaceEntry[],
  budgetSeconds: number,
): PaceReport {
  const totalSeconds = entries.reduce((sum, entry) => sum + entry.seconds, 0);
  const questions = entries.reduce((sum, entry) => sum + entry.questions, 0);
  const slowest = [...entries]
    .sort((left, right) => right.seconds - left.seconds)
    .slice(0, 3);
  return {
    totalSeconds,
    budgetSeconds,
    perQuestionSeconds: questions === 0 ? 0 : Math.round(totalSeconds / questions),
    overBudget: totalSeconds > budgetSeconds,
    slowest,
  };
}

export function renderPace(report: PaceReport): string {
  const minutes = Math.floor(report.totalSeconds / 60);
  const seconds = report.totalSeconds % 60;
  const budgetMinutes = Math.floor(report.budgetSeconds / 60);
  const lines: string[] = [];
  lines.push("# Pace drill");
  lines.push("");
  lines.push(
    `You took ${minutes} minutes ${seconds} seconds against a ${budgetMinutes} minute budget, so ${Math.round(
      report.perQuestionSeconds,
    )} seconds per question.`,
  );
  lines.push("");
  lines.push(report.overBudget ? "You are over budget." : "You are inside the budget.");
  lines.push("");
  lines.push("## Where the time went");
  lines.push("");
  lines.push("| Domain | Seconds | Questions |");
  lines.push("| --- | --- | --- |");
  for (const entry of report.slowest) {
    lines.push(`| ${entry.domain} | ${entry.seconds} | ${entry.questions} |`);
  }
  lines.push("");
  return lines.join("\n");
}
