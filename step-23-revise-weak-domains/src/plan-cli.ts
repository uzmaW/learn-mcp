import { readFileSync, writeFileSync } from "node:fs";

import { parseAnswerSheet, parseKey, score } from "./exam.ts";
import { planRevision, renderPlan } from "./planner.ts";
import { DRILLS, drillById, renderDrill } from "./drills.ts";

interface Options {
  key: string;
  answers: string;
  out?: string;
  drill?: string;
}

function usage(): string {
  return [
    "Usage:",
    "  npm run plan -- --key <answers.md> --answers <sheet.md> [--out <plan.md>]",
    "  npm run plan -- --drill <drill-id>",
  ].join("\n");
}

export function main(argv: string[]): number {
  const options: Options = { key: "", answers: "" };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = argv[index + 1];
    switch (argument) {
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
      case "--drill":
        options.drill = value;
        index += 1;
        break;
      default:
        break;
    }
  }

  if (options.drill) {
    const drill = drillById(options.drill);
    if (!drill) {
      console.error(`Unknown drill. There are ${DRILLS.length} drills.`);
      return 1;
    }
    console.log(renderDrill(drill));
    return 0;
  }

  if (!options.key || !options.answers) {
    console.error(usage());
    return 1;
  }

  const key = parseKey(readFileSync(options.key, "utf8"));
  const answers = parseAnswerSheet(readFileSync(options.answers, "utf8"));
  const plan = renderPlan(planRevision(score(key, answers)));
  if (options.out) {
    writeFileSync(options.out, plan, "utf8");
    console.log(`Wrote ${options.out}`);
  } else {
    console.log(plan);
  }
  return 0;
}

const invokedDirectly = process.argv[1]?.endsWith("plan-cli.ts") ?? false;
if (invokedDirectly) {
  process.exitCode = main(process.argv.slice(2));
}
