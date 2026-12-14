#!/usr/bin/env python3
"""Write a step-specific e2e suite for every generated step folder."""

from pathlib import Path

STEPS = Path("/tmp/mcp-learn-done-build/steps")

COMMON = '''import {
  assert,
  assertEqual,
  callTool,
  createReporter,
  listTools,
  rpc,
  toolText,
} from "./harness.mjs";

const COMPANY = `e2e-${Date.now()}`;
const DEV_HEADERS = {
  authorization: "Bearer test-token",
  "x-dev-company": COMPANY,
  "x-dev-user": "alice",
  "x-dev-role": "owner",
};

export async function run(baseUrl) {
  const reporter = createReporter();

  await reporter.checkAsync("the service root describes the server", async () => {
    const response = await fetch(`${baseUrl}/`);
    assertEqual(response.status, 200, "status");
    const body = await response.json();
    assert(body.mcp === "/mcp", "the root should point at /mcp");
  });

  await reporter.checkAsync("an unauthenticated MCP call is refused", async () => {
    const response = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    assertEqual(response.status, 401, "status");
  });

  await reporter.checkAsync("the protected resource metadata is published", async () => {
    const response = await fetch(`${baseUrl}/.well-known/oauth-protected-resource`);
    assertEqual(response.status, 200, "status");
    const body = await response.json();
    assert(Array.isArray(body.scopes_supported), "scopes_supported should be a list");
  });

  await reporter.checkAsync("sign-up creates a company and a token", async () => {
    const response = await fetch(`${baseUrl}/api/auth/sign-up`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: `e2e-${Date.now()}@example.test`,
        password: "correct horse battery",
        name: "E2E Owner",
      }),
    });
    assertEqual(response.status, 201, "status");
    const body = await response.json();
    assert(body.token?.length > 20, "a session token should be returned");
    assert(body.company?.id, "a company should be created");
  });

  await reporter.checkAsync("tools/list exposes the Stockroom tools", async () => {
    const tools = await listTools(baseUrl, { headers: DEV_HEADERS });
    for (const expected of [
%s
    ]) {
      assert(tools.includes(expected), `tools/list should include ${expected}`);
    }
  });

  await reporter.checkAsync("whoami returns the signed-in company", async () => {
    const result = await callTool(baseUrl, "whoami", {}, { headers: DEV_HEADERS });
    assertEqual(result.structuredContent?.companyId, COMPANY, "company");
  });

'''

NOTES_CHECK = '''  await reporter.checkAsync("a note can be created, listed and deleted", async () => {
    const created = await callTool(
      baseUrl,
      "create_note",
      { customer: "E2E Customer", title: "Call", body: "Ring twice", tag: "sales" },
      { headers: DEV_HEADERS },
    );
    assert(created.isError === undefined, "create_note should not error");
    const noteId = created.structuredContent?.note?.id ?? "";
    assert(noteId.length > 0, "the note should have an id");
    const listed = await callTool(baseUrl, "list_notes", {}, { headers: DEV_HEADERS });
    const notes = listed.structuredContent?.notes ?? [];
    assert(notes.some((note) => note.id === noteId), "the note should be listed");
    const removed = await callTool(baseUrl, "delete_note", { id: noteId }, { headers: DEV_HEADERS });
    assert(removed.isError === undefined, "delete_note should not error");
  });
'''

SALES_READ_CHECK = '''  await reporter.checkAsync("the sales summary is empty for a fresh company", async () => {
    const result = await callTool(
      baseUrl,
      "get_sales_summary",
      { year: new Date().getUTCFullYear() },
      { headers: DEV_HEADERS },
    );
    assert(result.isError === undefined, "get_sales_summary should not error");
    assertEqual(result.structuredContent?.summary?.orderCount, 0, "order count");
  });

  await reporter.checkAsync("customers and products can be listed", async () => {
    const customers = await callTool(baseUrl, "list_customers", {}, { headers: DEV_HEADERS });
    assert(customers.isError === undefined, "list_customers should not error");
    const products = await callTool(baseUrl, "list_products", {}, { headers: DEV_HEADERS });
    assert(products.isError === undefined, "list_products should not error");
  });
'''

ORDER_CHECK = '''  let orderId = "";

  await reporter.checkAsync("create_order stores an order", async () => {
    const result = await callTool(
      baseUrl,
      "create_order",
      {
        customer: "E2E Customer",
        lines: [{ product: "Crate", quantity: 3, unitCents: 250 }],
      },
      { headers: DEV_HEADERS },
    );
    assert(result.isError === undefined, "create_order should not error");
    orderId = result.structuredContent?.order?.id ?? "";
    assertEqual(result.structuredContent?.order?.totalCents, 750, "total");
  });

  await reporter.checkAsync("list_orders shows the new order", async () => {
    const result = await callTool(baseUrl, "list_orders", { limit: 20 }, { headers: DEV_HEADERS });
    const orders = result.structuredContent?.orders ?? [];
    assert(
      orders.some((order) => order.id === orderId),
      "the created order should be listed",
    );
  });
'''

TENANCY_CHECK = '''  await reporter.checkAsync("a second company sees no orders", async () => {
    const result = await callTool(
      baseUrl,
      "list_orders",
      { limit: 20 },
      { headers: { ...DEV_HEADERS, "x-dev-company": "other-company" } },
    );
    const orders = result.structuredContent?.orders ?? [];
    assertEqual(orders.length, 0, "orders");
  });

  await reporter.checkAsync("a member cannot list company members", async () => {
    const result = await callTool(
      baseUrl,
      "list_company_members",
      {},
      { headers: { ...DEV_HEADERS, "x-dev-role": "member" } },
    );
    assert(result.isError === true, "a member should be refused");
    assert(toolText(result).includes("role"), "the error should mention roles");
  });
'''

KNOWLEDGE_CHECK = '''  await reporter.checkAsync("knowledge can be ingested and searched", async () => {
    const ingest = await callTool(
      baseUrl,
      "ingest_documents",
      { text: "Refunds are accepted within 30 days of delivery.", title: "Refunds" },
      { headers: DEV_HEADERS },
    );
    assert(ingest.isError === undefined, "ingest_documents should not error");
    const search = await callTool(
      baseUrl,
      "semantic_search",
      { query: "refunds delivery", minScore: 0.5 },
      { headers: DEV_HEADERS },
    );
    const results = search.structuredContent?.results ?? [];
    assert(results.length > 0, "semantic_search should find the passage");
  });
'''

WIDGET_CHECK = '''  await reporter.checkAsync("the hosted dashboard page is served", async () => {
    const response = await fetch(`${baseUrl}/ui/dashboard`);
    assertEqual(response.status, 200, "status");
    const html = await response.text();
    assert(html.includes("<html"), "the dashboard should be an HTML page");
  });

  await reporter.checkAsync("widget resources are published", async () => {
    const { body } = await rpc(baseUrl, "resources/list", {}, { headers: DEV_HEADERS });
    if (body.error) throw new Error(`resources/list failed: ${JSON.stringify(body.error)}`);
    const resources = body.result?.resources ?? [];
    assert(
      resources.some((resource) => String(resource.uri).startsWith("ui://stockroom/")),
      "the MCP App widgets should be listed",
    );
  });
'''

SKILL_CHECK = '''  await reporter.checkAsync("skills are listed with their URIs", async () => {
    const result = await callTool(baseUrl, "list_skills", {}, { headers: DEV_HEADERS });
    assert(result.isError === undefined, "list_skills should not error");
    const skills = result.structuredContent?.skills ?? [];
    assert(skills.length > 0, "at least one skill should be listed");
    assert(
      skills.some((skill) => String(skill.uri).startsWith("skill://")),
      "skills should expose skill:// URIs",
    );
  });
'''

DRAFT_CHECK = '''  await reporter.checkAsync("drafts survive in the Durable Object", async () => {
    const saved = await callTool(
      baseUrl,
      "create_draft_order",
      {
        customer: "E2E Customer",
        lines: [{ product: "Crate", quantity: 1, unitCents: 250 }],
      },
      { headers: DEV_HEADERS },
    );
    assert(saved.isError === undefined, "create_draft_order should not error");
    const draft = await callTool(baseUrl, "get_draft_order", {}, { headers: DEV_HEADERS });
    assertEqual(draft.structuredContent?.draft?.customer, "E2E Customer", "draft customer");
    const cleared = await callTool(baseUrl, "clear_draft_order", {}, { headers: DEV_HEADERS });
    assert(cleared.isError === undefined, "clear_draft_order should not error");
  });
'''

IMPORT_CHECK = '''  await reporter.checkAsync("a CSV import is queued and processed", async () => {
    const started = await callTool(
      baseUrl,
      "import_orders",
      { csv: "customer,total_cents,currency,note,created_at\\nE2E Imported,500,USD,imported,2026-01-01T00:00:00.000Z" },
      { headers: DEV_HEADERS },
    );
    assert(started.isError === undefined, "import_orders should not error");
    const importId = started.structuredContent?.importId ?? "";
    assert(importId.length > 0, "the import should have an id");
    let status = "";
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const polled = await callTool(
        baseUrl,
        "get_import_status",
        { importId },
        { headers: DEV_HEADERS },
      );
      status = polled.structuredContent?.import?.status ?? "";
      if (status === "completed" || status === "failed") break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    assertEqual(status, "completed", "import status");
  });
'''

REPORT_CHECK = '''  await reporter.checkAsync("a report can be started and polled", async () => {
    const started = await callTool(
      baseUrl,
      "start_sales_report",
      { year: new Date().getUTCFullYear() },
      { headers: DEV_HEADERS },
    );
    const runId = started.structuredContent?.report?.runId ?? "";
    assert(runId.length > 0, "the report should return a run id");
    const status = await callTool(baseUrl, "get_report_status", { runId }, { headers: DEV_HEADERS });
    const reportStatus = status.structuredContent?.report?.status;
    assert(
      ["working", "input_required", "completed"].includes(reportStatus),
      `unexpected report status ${reportStatus}`,
    );
  });
'''

TASK_CHECK = '''  await reporter.checkAsync("tasks/get returns the report task", async () => {
    const started = await callTool(
      baseUrl,
      "start_sales_report",
      { year: new Date().getUTCFullYear() },
      { headers: DEV_HEADERS },
    );
    const runId = started.structuredContent?.report?.runId ?? "";
    assert(runId.length > 0, "the report should return a run id");
    const { body } = await rpc(
      baseUrl,
      "tasks/get",
      { taskId: runId },
      { headers: DEV_HEADERS, toolName: runId },
    );
    if (body.error) throw new Error(`tasks/get failed: ${JSON.stringify(body.error)}`);
    const task = body.result?.task ?? body.result ?? {};
    assert(task.taskId === runId || task.id === runId, "the task should carry the run id");
  });
'''

EVENT_CHECK = '''  await reporter.checkAsync("events are listed for the company", async () => {
    const result = await callTool(baseUrl, "list_recent_events", {}, { headers: DEV_HEADERS });
    const events = result.structuredContent?.events ?? [];
    assert(
      events.some((event) => event.type === "order.created"),
      "creating an order should emit an event",
    );
  });

  await reporter.checkAsync("a subscription can be saved and listed", async () => {
    const saved = await callTool(
      baseUrl,
      "subscribe_events",
      { type: "order.created", url: "https://example.test/hook", mode: "poll" },
      { headers: DEV_HEADERS },
    );
    assert(saved.isError === undefined, "subscribe_events should not error");
    const listed = await callTool(baseUrl, "list_subscriptions", {}, { headers: DEV_HEADERS });
    const subscriptions = listed.structuredContent?.subscriptions ?? [];
    assert(subscriptions.length > 0, "the subscription should be listed");
  });
'''

SECURITY_CHECK = '''  await reporter.checkAsync("responses carry security headers", async () => {
    const response = await fetch(`${baseUrl}/`);
    assert(response.headers.get("content-security-policy"), "a CSP header should be set");
    assertEqual(response.headers.get("x-content-type-options"), "nosniff", "nosniff");
  });

  await reporter.checkAsync("owners can read the audit log", async () => {
    const result = await callTool(baseUrl, "list_audit_log", { limit: 5 }, { headers: DEV_HEADERS });
    assert(result.isError === undefined, "list_audit_log should not error");
    const entries = result.structuredContent?.entries ?? [];
    assert(Array.isArray(entries), "entries should be a list");
  });

  await reporter.checkAsync("members cannot read the audit log", async () => {
    const result = await callTool(
      baseUrl,
      "list_audit_log",
      {},
      { headers: { ...DEV_HEADERS, "x-dev-role": "member" } },
    );
    assert(result.isError === true, "a member should be refused");
  });
'''

OBSERVABILITY_CHECK = '''  await reporter.checkAsync("server metrics are published", async () => {
    const response = await fetch(`${baseUrl}/metrics`, {
      headers: { authorization: "Bearer test-token" },
    });
    assertEqual(response.status, 200, "status");
    const body = await response.json();
    assert(typeof body.toolCalls === "number", "toolCalls should be a number");
  });

  await reporter.checkAsync("the server_metrics tool reports counters", async () => {
    const result = await callTool(baseUrl, "server_metrics", {}, { headers: DEV_HEADERS });
    assert(result.isError === undefined, "server_metrics should not error");
    const metrics = result.structuredContent?.metrics ?? {};
    assert(typeof metrics.toolCalls === "number", "toolCalls should be a number");
  });
'''

DEPLOY_CHECK = '''  await reporter.checkAsync("the worker ships a deployable configuration", async () => {
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");
    const config = JSON.parse(raw.replace(/,\s*([}\]])/g, "$1"));
    assert(config.name, "the wrangler config should name the worker");
    assert(config.main === "src/index.ts", "the worker entry should be src/index.ts");
  });

  await reporter.checkAsync("the service root reports the server name", async () => {
    const response = await fetch(`${baseUrl}/`);
    const body = await response.json();
    assertEqual(body.service, "stockroom-sales", "service");
  });
'''

DASHBOARD_CHECK = '''  await reporter.checkAsync("the dashboard returns sales, orders and plan", async () => {
    const result = await callTool(baseUrl, "get_dashboard", {}, { headers: DEV_HEADERS });
    assert(result.structuredContent?.summary, "the dashboard should carry a summary");
    assert(result.structuredContent?.plan, "the dashboard should carry the plan");
  });

  await reporter.checkAsync("the dashboard endpoint serves the same data", async () => {
    const response = await fetch(`${baseUrl}/dashboard`, {
      headers: { authorization: "Bearer test-token", "x-dev-company": COMPANY },
    });
    assertEqual(response.status, 200, "status");
    const body = await response.json();
    assert(body.summary, "the dashboard should carry a summary");
  });
'''

BILLING_CHECK = '''  await reporter.checkAsync("plan usage is reported", async () => {
    const result = await callTool(baseUrl, "get_plan_usage", {}, { headers: DEV_HEADERS });
    assert(result.structuredContent?.limit > 0, "the plan should have a limit");
  });
'''

REST_CHECK = '''  await reporter.checkAsync("the REST API refuses requests without the internal token", async () => {
    const response = await fetch(`${baseUrl}/api/orders`);
    assertEqual(response.status, 401, "status");
  });

  await reporter.checkAsync("the REST API lists and creates orders", async () => {
    const headers = {
      authorization: "Bearer internal-test-token",
      "x-internal-company": COMPANY,
      "content-type": "application/json",
    };
    const created = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers,
      body: JSON.stringify({ customer: "REST Customer", totalCents: 1200, currency: "USD" }),
    });
    assertEqual(created.status, 201, "create status");
    const listed = await fetch(`${baseUrl}/api/orders?limit=5`, { headers });
    assertEqual(listed.status, 200, "list status");
    const body = await listed.json();
    assert(Array.isArray(body.orders), "orders should be a list");
    assert(body.orders.length > 0, "the created order should be listed");
  });
'''

FOOTER = '''
  return reporter.finish();
}
'''

TOOLS = {
    "04": ["whoami", "list_companies", "list_company_members", "list_notes", "get_note", "create_note", "delete_note"],
    "05": ["whoami", "list_companies", "list_company_members", "list_notes", "create_note", "delete_note", "get_sales_summary", "list_orders", "list_customers", "list_products"],
    "06": ["whoami", "list_companies", "list_company_members", "list_notes", "create_note", "delete_note", "get_sales_summary", "list_orders", "list_customers", "list_products", "create_order", "get_order"],
    "07": ["whoami", "list_companies", "list_company_members", "list_notes", "create_note", "delete_note", "get_sales_summary", "list_orders", "list_customers", "list_products", "create_order", "get_order"],
    "08": ["whoami", "list_notes", "create_note", "delete_note", "get_sales_summary", "list_orders", "list_customers", "list_products", "create_order", "get_order", "ingest_documents", "semantic_search", "list_knowledge_documents"],
    "09": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search"],
    "10": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "update_company_playbook"],
    "11": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "get_draft_order", "clear_draft_order", "finalize_draft_order"],
    "12": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "get_draft_order", "import_orders", "get_import_status"],
    "13": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "approve_sales_report", "list_reports", "generate_sales_report"],
    "14": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "approve_sales_report", "list_reports", "generate_sales_report"],
    "15": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "list_reports", "subscribe_events", "unsubscribe_events", "list_subscriptions", "list_recent_events"],
    "16": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "list_reports", "subscribe_events", "list_recent_events", "list_audit_log"],
    "17": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "list_reports", "subscribe_events", "list_recent_events", "list_audit_log", "server_metrics"],
    "18": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "list_reports", "subscribe_events", "list_recent_events", "list_audit_log", "server_metrics"],
    "19": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "list_reports", "subscribe_events", "list_recent_events", "list_audit_log", "server_metrics", "get_dashboard"],
    "20": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "list_reports", "subscribe_events", "list_recent_events", "list_audit_log", "server_metrics", "get_dashboard", "get_plan_usage", "upgrade_plan"],
    "21": ["whoami", "list_notes", "create_note", "get_sales_summary", "list_orders", "create_order", "get_order", "ingest_documents", "semantic_search", "list_skills", "create_draft_order", "import_orders", "get_import_status", "start_sales_report", "get_report_status", "list_reports", "subscribe_events", "list_recent_events", "list_audit_log", "server_metrics", "get_dashboard", "get_plan_usage", "upgrade_plan"],
}

CHECKS = {
    "04": [NOTES_CHECK],
    "05": [NOTES_CHECK, SALES_READ_CHECK],
    "06": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK],
    "07": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK, TENANCY_CHECK],
    "08": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK, TENANCY_CHECK, KNOWLEDGE_CHECK],
    "09": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK, KNOWLEDGE_CHECK, WIDGET_CHECK],
    "10": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK, KNOWLEDGE_CHECK, WIDGET_CHECK, SKILL_CHECK],
    "11": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK, KNOWLEDGE_CHECK, WIDGET_CHECK, SKILL_CHECK, DRAFT_CHECK],
    "12": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK, KNOWLEDGE_CHECK, WIDGET_CHECK, SKILL_CHECK, DRAFT_CHECK, IMPORT_CHECK],
    "13": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK, KNOWLEDGE_CHECK, WIDGET_CHECK, SKILL_CHECK, DRAFT_CHECK, IMPORT_CHECK, REPORT_CHECK],
    "14": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK, KNOWLEDGE_CHECK, WIDGET_CHECK, SKILL_CHECK, DRAFT_CHECK, IMPORT_CHECK, REPORT_CHECK, TASK_CHECK],
    "15": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK, KNOWLEDGE_CHECK, WIDGET_CHECK, SKILL_CHECK, DRAFT_CHECK, IMPORT_CHECK, REPORT_CHECK, TASK_CHECK, EVENT_CHECK],
    "16": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK, KNOWLEDGE_CHECK, WIDGET_CHECK, SKILL_CHECK, DRAFT_CHECK, IMPORT_CHECK, REPORT_CHECK, EVENT_CHECK, SECURITY_CHECK],
    "17": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK, KNOWLEDGE_CHECK, WIDGET_CHECK, SKILL_CHECK, DRAFT_CHECK, IMPORT_CHECK, REPORT_CHECK, EVENT_CHECK, SECURITY_CHECK, OBSERVABILITY_CHECK],
    "18": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK, KNOWLEDGE_CHECK, WIDGET_CHECK, SKILL_CHECK, DRAFT_CHECK, IMPORT_CHECK, REPORT_CHECK, EVENT_CHECK, SECURITY_CHECK, OBSERVABILITY_CHECK, DEPLOY_CHECK],
    "19": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK, KNOWLEDGE_CHECK, WIDGET_CHECK, SKILL_CHECK, DRAFT_CHECK, IMPORT_CHECK, REPORT_CHECK, EVENT_CHECK, SECURITY_CHECK, OBSERVABILITY_CHECK, DASHBOARD_CHECK],
    "20": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK, KNOWLEDGE_CHECK, WIDGET_CHECK, SKILL_CHECK, DRAFT_CHECK, IMPORT_CHECK, REPORT_CHECK, EVENT_CHECK, SECURITY_CHECK, OBSERVABILITY_CHECK, DASHBOARD_CHECK, BILLING_CHECK],
    "21": [NOTES_CHECK, SALES_READ_CHECK, ORDER_CHECK, KNOWLEDGE_CHECK, WIDGET_CHECK, SKILL_CHECK, DRAFT_CHECK, IMPORT_CHECK, REPORT_CHECK, EVENT_CHECK, SECURITY_CHECK, OBSERVABILITY_CHECK, DASHBOARD_CHECK, BILLING_CHECK, REST_CHECK],
}

RUN = '''import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { applyMigrations, startDevServer } from "./harness.mjs";
import { run } from "./e2e.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const cwd = resolve(here, "..");
const port = Number(process.env.E2E_PORT ?? %PORT%);

await applyMigrations(cwd);

const server = await startDevServer({
  port,
  cwd,
  extraArgs: [
    "--var",
    "DEV_TOKEN:test-token",
    "--var",
    "AUTH_AUDIENCE:http://127.0.0.1:" + port + "/mcp",
    "--var",
    "INTERNAL_TOKEN:internal-test-token",
    "--var",
    "CHECKOUT_BASE_URL:https://checkout.stripe.test",
  ],
});

try {
  const ok = await run(server.baseUrl);
  process.exitCode = ok ? 0 : 1;
} catch (error) {
  console.error(error instanceof Error ? error.stack : String(error));
  console.error(server.output().slice(-4000));
  process.exitCode = 1;
} finally {
  await server.stop();
}
'''


def main():
    for folder in sorted(STEPS.iterdir()):
        step = folder.name.split("-")[1]
        tools = "\n".join(f'      "{tool}",' for tool in TOOLS[step])
        body = COMMON % tools
        for check in CHECKS[step]:
            body += check
        body += FOOTER
        (folder / "e2e" / "e2e.mjs").write_text(body)
        port = 8800 + int(step)
        (folder / "e2e" / "run.mjs").write_text(RUN.replace("%PORT%", str(port)))
        print(f"wrote e2e for {folder.name} (port {port})")


if __name__ == "__main__":
    main()
