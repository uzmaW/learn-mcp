import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const stepDir = resolve(here, "..");
const repoRoot = resolve(stepDir, "..");
const practiceReadme = resolve(repoRoot, "step-01-hello-world/README.md");

const results = [];
function check(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.log(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const workdir = mkdtempSync(join(tmpdir(), "step-23-e2e-"));
try {
  const keyPath = practiceReadme;
  const keyText = readFileSync(keyPath, "utf8");
  const keyEntries = [...keyText.matchAll(/^\*\*(\d+)\.\s*([A-D])\.\*\*/gm)].map((match) => ({
    number: Number(match[1]),
    letter: match[2],
  }));

  const sheetPath = join(workdir, "my-answers.md");
  writeFileSync(
    sheetPath,
    keyEntries
      .map((entry) => `${entry.number}. ${entry.letter}`)
      .join("\n"),
    "utf8",
  );

  const planPath = join(workdir, "plan.md");
  const plan = spawnSync(
    "node",
    [
      "--experimental-strip-types",
      "src/plan-cli.ts",
      "--key",
      keyPath,
      "--answers",
      sheetPath,
      "--out",
      planPath,
    ],
    { cwd: stepDir, encoding: "utf8" },
  );

  check("the planner runs against the real mock key", () => {
    assert(plan.status === 0, `the planner failed: ${plan.stderr}`);
    assert(existsSync(planPath), "the planner should write the plan");
  });

  check("a perfect sheet leaves no revision gap", () => {
    const text = readFileSync(planPath, "utf8");
    assert(text.includes("# Revision plan"), text.slice(0, 200));
    assert(text.includes("100%"), text.slice(0, 400));
  });

  const weakSheetPath = join(workdir, "weak-answers.md");
  writeFileSync(
    weakSheetPath,
    keyEntries
      .map((entry, index) => {
        if (index % 3 !== 0) return `${entry.number}. ${entry.letter}`;
        const wrong = ["A", "B", "C", "D"].find((letter) => letter !== entry.letter);
        return `${entry.number}. ${wrong}`;
      })
      .join("\n"),
    "utf8",
  );
  const weakPlan = spawnSync(
    "node",
    [
      "--experimental-strip-types",
      "src/plan-cli.ts",
      "--key",
      keyPath,
      "--answers",
      weakSheetPath,
    ],
    { cwd: stepDir, encoding: "utf8" },
  );

  check("a weak sheet produces gaps and sessions", () => {
    assert(weakPlan.status === 0, `the planner failed: ${weakPlan.stderr}`);
    assert(weakPlan.stdout.includes("## The sessions"), weakPlan.stdout.slice(0, 300));
    assert(weakPlan.stdout.includes("| Objective |"), weakPlan.stdout.slice(0, 300));
  });

  check("a drill can be printed on its own", () => {
    const drill = spawnSync(
      "node",
      ["--experimental-strip-types", "src/plan-cli.ts", "--drill", "tenant-check-removed"],
      { cwd: stepDir, encoding: "utf8" },
    );
    assert(drill.status === 0, `the drill failed: ${drill.stderr}`);
    assert(drill.stdout.includes("## Plant the fault"), drill.stdout.slice(0, 200));
  });

  check("an unknown drill is refused", () => {
    const drill = spawnSync(
      "node",
      ["--experimental-strip-types", "src/plan-cli.ts", "--drill", "nope"],
      { cwd: stepDir, encoding: "utf8" },
    );
    assert(drill.status === 1, "the CLI should exit with 1");
    assert(drill.stderr.includes("Unknown drill"), drill.stderr.slice(0, 200));
  });
} finally {
  rmSync(workdir, { recursive: true, force: true });
}

const failed = results.filter((result) => !result.ok);
console.log("");
console.log(`${results.length - failed.length}/${results.length} e2e checks passed.`);
process.exit(failed.length === 0 ? 0 : 1);
