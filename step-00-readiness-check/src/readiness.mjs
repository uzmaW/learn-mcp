const SECRET_PATTERNS = [
  { name: "openai", pattern: /\bsk-[A-Za-z0-9]{16,}\b/g },
  { name: "anthropic", pattern: /\bsk-ant-[A-Za-z0-9-]{16,}\b/g },
  { name: "github", pattern: /\bgh[pousr]_[A-Za-z0-9]{16,}\b/g },
  { name: "google", pattern: /\bAIza[0-9A-Za-z_-]{20,}\b/g },
  { name: "bearer", pattern: /\bBearer\s+[A-Za-z0-9._-]{20,}\b/g },
  { name: "password", pattern: /\b(password|passwd|secret|api_key|apikey)(\s*[:=]\s*)["']?[^\s"']{8,}/gi },
];

export function parseVersion(output) {
  const match = String(output ?? "").match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

export function meetsMinimum(actual, minimum) {
  const left = parseVersion(actual);
  const right = parseVersion(minimum);
  if (!left || !right) return false;
  if (left.major !== right.major) return left.major > right.major;
  if (left.minor !== right.minor) return left.minor > right.minor;
  return left.patch >= right.patch;
}

export function analyzeToolFunction(source) {
  const text = String(source ?? "");
  const validatesInput = /safeParse|parse\(|schema\.|\.int\(\)|\.min\(/.test(text);
  const awaitsFetch = /await\s+[^;]*fetch\(/.test(text);
  const handlesFailure = /if\s*\(\s*!res\.ok\s*\)|status\s*[>=!]+\s*[45]\d\d|try\s*\{/.test(text);
  const hasReturnType = /Promise<[^>]+>|\):\s*[A-Za-z]/.test(text);
  return {
    validatesInput,
    awaitsFetch,
    handlesFailure,
    hasReturnType,
    ready: validatesInput && awaitsFetch && handlesFailure && hasReturnType,
  };
}

export function describeHttpResponse(response) {
  const status = Number(response?.status ?? 0);
  const contentType = response?.headers?.get?.("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  return {
    status,
    ok: status >= 200 && status < 300,
    contentType,
    isJson,
    family: status >= 500 ? "server" : status >= 400 ? "client" : status >= 200 ? "success" : "informational",
  };
}

export function parseJsonBody(body) {
  try {
    const parsed = JSON.parse(String(body ?? ""));
    return { ok: true, value: parsed, keys: Object.keys(parsed ?? {}) };
  } catch (error) {
    return { ok: false, value: null, keys: [], error: error instanceof Error ? error.message : "invalid JSON" };
  }
}

export function isTenantScoped(sql) {
  const text = String(sql ?? "").toLowerCase();
  if (!text.includes("select") && !text.includes("update") && !text.includes("delete")) return false;
  return /company_id\s*=\s*\?/.test(text) || /tenant_id\s*=\s*\?/.test(text);
}

export function buildTenantFilter(column = "company_id", placeholder = "?") {
  return `${column} = ${placeholder}`;
}

export function redactSecrets(text) {
  let output = String(text ?? "");
  for (const { name, pattern } of SECRET_PATTERNS) {
    output = output.replace(pattern, (match, ...groups) => {
      const key = groups.length > 0 ? groups[0] : undefined;
      if (key) return `${key}[REDACTED:${name}]`;
      return `[REDACTED:${name}]`;
    });
  }
  return output;
}

export function findSecretFiles(fileNames) {
  const flagged = [];
  for (const name of fileNames) {
    const base = String(name).split("/").pop() ?? "";
    if (base === ".env" || /^\.env\.(?!example$)/.test(base)) flagged.push(name);
  }
  return flagged;
}

export function hasClaudeProject(paths) {
  return (paths ?? []).some((path) => String(path).includes(".claude"));
}

export function summarizeChecks(results) {
  const passed = results.filter((result) => result.passed).length;
  return {
    passed,
    total: results.length,
    allPassed: results.length > 0 && passed === results.length,
    failed: results.filter((result) => !result.passed).map((result) => result.id),
  };
}

export const CHECKS = [
  { id: "git", title: "Git and GitHub" },
  { id: "terminal", title: "The terminal" },
  { id: "typescript", title: "Reading TypeScript" },
  { id: "http", title: "HTTP, JSON and APIs" },
  { id: "sql", title: "SQL basics" },
  { id: "secrets", title: "Keeping secrets safe" },
  { id: "claude", title: "Working with Claude in a Claude project" },
];
