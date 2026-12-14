import assert from "node:assert/strict";
import { describe, it } from "node:test";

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
  parseVersion,
  redactSecrets,
  summarizeChecks,
} from "../src/readiness.mjs";

describe("readiness checks", () => {
  it("defines the seven readiness checks", () => {
    assert.equal(CHECKS.length, 7);
    assert.deepEqual(
      CHECKS.map((check) => check.id),
      ["git", "terminal", "typescript", "http", "sql", "secrets", "claude"],
    );
  });

  it("parses tool versions", () => {
    assert.deepEqual(parseVersion("v24.21.0"), { major: 24, minor: 21, patch: 0 });
    assert.equal(parseVersion("not a version"), null);
  });

  it("compares versions against a minimum", () => {
    assert.equal(meetsMinimum("v24.0.0", "24.0.0"), true);
    assert.equal(meetsMinimum("v24.1.0", "24.0.0"), true);
    assert.equal(meetsMinimum("v23.9.9", "24.0.0"), false);
    assert.equal(meetsMinimum("v20.0.0", "18.0.0"), true);
  });

  it("reads a TypeScript tool function", () => {
    const source = `
      export async function checkStock(raw: unknown, apiUrl: string): Promise<{ ok: boolean }> {
        const parsed = Input.safeParse(raw);
        if (!parsed.success) return { ok: false };
        const res = await fetch(apiUrl);
        if (!res.ok) return { ok: false };
        return { ok: true };
      }
    `;
    const analysis = analyzeToolFunction(source);
    assert.equal(analysis.validatesInput, true);
    assert.equal(analysis.awaitsFetch, true);
    assert.equal(analysis.handlesFailure, true);
    assert.equal(analysis.ready, true);
  });

  it("flags a tool function that skips validation", () => {
    const analysis = analyzeToolFunction("export function add(a: number, b: number) { return a + b; }");
    assert.equal(analysis.validatesInput, false);
    assert.equal(analysis.ready, false);
  });

  it("describes an HTTP response", () => {
    const response = {
      status: 200,
      headers: { get: (name) => (name === "content-type" ? "application/json" : null) },
    };
    const described = describeHttpResponse(response);
    assert.equal(described.ok, true);
    assert.equal(described.isJson, true);
    assert.equal(described.family, "success");
  });

  it("describes a failed HTTP response", () => {
    const described = describeHttpResponse({ status: 404, headers: { get: () => "text/plain" } });
    assert.equal(described.ok, false);
    assert.equal(described.family, "client");
  });

  it("parses a JSON body and reports its keys", () => {
    const parsed = parseJsonBody('{"default_branch":"main"}');
    assert.equal(parsed.ok, true);
    assert.deepEqual(parsed.keys, ["default_branch"]);
    assert.equal(parsed.value.default_branch, "main");
  });

  it("reports invalid JSON without throwing", () => {
    const parsed = parseJsonBody("not json");
    assert.equal(parsed.ok, false);
    assert.equal(parsed.value, null);
    assert.ok(parsed.error.length > 0);
  });

  it("detects tenant scoped SQL", () => {
    assert.equal(isTenantScoped("SELECT * FROM orders WHERE company_id = ?"), true);
    assert.equal(isTenantScoped("SELECT * FROM orders"), false);
    assert.equal(isTenantScoped("hello world"), false);
  });

  it("builds a tenant filter clause", () => {
    assert.equal(buildTenantFilter(), "company_id = ?");
    assert.equal(buildTenantFilter("tenant_id", ":tenant"), "tenant_id = :tenant");
  });

  it("redacts common secret shapes", () => {
    const redacted = redactSecrets("key sk-abcdefghijklmnopqrstuvwxyz and ghp_0123456789abcdefghij");
    assert.equal(redacted.includes("sk-abcdefghijklmnopqrstuvwxyz"), false);
    assert.equal(redacted.includes("ghp_0123456789abcdefghij"), false);
    assert.ok(redacted.includes("[REDACTED:openai]"));
    assert.ok(redacted.includes("[REDACTED:github]"));
  });

  it("keeps the readable part of a redacted line", () => {
    const redacted = redactSecrets('const password = "super-secret-value";');
    assert.equal(redacted.includes("super-secret-value"), false);
    assert.ok(redacted.includes("password"));
  });

  it("flags .env files but allows the example file", () => {
    const flagged = findSecretFiles([".env", "src/.env", ".dev.vars.example", ".env.example"]);
    assert.deepEqual(flagged, [".env", "src/.env"]);
  });

  it("detects a Claude project folder", () => {
    assert.equal(hasClaudeProject([".claude", "src"]), true);
    assert.equal(hasClaudeProject(["src", "docs"]), false);
  });

  it("summarizes check results", () => {
    const summary = summarizeChecks([
      { id: "git", passed: true },
      { id: "terminal", passed: false },
    ]);
    assert.equal(summary.passed, 1);
    assert.equal(summary.total, 2);
    assert.equal(summary.allPassed, false);
    assert.deepEqual(summary.failed, ["terminal"]);
  });

  it("reports an empty run as not ready", () => {
    assert.equal(summarizeChecks([]).allPassed, false);
  });
});
