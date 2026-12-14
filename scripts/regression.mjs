#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");
const manifest = JSON.parse(readFileSync(join(here, "steps.json"), "utf8"));
const args = process.argv.slice(2);
const runAll = args.includes("--all");
const only = args.find((arg) => arg.startsWith("--step="))?.split("=")[1] ?? null;

function git(argsToRun, cwd = repoRoot) {
  return execFileSync("git", argsToRun, { cwd, encoding: "utf8" }).trim();
}

function run(command, cwd) {
  const result = spawnSync(command, {
    cwd,
    shell: true,
    encoding: "utf8",
    env: { ...process.env, CI: "1" },
  });
  return {
    ok: result.status === 0,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
  };
}

function ensureDependencies(dir) {
  if (existsSync(join(dir, "node_modules"))) return true;
  if (!existsSync(join(dir, "package.json"))) return false;
  const install = run("npm install --no-audit --no-fund", dir);
  return install.ok;
}

function testStep(step, dir, label) {
  const results = [];
  if (!existsSync(join(dir, "package.json"))) {
    return [{ name: `${label}: package`, ok: false, output: "package.json missing" }];
  }
  if (!ensureDependencies(dir)) {
    return [{ name: `${label}: install`, ok: false, output: "npm install failed" }];
  }
  if (step.unit) {
    const unit = run(step.unit, dir);
    results.push({ name: `${label}: unit`, ok: unit.ok, output: unit.output });
  }
  if (step.e2e) {
    const e2e = run(step.e2e, dir);
    results.push({ name: `${label}: e2e`, ok: e2e.ok, output: e2e.output });
  }
  return results;
}

function currentStep() {
  const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
  return manifest.steps.find((step) => step.branch === branch) ?? null;
}

function summaryLine(result) {
  const lines = result.output
    .split("\n")
    .filter((line) => /Tests|Test Files|pass|fail|error/i.test(line))
    .slice(-6)
    .join(" | ");
  return `${result.ok ? "PASS" : "FAIL"} ${result.name}${lines ? ` :: ${lines}` : ""}`;
}

let failures = 0;

if (runAll) {
  const workdir = mkdtempSync(join(tmpdir(), "mcp-regression-"));
  const steps = only ? manifest.steps.filter((step) => step.id === only) : manifest.steps;
  try {
    for (const step of steps) {
      if (!step.branch) continue;
      const worktree = join(workdir, step.dir);
      let exists = true;
      try {
        git(["worktree", "add", "--detach", worktree, step.branch]);
      } catch {
        exists = false;
      }
      if (!exists) {
        console.log(`SKIP ${step.id}: branch ${step.branch} not found`);
        continue;
      }
      const results = testStep(step, join(worktree, step.dir), step.id);
      for (const result of results) {
        if (!result.ok) failures += 1;
        console.log(summaryLine(result));
      }
      git(["worktree", "remove", "--force", worktree]);
    }
  } finally {
    rmSync(workdir, { recursive: true, force: true });
    try {
      git(["worktree", "prune"]);
    } catch {
      // Nothing to prune.
    }
  }
} else {
  const step = currentStep();
  if (!step) {
    console.log(`No step registered for branch ${git(["rev-parse", "--abbrev-ref", "HEAD"])}`);
    process.exit(1);
  }
  const results = testStep(step, join(repoRoot, step.dir), step.id);
  for (const result of results) {
    if (!result.ok) failures += 1;
    console.log(summaryLine(result));
    if (!result.ok) console.log(result.output.slice(-4000));
  }
}

console.log("");
console.log(failures === 0 ? "Regression suite green." : `Regression suite failed: ${failures} failing check(s).`);
process.exit(failures === 0 ? 0 : 1);
