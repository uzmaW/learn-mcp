#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CHECKS,
  analyzeToolFunction,
  buildTenantFilter,
  describeHttpResponse,
  findSecretFiles,
  hasClaudeProject,
  isTenantScoped,
  meetsMinimum,
  parseJsonBody,
  redactSecrets,
  summarizeChecks,
} from "./src/readiness.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");

function commandVersion(command, args = ["--version"]) {
  try {
    return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return "";
  }
}

function listFiles(dir, depth = 2) {
  const found = [];
  const walk = (current, level) => {
    if (level > depth || !existsSync(current)) return;
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      found.push(full);
      if (entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules") {
        walk(full, level + 1);
      }
    }
  };
  walk(dir, 0);
  return found;
}

const toolSource = `
export async function checkStock(raw: unknown, apiUrl: string): Promise<{ ok: boolean }> {
  const parsed = Input.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const res = await fetch(apiUrl);
  if (!res.ok) return { ok: false };
  return { ok: true };
}
`;

const results = [
  {
    id: "git",
    passed: commandVersion("git").length > 0,
    detail: commandVersion("git").trim() || "git is not on the PATH",
  },
  {
    id: "terminal",
    passed: meetsMinimum(commandVersion("node"), "24.0.0") && commandVersion("npm").length > 0,
    detail: `node ${commandVersion("node").trim()} npm ${commandVersion("npm").trim()}`,
  },
  {
    id: "typescript",
    passed: analyzeToolFunction(toolSource).ready,
    detail: "the sample tool validates input, awaits fetch and handles failures",
  },
  {
    id: "http",
    passed:
      describeHttpResponse({
        status: 200,
        headers: { get: () => "application/json" },
      }).isJson && parseJsonBody('{"default_branch":"main"}').ok,
    detail: "status, content type and JSON body parsing",
  },
  {
    id: "sql",
    passed: isTenantScoped("SELECT * FROM orders WHERE company_id = ?"),
    detail: `tenant filter builder produces: ${buildTenantFilter()}`,
  },
  {
    id: "secrets",
    passed: findSecretFiles(listFiles(repoRoot)).length === 0,
    detail: "no .env file with secrets is committed",
  },
  {
    id: "claude",
    passed: hasClaudeProject(listFiles(repoRoot, 1)),
    detail: "a .claude project folder exists in the repository",
  },
];

for (const result of results) {
  const title = CHECKS.find((check) => check.id === result.id)?.title ?? result.id;
  console.log(`${result.passed ? "PASS" : "FAIL"}  ${result.id} - ${title}: ${result.detail}`);
}

const summary = summarizeChecks(results);
console.log("");
console.log(`${summary.passed}/${summary.total} checks passed.`);

if (process.env.READINESS_SAMPLE) {
  console.log("");
  console.log("Sample secret redaction:");
  console.log(redactSecrets(process.env.READINESS_SAMPLE));
}

process.exit(summary.allPassed ? 0 : 1);
