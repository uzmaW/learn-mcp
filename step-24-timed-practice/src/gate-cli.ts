import { writeFileSync } from "node:fs";

import { gateDecision, renderDecision } from "./gate.ts";
import { scoreSitting, type SittingFile } from "./sitting.ts";

interface Options {
  sittings: string[];
  out?: string;
}

function usage(): string {
  return [
    "Usage:",
    "  npm run gate -- --sitting <name>=<questions.md>:<key.md>:<answers.md> [--sitting ...] [--out <decision.md>]",
  ].join("\n");
}

function parseSitting(value: string): SittingFile {
  const [name, rest] = value.split("=");
  const [questionsPath, keyPath, answersPath] = (rest ?? "").split(":");
  if (!name || !questionsPath || !keyPath || !answersPath) {
    throw new Error(`A sitting must look like name=questions:key:answers, got ${value}.`);
  }
  return { name, questionsPath, keyPath, answersPath };
}

export function main(argv: string[]): number {
  const options: Options = { sittings: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = argv[index + 1];
    switch (argument) {
      case "--sitting":
        options.sittings.push(value ?? "");
        index += 1;
        break;
      case "--out":
        options.out = value;
        index += 1;
        break;
      default:
        break;
    }
  }

  if (options.sittings.length === 0) {
    console.error(usage());
    return 1;
  }

  const results = options.sittings.map((value) => scoreSitting(parseSitting(value)));
  const decision = renderDecision(gateDecision(results));
  if (options.out) {
    writeFileSync(options.out, decision, "utf8");
    console.log(`Wrote ${options.out}`);
  } else {
    console.log(decision);
  }
  return 0;
}

const invokedDirectly = process.argv[1]?.endsWith("gate-cli.ts") ?? false;
if (invokedDirectly) {
  process.exitCode = main(process.argv.slice(2));
}
