import { readFileSync, writeFileSync } from "node:fs";

import {
  parseAnswerSheet,
  parseKey,
  parseQuestions,
  renderReport,
  score,
  type Scorecard,
} from "./exam.ts";
import {
  gateDecision,
  renderDecision,
  resultFor,
  weakestDomainPercent,
  type Sitting,
  type SittingResult,
} from "./gate.ts";

export interface SittingFile {
  name: string;
  questionsPath: string;
  keyPath: string;
  answersPath: string;
  startedAt?: string;
}

export function loadSitting(file: SittingFile): Sitting {
  const text = readFileSync(file.answersPath, "utf8");
  const answers = parseAnswerSheet(text);
  const seconds = new Map<number, number>();
  for (const match of text.matchAll(/(\d+)\s*[.):\-]?\s*([A-D])\s*\((\d+)s\)/g)) {
    seconds.set(Number(match[1]), Number(match[3]));
  }
  return {
    name: file.name,
    startedAt: file.startedAt ?? "",
    answers: [...answers.entries()].map(([question, letter]) => ({
      question,
      letter,
      seconds: seconds.get(question) ?? 0,
    })),
  };
}

export function scoreSitting(file: SittingFile): SittingResult {
  const questions = parseQuestions(readFileSync(file.questionsPath, "utf8"));
  const key = parseKey(readFileSync(file.keyPath, "utf8"));
  const sitting = loadSitting(file);
  const scorecard: Scorecard = score(key, parseAnswerSheet(readFileSync(file.answersPath, "utf8")));
  if (questions.length === 0) {
    throw new Error(`No questions found in ${file.questionsPath}.`);
  }
  return resultFor(sitting, scorecard);
}

export function decide(results: SittingResult[]): string {
  return renderDecision(gateDecision(results));
}

export function reportFor(file: SittingFile, result: SittingResult): string {
  const scorecard = result.scorecard;
  const report = renderReport(scorecard, `${file.name}`);
  return [
    report.trimEnd(),
    "",
    `Time: ${Math.floor(result.durationSeconds / 60)} minutes ${result.durationSeconds % 60} seconds, ${result.perQuestionSeconds} seconds per question.`,
    `Unanswered: ${result.unanswered}. Weakest domain: ${weakestDomainPercent(scorecard)}%.`,
    "",
  ].join("\n");
}

export function writeFile(path: string, content: string): void {
  writeFileSync(path, content, "utf8");
}
