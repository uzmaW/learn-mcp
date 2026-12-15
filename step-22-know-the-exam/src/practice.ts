import { readFileSync, writeFileSync } from "node:fs";

import {
  BLUEPRINT,
  parseAnswerSheet,
  parseKey,
  parseQuestions,
  renderReport,
  score,
  type Scorecard,
} from "./exam.ts";

export interface PracticeFile {
  step: string;
  questionsPath: string;
  keyPath: string;
}

export function scorePracticeFile(
  file: PracticeFile,
  answersText: string,
): Scorecard {
  const questions = parseQuestions(readFileSync(file.questionsPath, "utf8"));
  const key = parseKey(readFileSync(file.keyPath, "utf8"));
  if (questions.length === 0) {
    throw new Error(`No practice questions found in ${file.questionsPath}.`);
  }
  if (key.length === 0) {
    throw new Error(`No answer key found in ${file.keyPath}.`);
  }
  return score(key, parseAnswerSheet(answersText));
}

export function blueprintTable(): string {
  const lines: string[] = ["| Domain | Name | Objectives |", "| --- | --- | --- |"];
  for (const domain of BLUEPRINT) {
    const objectives = domain.objectives
      .map((objective) => `${objective.code} ${objective.title}`)
      .join("<br>");
    lines.push(`| ${domain.number} | ${domain.name} | ${objectives} |`);
  }
  return lines.join("\n");
}

export function readAnswers(path: string): string {
  return readFileSync(path, "utf8");
}

export function writeReport(path: string, report: string): void {
  writeFileSync(path, report, "utf8");
}
