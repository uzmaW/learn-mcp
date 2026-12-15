import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const stepDir = resolve(here, "..");
const mockA = resolve(stepDir, "mock");
const mockB = resolve(stepDir, "mock-b");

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

function keyOf(dir) {
  const text = readFileSync(join(dir, "answers.md"), "utf8");
  return [...text.matchAll(/^\*\*(\d+)\.\s*([A-D])\.\*\*/gm)].map((match) => ({
    number: Number(match[1]),
    letter: match[2],
  }));
}

function sheet(entries, wrongEvery = 0) {
  return entries
    .map((entry, index) => {
      if (wrongEvery === 0 || index % (wrongEvery + 1) !== 0) {
        return `${entry.number}. ${entry.letter} (90s)`;
      }
      const wrong = ["A", "B", "C", "D"].find((letter) => letter !== entry.letter);
      return `${entry.number}. ${wrong} (90s)`;
    })
    .join("\n");
}

const workdir = mkdtempSync(join(tmpdir(), "step-24-e2e-"));
try {
  const entriesA = keyOf(mockA);
  const entriesB = keyOf(mockB);
  check("both mocks carry 70 questions", () => {
    assert(entriesA.length === 70, `mock A has ${entriesA.length}`);
    assert(entriesB.length === 70, `mock B has ${entriesB.length}`);
  });

  const goodA = join(workdir, "a-good.md");
  const goodB = join(workdir, "b-good.md");
  writeFileSync(goodA, sheet(entriesA), "utf8");
  writeFileSync(goodB, sheet(entriesB), "utf8");

  const decisionPath = join(workdir, "decision.md");
  const decision = spawnSync(
    "node",
    [
      "--experimental-strip-types",
      "src/gate-cli.ts",
      "--sitting",
      `Mock A=${join(mockA, "questions.md")}:${join(mockA, "answers.md")}:${goodA}`,
      "--sitting",
      `Mock B=${join(mockB, "questions.md")}:${join(mockB, "answers.md")}:${goodB}`,
      "--out",
      decisionPath,
    ],
    { cwd: stepDir, encoding: "utf8" },
  );

  check("two good sittings pass the gate", () => {
    assert(decision.status === 0, `the gate failed: ${decision.stderr}`);
    const text = readFileSync(decisionPath, "utf8");
    assert(text.includes("Ready to book"), text.slice(0, 300));
    assert(text.includes("| Mock A | 100% |"), text.slice(0, 400));
  });

  const weakA = join(workdir, "a-weak.md");
  writeFileSync(weakA, sheet(entriesA, 4), "utf8");
  const weakDecision = spawnSync(
    "node",
    [
      "--experimental-strip-types",
      "src/gate-cli.ts",
      "--sitting",
      `Mock A=${join(mockA, "questions.md")}:${join(mockA, "answers.md")}:${weakA}`,
      "--sitting",
      `Mock B=${join(mockB, "questions.md")}:${join(mockB, "answers.md")}:${goodB}`,
    ],
    { cwd: stepDir, encoding: "utf8" },
  );

  check("one weak sitting keeps the learner from booking", () => {
    assert(weakDecision.status === 0, `the gate failed: ${weakDecision.stderr}`);
    assert(weakDecision.stdout.includes("Not ready to book"), weakDecision.stdout.slice(0, 300));
    assert(weakDecision.stdout.includes("## What is still open"), weakDecision.stdout.slice(0, 400));
  });

  check("one sitting alone is not enough", () => {
    const single = spawnSync(
      "node",
      [
        "--experimental-strip-types",
        "src/gate-cli.ts",
        "--sitting",
        `Mock A=${join(mockA, "questions.md")}:${join(mockA, "answers.md")}:${goodA}`,
      ],
      { cwd: stepDir, encoding: "utf8" },
    );
    assert(single.status === 0, `the gate failed: ${single.stderr}`);
    assert(single.stdout.includes("Only 1 sitting"), single.stdout.slice(0, 300));
  });

  check("the gate refuses a malformed sitting", () => {
    const broken = spawnSync(
      "node",
      ["--experimental-strip-types", "src/gate-cli.ts", "--sitting", "broken"],
      { cwd: stepDir, encoding: "utf8" },
    );
    assert(broken.status !== 0, "the gate should fail on a malformed sitting");
  });
} finally {
  rmSync(workdir, { recursive: true, force: true });
}

const failed = results.filter((result) => !result.ok);
console.log("");
console.log(`${results.length - failed.length}/${results.length} e2e checks passed.`);
process.exit(failed.length === 0 ? 0 : 1);
