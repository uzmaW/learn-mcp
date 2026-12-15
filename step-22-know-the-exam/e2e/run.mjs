import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const stepDir = resolve(here, "..");
const repoRoot = resolve(stepDir, "..");
const practiceReadme = resolve(repoRoot, "step-01-hello-world/README.md");
const mockDir = resolve(repoRoot, "step-24-timed-practice/mock");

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

const workdir = mkdtempSync(join(tmpdir(), "step-22-e2e-"));
try {
  assert(existsSync(practiceReadme), "the step 1 README should exist");

  const readme = readFileSync(practiceReadme, "utf8");
  const keyEntries = [...readme.matchAll(/^\*\*(\d+)\.\s*([A-D])\.\*\*/gm)].map((match) => ({
    number: Number(match[1]),
    letter: match[2],
  }));
  check("the step 1 practice questions have an answer key", () => {
    assert(keyEntries.length === 10, `the README should key 10 questions, found ${keyEntries.length}`);
  });

  const sheetPath = join(workdir, "my-answers.md");
  writeFileSync(
    sheetPath,
    keyEntries.map((entry) => `${entry.number}. ${entry.letter}`).join("\n"),
    "utf8",
  );

  const reportPath = join(workdir, "scorecard.md");
  const result = spawnSync(
    "node",
    [
      "--experimental-strip-types",
      "src/score-cli.ts",
      "--questions",
      practiceReadme,
      "--key",
      practiceReadme,
      "--answers",
      sheetPath,
      "--out",
      reportPath,
      "--title",
      "Step 1 practice questions",
    ],
    { cwd: stepDir, encoding: "utf8" },
  );

  check("the scorer runs against a step README", () => {
    assert(result.status === 0, `the scorer failed: ${result.stderr}`);
    assert(existsSync(reportPath), "the scorer should write the report");
  });

  check("a perfect sheet scores every practice question", () => {
    const report = readFileSync(reportPath, "utf8");
    assert(report.includes("**Score: 10/10 (100%).**"), report.slice(0, 300));
  });

  check("the report names the domains the questions belong to", () => {
    const report = readFileSync(reportPath, "utf8");
    assert(report.includes("| 8 | Tools and MCP |"), report.slice(0, 600));
  });

  const wrongSheetPath = join(workdir, "wrong-answers.md");
  writeFileSync(
    wrongSheetPath,
    keyEntries
      .map((entry) => {
        const wrong = ["A", "B", "C", "D"].find((letter) => letter !== entry.letter);
        return `${entry.number}. ${wrong}`;
      })
      .join("\n"),
    "utf8",
  );
  const wrongResult = spawnSync(
    "node",
    [
      "--experimental-strip-types",
      "src/score-cli.ts",
      "--questions",
      practiceReadme,
      "--key",
      practiceReadme,
      "--answers",
      wrongSheetPath,
    ],
    { cwd: stepDir, encoding: "utf8" },
  );

  check("a wrong sheet scores zero and names what to read", () => {
    assert(wrongResult.status === 0, `the scorer failed: ${wrongResult.stderr}`);
    assert(wrongResult.stdout.includes("Score: 0/10 (0%)"), wrongResult.stdout.slice(0, 300));
    assert(wrongResult.stdout.includes("What to revise"), wrongResult.stdout.slice(0, 400));
  });

  check("the scorer refuses a missing answer sheet", () => {
    const missing = spawnSync(
      "node",
      ["--experimental-strip-types", "src/score-cli.ts", "--questions", practiceReadme],
      { cwd: stepDir, encoding: "utf8" },
    );
    assert(missing.status === 1, "the scorer should exit with 1");
    assert(missing.stderr.includes("Usage:"), missing.stderr.slice(0, 200));
  });

  if (existsSync(join(mockDir, "answers.md"))) {
    const mockKey = readFileSync(join(mockDir, "answers.md"), "utf8");
    const mockEntries = [...mockKey.matchAll(/^\*\*(\d+)\.\s*([A-D])\.\*\*/gm)].map((match) => ({
      number: Number(match[1]),
      letter: match[2],
    }));
    const mockSheet = join(workdir, "mock-answers.md");
    writeFileSync(
      mockSheet,
      mockEntries.map((entry) => `${entry.number}. ${entry.letter}`).join("\n"),
      "utf8",
    );
    const mockResult = spawnSync(
      "node",
      [
        "--experimental-strip-types",
        "src/score-cli.ts",
        "--questions",
        join(mockDir, "questions.md"),
        "--key",
        join(mockDir, "answers.md"),
        "--answers",
        mockSheet,
      ],
      { cwd: stepDir, encoding: "utf8" },
    );
    check("the 70-question mock scores as well", () => {
      assert(mockResult.status === 0, `the scorer failed: ${mockResult.stderr}`);
      assert(
        mockResult.stdout.includes("Score: 70/70 (100%)"),
        mockResult.stdout.slice(0, 300),
      );
    });
  }
} finally {
  rmSync(workdir, { recursive: true, force: true });
}

const failed = results.filter((result) => !result.ok);
console.log("");
console.log(`${results.length - failed.length}/${results.length} e2e checks passed.`);
process.exit(failed.length === 0 ? 0 : 1);
