import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

export function rpcHeaders({ method, name, token, origin } = {}) {
  return {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": "2026-07-28",
    ...(method ? { "mcp-method": method } : {}),
    ...(name ? { "mcp-name": name } : {}),
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...(origin ? { origin } : {}),
  };
}

export function rpcBody(id, method, params = {}) {
  return JSON.stringify({
    jsonrpc: "2.0",
    id,
    method,
    params: {
      ...params,
      _meta: {
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientInfo": { name: "platform-e2e", version: "0.0.0" },
        "io.modelcontextprotocol/clientCapabilities": {},
      },
    },
  });
}

export async function readJsonRpc(response) {
  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text();
  if (contentType.includes("text/event-stream")) {
    const frames = text
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice("data:".length).trim())
      .filter(Boolean);
    for (const frame of frames.reverse()) {
      try {
        const parsed = JSON.parse(frame);
        if ("result" in parsed || "error" in parsed) return parsed;
      } catch {
        // Not a JSON-RPC frame, keep looking.
      }
    }
    throw new Error(`No JSON-RPC frame in the SSE response: ${text.slice(0, 300)}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Non-JSON response (${response.status}): ${text.slice(0, 300)}`);
  }
}

export async function rpc(url, method, params = {}, options = {}) {
  const { token, origin, headers = {} } = options;
  const name =
    typeof params.uri === "string"
      ? params.uri
      : typeof params.name === "string"
        ? params.name
        : undefined;
  const response = await fetch(url, {
    method: "POST",
    headers: rpcHeaders({ method, name, token, origin, ...headers }),
    body: rpcBody(1, method, params),
  });
  return { status: response.status, body: await readJsonRpc(response) };
}

export function ensureInstalled(cwd) {
  if (existsSync(join(cwd, "node_modules"))) return;
  const result = spawnSync("npm", ["install", "--no-audit", "--no-fund"], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, CI: "1" },
  });
  if (result.status !== 0) {
    throw new Error(
      `Could not install dependencies in ${cwd}:\n${result.stdout ?? ""}${result.stderr ?? ""}`,
    );
  }
}

export function applyMigrations(cwd) {
  const result = spawnSync(
    "npx",
    ["wrangler", "d1", "migrations", "apply", "DB", "--local"],
    { cwd, encoding: "utf8", env: { ...process.env, CI: "1" } },
  );
  if (result.status !== 0) {
    throw new Error(
      `Could not apply D1 migrations in ${cwd}:\n${result.stdout ?? ""}${result.stderr ?? ""}`,
    );
  }
  return result.stdout ?? "";
}

export async function waitForServer(url, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fetch(url, { method: "GET", signal: AbortSignal.timeout(5_000) });
      return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error(`The server at ${url} did not start within ${timeoutMs}ms`);
}

export async function startDevServer({ port, cwd, extraArgs = [], env = {}, healthPath = "/health" }) {
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(
    "npx",
    ["wrangler", "dev", "--port", String(port), "--ip", "127.0.0.1", ...extraArgs],
    {
      cwd,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ...env },
    },
  );

  let output = "";
  child.stdout.on("data", (chunk) => {
    output += String(chunk);
  });
  child.stderr.on("data", (chunk) => {
    output += String(chunk);
  });

  const stop = async () => {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      // The process is already gone.
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      // The process is already gone.
    }
  };

  try {
    await waitForServer(`${baseUrl}${healthPath}`);
  } catch (error) {
    await stop();
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}\n${output.slice(-2000)}`,
    );
  }

  return { baseUrl, stop, output: () => output };
}

export function createReporter() {
  const results = [];
  return {
    async checkAsync(name, fn) {
      try {
        await fn();
        results.push({ name, ok: true });
        console.log(`PASS ${name}`);
      } catch (error) {
        results.push({ name, ok: false, error });
        console.log(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
    finish() {
      const failed = results.filter((result) => !result.ok);
      console.log("");
      console.log(`${results.length - failed.length}/${results.length} platform checks passed.`);
      return failed.length === 0;
    },
  };
}

export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export function assertEqual(actual, expected, message) {
  const left = JSON.stringify(actual);
  const right = JSON.stringify(expected);
  if (left !== right) {
    throw new Error(`${message ?? "values differ"}: expected ${right}, got ${left}`);
  }
}
