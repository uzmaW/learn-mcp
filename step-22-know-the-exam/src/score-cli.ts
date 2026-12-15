import { readFileSync, writeFileSync } from "node:fs";

import {
  parseAnswerSheet,
  parseKey,
  parseQuestions,
  renderReport,
  score,
} from "./exam.ts";

interface Options {
  questions: string;
  key: string;
  answers: string;
  out?: string;
  title: string;
}

function usage(): string {
  return [
    "Usage:",
    "  npm run score -- --questions <questions.md> --key <answers.md> --answers <sheet.md> [--out <report.md>]",
    "",
    "The answer sheet is a list of answers such as:",
    "  Practice: 1 B, 2 D, 3 A",
].join("\n");
}

export function main(argv: string[]): number {
  const options: Options = {
    questions: "",
    key: "",
    answers: "",
    title: "Exam scorecard",
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = argv[index + 1];
    switch (argument) {
      case "--questions":
        options.questions = value ?? "";
        index += 1;
        break;
      case "--key":
        options.key = value ?? "";
        index += 1;
        break;
      case "--answers":
        options.answers = value ?? "";
        index += 1;
        break;
      case "--out":
        options.out = value;
        index += 1;
        break;
      case "--title":
        options.title = value ?? options.title;
        index += 1;
        break;
      default:
        break;
    }
  }

  if (!options.questions || !options.key || !options.answers) {
    console.error(usage());
    return 1;
  }

  const questions = parseQuestions(readFileSync(options.questions, "utf8"));
  const key = parseKey(readFileSync(options.key, "utf8"));
  const answers = parseAnswerSheet(readFileSync(options.answers, "utf8"));
  if (questions.length === 0) {
    console.error(`No questions found in ${options.questions}.`);
    return 1;
  }
  if (key.length === 0) {
    console.error(`No answer key found in ${options.key}.`);
    return 1;
  }

  const scorecard = score(key, answers);
  const report = renderReport(scorecard, options.title);
  if (options.out) {
    writeFileSync(options.out, report, "utf8");
    console.log(`Wrote ${options.out}`);
  } else {
    console.log(report);
  }
  console.log(
    `Score: ${scorecard.correct}/${scorecard.total} (${scorecard.percent}%), answered ${scorecard.answered}.`,
  );
  return 0;
}

const invokedDirectly = process.argv[1]?.endsWith("score-cli.ts") ?? false;
if (invokedDirectly) {
  process.exitCode = main(process.argv.slice(2));
}
