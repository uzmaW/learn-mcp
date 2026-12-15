const { App } = globalThis.MCPApps || {};

const PROTOCOL_VERSION = "2026-07-28";
const STORAGE_KEY = "mcp-ui-dashboard.settings";

export function buildRequest(method, params = {}) {
  return {
    jsonrpc: "2.0",
    id: Math.floor(Math.random() * 1_000_000),
    method,
    params: {
      ...params,
      _meta: {
        "io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
        "io.modelcontextprotocol/clientInfo": { name: "mcp-ui-dashboard", version: "0.1.0" },
        "io.modelcontextprotocol/clientCapabilities": {},
      },
    },
  };
}

export async function readJsonRpc(response) {
  const contentType = response.headers.get("content-type") ?? "";
  const raw = await response.text();
  if (contentType.includes("text/event-stream")) {
    const frames = raw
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
    throw new Error(`No JSON-RPC frame in SSE response: ${raw.slice(0, 300)}`);
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`Non-JSON response (${response.status}): ${raw.slice(0, 300)}`);
  }
}

export const DEFAULT_ENDPOINT =
  globalThis.MCP_DASHBOARD_CONFIG?.endpoint || "/api/mcp";

export function apiBase(endpoint) {
  if (!endpoint || !/^https?:\/\//i.test(endpoint)) return "";
  return endpoint.replace(/\/api\/mcp\/?$/, "");
}

export class McpClient {
  constructor({
    url = DEFAULT_ENDPOINT,
    token = "",
    fetchImpl = (...args) => fetch(...args),
  } = {}) {
    this.url = url;
    this.token = token;
    this.fetchImpl = fetchImpl;
  }

  async request(method, params = {}) {
    const headers = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": PROTOCOL_VERSION,
      "mcp-method": method,
    };
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    const name =
      typeof params.name === "string"
        ? params.name
        : typeof params.uri === "string"
          ? params.uri
          : undefined;
    if (name) headers["mcp-name"] = name;
    const response = await this.fetchImpl(this.url, {
      method: "POST",
      headers,
      body: JSON.stringify(buildRequest(method, params)),
    });
    const body = await readJsonRpc(response);
    if (body.error) {
      throw new Error(body.error.message ?? JSON.stringify(body.error));
    }
    return body.result ?? {};
  }

  listTools() {
    return this.request("tools/list");
  }

  callTool(name, args = {}) {
    return this.request("tools/call", { name, arguments: args });
  }

  listResources() {
    return this.request("resources/list");
  }

  readResource(uri) {
    return this.request("resources/read", { uri });
  }
}

export function toolResultToText(result) {
  const content = Array.isArray(result?.content) ? result.content : [];
  const text = content
    .map((part) => (typeof part?.text === "string" ? part.text : ""))
    .filter(Boolean)
    .join("\n");
  const structured = result?.structuredContent ?? result?.structured_content ?? {};
  return {
    text: text || structured.text || structured.output || structured.error || "Tool returned no text.",
    structured,
    isError: Boolean(result?.isError ?? result?.is_error),
  };
}

export function widgetUri(result) {
  const meta = result?._meta ?? result?.meta ?? {};
  return meta["ui/resourceUri"] ?? meta["openai/outputTemplate"] ?? null;
}

export function widgetName(uri) {
  if (!uri) return null;
  const match = /^ui:\/\/[^/]+\/(.*?)(?:\.html)?$/.exec(uri);
  return match ? match[1] : null;
}

export function schemaFields(schema) {
  const properties = schema?.properties ?? {};
  const required = new Set(Array.isArray(schema?.required) ? schema.required : []);
  return Object.entries(properties).map(([name, definition]) => ({
    name,
    type: definition?.type ?? "string",
    description: definition?.description ?? "",
    required: required.has(name),
  }));
}

/**
 * Map a question to the tool of the server that can answer it. The dashboard
 * does not guess arguments: the tool decides what it needs.
 */
export function routeQuestion(message, tools) {
  const lower = message.toLowerCase();
  const has = (name) => tools.some((tool) => tool.name === name);
  if (lower.includes("event")) {
    return has("list_recent_events") ? { name: "list_recent_events", args: {} } : null;
  }
  if (lower.includes("order")) {
    return has("list_orders") ? { name: "list_orders", args: { limit: 10 } } : null;
  }
  if (lower.includes("report")) {
    return has("generate_sales_report") ? { name: "generate_sales_report", args: {} } : null;
  }
  if (lower.includes("plan") || lower.includes("usage") || lower.includes("billing")) {
    return has("get_plan_usage") ? { name: "get_plan_usage", args: {} } : null;
  }
  if (lower.includes("who") || lower.includes("identity")) {
    return has("whoami") ? { name: "whoami", args: {} } : null;
  }
  if (lower.includes("search") || lower.includes("document") || lower.includes("knowledge")) {
    return has("semantic_search")
      ? { name: "semantic_search", args: { query: message, minScore: 0.3 } }
      : null;
  }
  if (lower.includes("sales") || lower.includes("summary") || lower.includes("revenue")) {
    return has("get_sales_summary")
      ? { name: "get_sales_summary", args: { year: new Date().getUTCFullYear() } }
      : null;
  }
  return has("ask") ? { name: "ask", args: { message } } : null;
}

const state = {
  app: null,
  hostConnected: false,
  busy: false,
  client: null,
  tools: [],
  url: DEFAULT_ENDPOINT,
};

const $ = (id) => document.getElementById(id);

function setStatus(text) {
  const status = $("status");
  if (status) status.textContent = text;
}

function appendMessage(label, text, kind = "") {
  const container = $("messages");
  const article = document.createElement("article");
  article.className = `message ${kind}`.trim();
  const heading = document.createElement("div");
  heading.className = "label";
  heading.textContent = label;
  const body = document.createElement("pre");
  body.textContent = text;
  article.append(heading, body);
  container.append(article);
  article.scrollIntoView({ block: "nearest", behavior: "smooth" });
  return body;
}

function setBusy(value) {
  state.busy = value;
  const send = $("send");
  const message = $("message");
  if (send) {
    send.disabled = value;
    send.textContent = value ? "Working…" : "Send";
  }
  if (message) message.disabled = value;
  document.querySelectorAll(".actions button, .tool-card button").forEach((button) => {
    button.disabled = value;
  });
}

function readSettings() {
  const urlField = $("server-url");
  const tokenField = $("server-token");
  const settings = {
    url: urlField?.value?.trim() || DEFAULT_ENDPOINT,
    token: tokenField?.value?.trim() || "",
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Private mode, storage is optional.
  }
  return settings;
}

function loadSettings() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
  } catch {
    stored = null;
  }
  const urlField = $("server-url");
  const tokenField = $("server-token");
  if (urlField) urlField.value = stored?.url || DEFAULT_ENDPOINT;
  if (tokenField) tokenField.value = stored?.token || "";
}

async function renderWidget(result) {
  const uri = widgetUri(result);
  if (!uri) return;
  const frame = $("widget-frame");
  const caption = $("widget-caption");
  if (!frame) return;
  const name = widgetName(uri);
  const base = apiBase(state.url || DEFAULT_ENDPOINT);
  const source = uri.startsWith("http")
    ? uri
    : name
      ? `${base}/api/widgets/${name}.html`
      : null;
  if (!source) return;
  frame.hidden = false;
  if (caption) caption.textContent = uri;
  try {
    const response = await fetch(source);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const html = await response.text();
    frame.srcdoc = html;
    frame.addEventListener(
      "load",
      () => {
        frame.contentWindow?.postMessage(
          { type: "mcp:tool-result", payload: result.structuredContent ?? {} },
          "*",
        );
      },
      { once: true },
    );
  } catch (error) {
    appendMessage("Widget", `Could not load ${uri}: ${error?.message ?? error}`, "error");
  }
}

function renderTools(tools) {
  const list = $("tool-list");
  if (!list) return;
  list.replaceChildren();
  for (const tool of tools) {
    const card = document.createElement("div");
    card.className = "tool-card";
    const title = document.createElement("strong");
    title.textContent = tool.name;
    const description = document.createElement("p");
    description.textContent = tool.description ?? "";
    const run = document.createElement("button");
    run.type = "button";
    run.textContent = "Run";
    run.addEventListener("click", () => void runTool(tool));
    card.append(title, description, run);
    list.append(card);
  }
}

function defaultArguments(tool) {
  const args = {};
  for (const field of schemaFields(tool.inputSchema)) {
    if (!field.required) continue;
    args[field.name] = field.type === "number" || field.type === "integer" ? 0 : "";
  }
  return args;
}

async function runTool(tool) {
  setBusy(true);
  try {
    const args = defaultArguments(tool);
    const result = await state.client.callTool(tool.name, args);
    const parsed = toolResultToText(result);
    appendMessage(tool.name, parsed.text, parsed.isError ? "error" : "");
    await renderWidget(result);
  } catch (error) {
    appendMessage("Error", error?.message ?? String(error), "error");
  } finally {
    setBusy(false);
  }
}

async function connect() {
  const settings = readSettings();
  state.url = settings.url;
  state.client = new McpClient({ url: settings.url, token: settings.token });
  setStatus("Connecting…");
  try {
    const result = await state.client.listTools();
    state.tools = result.tools ?? [];
    renderTools(state.tools);
    setStatus(`Connected · ${state.tools.length} tools`);
    const connection = $("connection");
    if (connection) {
      connection.textContent = JSON.stringify(
        { url: settings.url, tools: state.tools.map((tool) => tool.name) },
        null,
        2,
      );
    }
  } catch (error) {
    setStatus("Not connected");
    appendMessage("Connection", `Could not connect: ${error?.message ?? error}`, "error");
  }
}

async function submit(message) {
  const clean = message.trim();
  if (!clean || state.busy) return;
  setBusy(true);
  appendMessage("You", clean, "user");
  const input = $("message");
  if (input) input.value = "";
  try {
    if (state.hostConnected && state.app) {
      const result = await state.app.callServerTool({ name: "ask", arguments: { message: clean } });
      const parsed = toolResultToText(result);
      appendMessage("Assistant", parsed.text, parsed.isError ? "error" : "");
      await renderWidget(result);
      return;
    }
    if (!state.client) throw new Error("No MCP server is configured.");
    const route = routeQuestion(clean, state.tools);
    if (!route) {
      appendMessage(
        "Assistant",
        "No tool of this server answers that. Pick one from the tool list.",
      );
      return;
    }
    const result = await state.client.callTool(route.name, route.args);
    const parsed = toolResultToText(result);
    appendMessage(route.name, parsed.text, parsed.isError ? "error" : "");
    await renderWidget(result);
  } catch (error) {
    appendMessage("Error", error?.message ?? String(error), "error");
  } finally {
    setBusy(false);
    input?.focus();
  }
}

async function connectHost() {
  if (window.parent === window) return;
  if (!App) return;
  try {
    const app = new App({ name: "mcp-ui-dashboard", version: "0.1.0" }, {}, { autoResize: true });
    state.app = app;
    app.onhostcontextchanged = (params) => {
      if (params?.theme === "dark" || params?.theme === "light") {
        document.documentElement.dataset.theme = params.theme;
      }
    };
    app.onteardown = async () => {
      state.hostConnected = false;
      setStatus("Closed by host");
      return {};
    };
    await app.connect();
    state.hostConnected = true;
  } catch {
    state.app = null;
    state.hostConnected = false;
  }
}

export function initDashboard() {
  loadSettings();
  const form = $("chat-form");
  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    void submit($("message").value);
  });
  $("connect")?.addEventListener("click", () => void connect());
  $("server-url")?.addEventListener("change", () => void connect());
  document.querySelectorAll(".actions button").forEach((button) => {
    button.addEventListener("click", () => {
      const prompt = button.dataset.prompt || button.dataset.tool || "";
      const input = $("message");
      if (input) input.value = prompt;
      void submit(prompt);
    });
  });
  void connectHost();
  void connect();
}

if (typeof document !== "undefined" && document.getElementById("mcp-dashboard")) {
  initDashboard();
}
