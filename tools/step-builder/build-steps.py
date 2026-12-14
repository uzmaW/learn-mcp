#!/usr/bin/env python3
"""Slice the canonical Stockroom app into the bootcamp's step folders."""

import json
import shutil
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CANON = REPO / "step-21-capstone-mcp-app"
OUT = Path("/tmp/mcp-learn-done-build/steps")
LEARN = Path("/mnt/workingdir/piaic_projects/ff-learn-mcp")

STEPS = [
    {
        "id": "04",
        "dir": "step-04-auth",
        "branch": "step-04-auth",
        "title": "Adding authorization with D1: sign-in, companies and roles",
        "features": ["identity", "notes"],
        "migrations": ["0001_identity"],
        "bindings": ["db", "kv"],
        "routes": ["auth"],
    },
    {
        "id": "05",
        "dir": "step-05-relational-databases",
        "branch": "step-05-relational-databases",
        "title": "Relational databases: a sales schema in third normal form",
        "features": ["identity", "notes", "sales-read"],
        "migrations": ["0001_identity", "0002_sales"],
        "bindings": ["db", "kv"],
        "routes": ["auth"],
    },
    {
        "id": "06",
        "dir": "step-06-neon-production",
        "branch": "step-06-neon-production",
        "title": "Production data tools: transactional writes and pagination",
        "features": ["identity", "notes", "sales-read", "sales-write"],
        "migrations": ["0001_identity", "0002_sales", "0003_events"],
        "bindings": ["db", "kv", "hyperdrive"],
        "routes": ["auth"],
    },
    {
        "id": "07",
        "dir": "step-07-multi-tenancy",
        "branch": "step-07-multi-tenancy",
        "title": "Multi-tenancy: tenant context on every call",
        "features": ["identity", "notes", "sales-read", "sales-write"],
        "migrations": ["0001_identity", "0002_sales", "0003_events"],
        "bindings": ["db", "kv", "hyperdrive"],
        "routes": ["auth"],
    },
    {
        "id": "08",
        "dir": "step-08-semantic-search-pgvector",
        "branch": "step-08-semantic-search-pgvector",
        "title": "Search by meaning with citations and abstention",
        "features": ["identity", "notes", "sales-read", "sales-write", "knowledge"],
        "migrations": ["0001_identity", "0002_sales", "0003_events", "0004_knowledge"],
        "bindings": ["db", "kv", "hyperdrive"],
        "routes": ["auth"],
    },
    {
        "id": "09",
        "dir": "step-09-generative-ui-mcp-apps",
        "branch": "step-09-generative-ui-mcp-apps",
        "title": "Generative UI with MCP Apps widgets",
        "features": ["identity", "notes", "sales-read", "sales-write", "knowledge", "widgets"],
        "migrations": ["0001_identity", "0002_sales", "0003_events", "0004_knowledge"],
        "bindings": ["db", "kv", "hyperdrive"],
        "routes": ["auth", "ui"],
    },
    {
        "id": "10",
        "dir": "step-10-skills-over-mcp",
        "branch": "step-10-skills-over-mcp",
        "title": "Skills over MCP: a shared playbook and a company skill",
        "features": ["identity", "notes", "sales-read", "sales-write", "knowledge", "widgets", "skills"],
        "migrations": ["0001_identity", "0002_sales", "0003_events", "0004_knowledge"],
        "bindings": ["db", "kv", "hyperdrive"],
        "routes": ["auth", "ui"],
    },
    {
        "id": "11",
        "dir": "step-11-durable-objects",
        "branch": "step-11-durable-objects",
        "title": "Per-user state with Durable Objects",
        "features": ["identity", "notes", "sales-read", "sales-write", "knowledge", "widgets", "skills", "drafts"],
        "migrations": ["0001_identity", "0002_sales", "0003_events", "0004_knowledge"],
        "bindings": ["db", "kv", "hyperdrive", "durable"],
        "routes": ["auth", "ui"],
    },
    {
        "id": "12",
        "dir": "step-12-queues",
        "branch": "step-12-queues",
        "title": "Background work with Queues",
        "features": ["identity", "notes", "sales-read", "sales-write", "knowledge", "widgets", "skills", "drafts", "imports"],
        "migrations": ["0001_identity", "0002_sales", "0003_events", "0004_knowledge", "0005_imports"],
        "bindings": ["db", "kv", "hyperdrive", "durable", "queues"],
        "routes": ["auth", "ui"],
    },
    {
        "id": "13",
        "dir": "step-13-cloudflare-workflows",
        "branch": "step-13-cloudflare-workflows",
        "title": "Durable jobs with Cloudflare Workflows",
        "features": ["identity", "notes", "sales-read", "sales-write", "knowledge", "widgets", "skills", "drafts", "imports", "reports"],
        "migrations": ["0001_identity", "0002_sales", "0003_events", "0004_knowledge", "0005_imports", "0006_reports"],
        "bindings": ["db", "kv", "hyperdrive", "durable", "queues", "workflows"],
        "routes": ["auth", "ui"],
    },
    {
        "id": "14",
        "dir": "step-14-tasks",
        "branch": "step-14-tasks",
        "title": "Long-running work with Tasks",
        "features": ["identity", "notes", "sales-read", "sales-write", "knowledge", "widgets", "skills", "drafts", "imports", "reports", "tasks"],
        "migrations": ["0001_identity", "0002_sales", "0003_events", "0004_knowledge", "0005_imports", "0006_reports"],
        "bindings": ["db", "kv", "hyperdrive", "durable", "queues", "workflows"],
        "routes": ["auth", "ui"],
    },
    {
        "id": "15",
        "dir": "step-15-events",
        "branch": "step-15-events",
        "title": "Events: subscriptions, polling and streaming",
        "features": ["identity", "notes", "sales-read", "sales-write", "knowledge", "widgets", "skills", "drafts", "imports", "reports", "tasks", "events"],
        "migrations": ["0001_identity", "0002_sales", "0003_events", "0004_knowledge", "0005_imports", "0006_reports"],
        "bindings": ["db", "kv", "hyperdrive", "durable", "queues", "workflows"],
        "routes": ["auth", "ui"],
    },
    {
        "id": "16",
        "dir": "step-16-security-hardening",
        "branch": "step-16-security-hardening",
        "title": "Security hardening: threat model, audit and least privilege",
        "features": ["identity", "notes", "sales-read", "sales-write", "knowledge", "widgets", "skills", "drafts", "imports", "reports", "tasks", "events", "security"],
        "migrations": ["0001_identity", "0002_sales", "0003_events", "0004_knowledge", "0005_imports", "0006_reports", "0007_audit"],
        "bindings": ["db", "kv", "hyperdrive", "durable", "queues", "workflows"],
        "routes": ["auth", "ui"],
    },
    {
        "id": "17",
        "dir": "step-17-testing-and-observability",
        "branch": "step-17-testing-and-observability",
        "title": "Testing, evals and observability",
        "features": ["identity", "notes", "sales-read", "sales-write", "knowledge", "widgets", "skills", "drafts", "imports", "reports", "tasks", "events", "security", "observability"],
        "migrations": ["0001_identity", "0002_sales", "0003_events", "0004_knowledge", "0005_imports", "0006_reports", "0007_audit"],
        "bindings": ["db", "kv", "hyperdrive", "durable", "queues", "workflows"],
        "routes": ["auth", "ui", "metrics"],
    },
    {
        "id": "18",
        "dir": "step-18-deploy-and-test",
        "branch": "step-18-deploy-and-test",
        "title": "Deploying and testing the server in real clients",
        "features": ["identity", "notes", "sales-read", "sales-write", "knowledge", "widgets", "skills", "drafts", "imports", "reports", "tasks", "events", "security", "observability"],
        "migrations": ["0001_identity", "0002_sales", "0003_events", "0004_knowledge", "0005_imports", "0006_reports", "0007_audit"],
        "bindings": ["db", "kv", "hyperdrive", "durable", "queues", "workflows"],
        "routes": ["auth", "ui", "metrics"],
    },
    {
        "id": "19",
        "dir": "step-19-generative-ui-dashboard",
        "branch": "step-19-generative-ui-dashboard",
        "title": "Generative UI: an intent-driven dashboard",
        "features": ["identity", "notes", "sales-read", "sales-write", "knowledge", "widgets", "skills", "drafts", "imports", "reports", "tasks", "events", "security", "observability", "dashboard"],
        "migrations": ["0001_identity", "0002_sales", "0003_events", "0004_knowledge", "0005_imports", "0006_reports", "0007_audit"],
        "bindings": ["db", "kv", "hyperdrive", "durable", "queues", "workflows"],
        "routes": ["auth", "ui", "metrics", "dashboard"],
    },
    {
        "id": "20",
        "dir": "step-20-billing-and-distribution",
        "branch": "step-20-billing-and-distribution",
        "title": "Billing, usage limits and distribution",
        "features": ["identity", "notes", "sales-read", "sales-write", "knowledge", "widgets", "skills", "drafts", "imports", "reports", "tasks", "events", "security", "observability", "dashboard", "billing"],
        "migrations": ["0001_identity", "0002_sales", "0003_events", "0004_knowledge", "0005_imports", "0006_reports", "0007_audit", "0008_billing"],
        "bindings": ["db", "kv", "hyperdrive", "durable", "queues", "workflows", "meter"],
        "routes": ["auth", "ui", "metrics", "dashboard"],
    },
    {
        "id": "21",
        "dir": "step-21-capstone-mcp-app",
        "branch": "step-21-capstone-mcp-app",
        "title": "Capstone: a complete, client-ready MCP app",
        "features": ["identity", "notes", "sales-read", "sales-write", "knowledge", "widgets", "skills", "drafts", "imports", "reports", "tasks", "events", "security", "observability", "dashboard", "billing", "rest"],
        "migrations": ["0001_identity", "0002_sales", "0003_events", "0004_knowledge", "0005_imports", "0006_reports", "0007_audit", "0008_billing"],
        "bindings": ["db", "kv", "hyperdrive", "durable", "queues", "workflows", "meter"],
        "routes": ["auth", "ui", "metrics", "dashboard", "rest"],
    },
]

FEATURE_IMPORTS = {
    "identity": 'import { registerIdentityTools } from "./features/identity";',
    "notes": 'import { registerNotesTools } from "./features/notes";',
    "sales-read": 'import { registerSalesReadTools } from "./features/sales";',
    "sales-write": 'import { registerSalesWriteTools } from "./features/sales";',
    "knowledge": 'import { registerKnowledgeTools } from "./features/knowledge";',
    "widgets": 'import { registerWidgets } from "./widgets";',
    "skills": 'import { registerSkills, registerSkillTools } from "./features/skills";',
    "drafts": 'import { registerDraftTools } from "./features/drafts";',
    "imports": 'import { registerImportTools } from "./features/imports";',
    "reports": 'import { registerReportTools } from "./features/reports";',
    "tasks": 'import { registerTaskHandlers } from "./features/reports";',
    "events": 'import { registerEventHandlers, registerEventTools } from "./features/events";',
    "billing": 'import { registerBillingTools } from "./features/billing";',
    "dashboard": 'import { registerDashboardTools } from "./features/dashboard";',
    "security": 'import { registerSecurityTools } from "./features/security";',
    "observability": 'import { registerObservabilityTools } from "./features/observability";',
}

FEATURE_CALLS = {
    "identity": "  registerIdentityTools(mcp, env, identity);",
    "notes": "  registerNotesTools(mcp, env, identity);",
    "sales-read": "  registerSalesReadTools(mcp, env, identity);",
    "sales-write": "  registerSalesWriteTools(mcp, env, identity);",
    "knowledge": "  registerKnowledgeTools(mcp, env, identity);",
    "widgets": "  registerWidgets(mcp);",
    "skills": "  registerSkills(mcp, env, identity);\n  registerSkillTools(mcp, env, identity);",
    "drafts": "  registerDraftTools(mcp, env, identity);",
    "imports": "  registerImportTools(mcp, env, identity);",
    "reports": "  registerReportTools(mcp, env, identity);",
    "tasks": "  registerTaskHandlers(mcp, env, identity);",
    "events": "  registerEventTools(mcp, env, identity);\n  registerEventHandlers(mcp, env, identity);",
    "billing": "  registerBillingTools(mcp, env, identity);",
    "dashboard": "  registerDashboardTools(mcp, env, identity);",
    "security": "  registerSecurityTools(mcp, env, identity);",
    "observability": "  registerObservabilityTools(mcp, env, identity);",
}

FEATURE_FILES = {
    "identity": ["src/features/identity.ts"],
    "notes": ["src/features/notes.ts"],
    "sales-read": ["src/features/sales.ts", "src/db/sales.ts", "src/lib/events.ts", "src/lib/time.ts"],
    "sales-write": ["src/features/sales.ts", "src/db/sales.ts", "src/lib/events.ts", "src/lib/time.ts"],
    "knowledge": ["src/features/knowledge.ts", "src/lib/embeddings.ts", "src/lib/knowledge.ts"],
    "widgets": ["src/ui.ts"],
    "skills": ["src/skills.ts", "src/features/skills.ts"],
    "drafts": ["src/features/drafts.ts", "src/durable.ts"],
    "imports": ["src/features/imports.ts", "src/db/imports.ts", "src/lib/csv.ts", "src/lib/webhook.ts", "src/queue.ts"],
    "reports": ["src/features/reports.ts", "src/db/reports.ts", "src/workflow.ts"],
    "tasks": ["src/features/reports.ts", "src/db/reports.ts", "src/workflow.ts"],
    "events": ["src/features/events.ts", "src/lib/events.ts", "src/lib/webhook.ts"],
    "billing": ["src/features/billing.ts", "src/db/billing.ts"],
    "dashboard": ["src/features/dashboard.ts", "src/db/billing.ts"],
    "security": ["src/features/security.ts"],
    "observability": ["src/features/observability.ts"],
    "rest": ["src/rest.ts"],
}

BASE_FILES = [
    "src/auth.ts",
    "src/auth-routes.ts",
    "src/core.ts",
    "src/types.ts",
    "src/widgets.ts",
]

CAPABILITIES = {
    "tasks": '      "io.modelcontextprotocol/tasks": {},',
    "events": '      "io.modelcontextprotocol/events": { listChanged: false },',
}


def feature_files(step):
    files = set(BASE_FILES)
    for feature in step["features"]:
        for path in FEATURE_FILES.get(feature, []):
            files.add(path)
    return sorted(files)


def write_mcp(path, step):
    imports = []
    calls = []
    for feature in step["features"]:
        if feature == "rest":
            continue
        imports.append(FEATURE_IMPORTS[feature])
        calls.append(FEATURE_CALLS[feature])

    seen = set()
    unique_imports = []
    for line in imports:
        if line not in seen:
            seen.add(line)
            unique_imports.append(line)

    body = (
        'import { McpServer } from "@modelcontextprotocol/server";\n'
        "\n"
        'import type { AppEnv, Identity } from "./types";\n'
        + "\n".join(sorted(unique_imports))
        + "\n"
        "\n"
        "export function createStockroomServer(env: AppEnv, identity: Identity): McpServer {\n"
        "  const mcp = new McpServer(\n"
        '    { name: "stockroom-sales", version: "0.1.0" },\n'
        "    {\n"
        "      instructions:\n"
        '        "Stockroom is a multi-tenant sales service. Every tool acts inside the signed-in company; never mix companies and never guess data you did not retrieve.",\n'
        "    },\n"
        "  );\n"
        "\n"
        + "\n".join(calls)
        + "\n"
    )
    if step["capabilities"] if "capabilities" in step else False:
        pass
    if step.get("capabilities"):
        body += "\n  mcp.server.registerCapabilities({\n    extensions: {\n"
        for capability in step["capabilities"]:
            body += CAPABILITIES[capability] + "\n"
        body += "    },\n  });\n"
    body += "\n  return mcp;\n}\n"
    path.write_text(body)


def write_index(path, step):
    routes = set(step["routes"])
    features = set(step["features"])
    has_durable = "durable" in step["bindings"]
    has_queues = "queues" in step["bindings"]
    has_workflows = "workflows" in step["bindings"]
    hardened = "security" in features

    imports = [
        'import { createMcpHandler } from "@modelcontextprotocol/server";',
        "",
        "import {",
        "  HttpError,",
        "  authenticatePrincipal,",
        "  errorResponse,",
        "  unauthorizedResponse,",
        '} from "./auth";',
        'import { me, signIn, signOut, signUp } from "./auth-routes";',
        'import { createStockroomServer } from "./mcp";',
        'import type { AppEnv } from "./types";',
    ]
    if "ui" in routes:
        imports.append('import { hostedUiPage, hostedWidgetPage } from "./ui";')
    if has_queues:
        imports.append('import { handleQueue } from "./queue";')
    if "metrics" in routes:
        imports.append('import { metricsPayload } from "./features/observability";')
    if "dashboard" in routes:
        imports.append('import { dashboardPayload } from "./features/dashboard";')
    if "rest" in routes:
        imports.append('import { handleRest } from "./rest";')
    if hardened:
        imports.append('import { applySecurityHeaders } from "./features/security";')
    if "ui" in routes:
        imports.append('import type { WidgetName } from "./types";')

    exports = []
    if has_durable:
        exports.append('export { UserState, CompanyMeter } from "./durable";')
    if has_workflows:
        exports.append('export { SalesReportWorkflow } from "./workflow";')

    body = """
export default {
  async fetch(request: Request, env: AppEnv): Promise<Response> {
    const url = new URL(request.url);
"""
    if hardened:
        body += "    const respond = (response: Response): Response => applySecurityHeaders(response);\n"
    else:
        body += "    const respond = (response: Response): Response => response;\n"

    body += """
    if (url.pathname === "/") {
      return respond(
        Response.json({
          service: "stockroom-sales",
          mcp: "/mcp",
          auth: "/api/auth/sign-in",
"""
    if "ui" in routes:
        body += '          ui: "/ui/dashboard",\n'
    body += """          now: new Date().toISOString(),
        }),
      );
    }

    if (url.pathname === "/.well-known/oauth-protected-resource") {
      const resource = env.AUTH_AUDIENCE ?? `${url.origin}/mcp`;
      const metadata: Record<string, unknown> = {
        resource,
        bearer_methods_supported: ["header"],
        scopes_supported: ["openid", "profile", "email", "offline_access", "mcp:tools"],
      };
      if (env.AUTH_IDENTITY_URL) {
        try {
          metadata.authorization_servers = [new URL(env.AUTH_IDENTITY_URL).origin];
        } catch {
          // Leave the field out when the URL is malformed.
        }
      }
      return respond(Response.json(metadata));
    }
"""

    if "auth" in routes:
        body += """
    if (url.pathname === "/api/auth/sign-up" && request.method === "POST") {
      return respond(await jsonRoute(request, () => signUp(request, env)));
    }
    if (url.pathname === "/api/auth/sign-in" && request.method === "POST") {
      return respond(await jsonRoute(request, () => signIn(request, env)));
    }
    if (url.pathname === "/api/auth/sign-out" && request.method === "POST") {
      return respond(await jsonRoute(request, () => signOut(request, env)));
    }
    if (url.pathname === "/api/auth/me") {
      return respond(await jsonRoute(request, () => me(request, env)));
    }
"""

    if "ui" in routes:
        body += """
    if (url.pathname === "/ui/dashboard" || url.pathname === "/ui") {
      return respond(hostedUiPage());
    }
    if (url.pathname.startsWith("/ui/widget/")) {
      return respond(
        hostedWidgetPage((url.pathname.split("/").pop() ?? "dashboard") as WidgetName),
      );
    }
"""

    if "dashboard" in routes:
        body += """
    if (url.pathname === "/dashboard") {
      try {
        return respond(Response.json(await dashboardPayload(env, request)));
      } catch (error) {
        if (error instanceof HttpError && error.status === 401) {
          return respond(unauthorizedResponse(request, env));
        }
        return respond(errorResponse(error));
      }
    }
"""

    if "metrics" in routes:
        body += """
    if (url.pathname === "/metrics") {
      try {
        return respond(Response.json(await metricsPayload(env, request)));
      } catch (error) {
        if (error instanceof HttpError && error.status === 401) {
          return respond(unauthorizedResponse(request, env));
        }
        return respond(errorResponse(error));
      }
    }
"""

    if "rest" in routes:
        body += """
    if (url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/auth/")) {
      return respond(await handleRest(request, env));
    }
"""

    body += """
    if (url.pathname === "/mcp" || url.pathname.startsWith("/mcp/")) {
      let identity;
      try {
        identity = await authenticatePrincipal(request, env);
      } catch (error) {
        if (error instanceof HttpError && error.status === 401) {
          return respond(unauthorizedResponse(request, env));
        }
        return respond(errorResponse(error));
      }
      const handler = createMcpHandler(() => createStockroomServer(env, identity));
      return respond(
        await handler.fetch(request, {
          authInfo: {
            token: request.headers.get("authorization")?.replace(/^Bearer\\s+/i, "") ?? "",
            clientId: identity.clientId,
            scopes: identity.scopes,
            expiresAt: identity.expiresAt,
            resource: new URL(env.AUTH_AUDIENCE ?? `${url.origin}/mcp`),
            extra: {
              userId: identity.userId,
              companyId: identity.companyId,
              role: identity.role,
            },
          },
        }),
      );
    }

    return respond(new Response("Not found", { status: 404 }));
  },
"""

    if has_queues:
        body += """
  async queue(batch: MessageBatch<unknown>, env: AppEnv): Promise<void> {
    await handleQueue(batch, env);
  },
};
"""
    else:
        body += "};\n"

    header = "\n".join(imports) + "\n"
    if exports:
        header += "\n" + "\n".join(exports) + "\n"
    header += """
async function jsonRoute(
  request: Request,
  handler: () => Promise<Response>,
): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    return errorResponse(error);
  }
}
"""

    path.write_text(header + body)


def write_wrangler(path, step):
    bindings = set(step["bindings"])
    worker = f"learn-mcp-step-{step['id']}"
    lines = [
        "{",
        '  "$schema": "node_modules/wrangler/config-schema.json",',
        f'  "name": "{worker}",',
        '  "main": "src/index.ts",',
        '  "compatibility_date": "2026-12-03",',
        '  "compatibility_flags": ["nodejs_compat"],',
        '  "workers_dev": true,',
        '  "upload_source_maps": true,',
        '  "observability": {',
        '    "enabled": true',
        "  },",
        '  "vars": {',
        '    "AUTH_AUDIENCE": "http://localhost/mcp",',
        '    "CHECKOUT_BASE_URL": "https://checkout.stripe.com"',
        "  },",
    ]
    if "db" in bindings:
        lines += [
            '  "d1_databases": [',
            "    {",
            '      "binding": "DB",',
            '      "database_name": "learn-mcp",',
            '      "database_id": "00000000-0000-0000-0000-000000000000",',
            '      "migrations_dir": "migrations"',
            "    }",
            "  ],",
        ]
    if "kv" in bindings:
        lines += [
            '  "kv_namespaces": [',
            "    {",
            '      "binding": "CACHE",',
            '      "id": "learn-mcp-cache"',
            "    }",
            "  ],",
        ]
    if "hyperdrive" in bindings:
        lines += [
            '  "hyperdrive": [',
            "    {",
            '      "binding": "NEON",',
            '      "id": "00000000000000000000000000000000",',
            '      "localConnectionString": "postgresql://user:password@127.0.0.1:5432/learn_mcp"',
            "    }",
            "  ],",
        ]
    if "durable" in bindings:
        lines += [
            '  "durable_objects": {',
            '    "bindings": [',
            '      { "name": "USER_STATE", "class_name": "UserState" },',
            '      { "name": "COMPANY_METER", "class_name": "CompanyMeter" }',
            "    ]",
            "  },",
            '  "migrations": [',
            "    {",
            '      "tag": "v1",',
            '      "new_sqlite_classes": ["UserState", "CompanyMeter"]',
            "    }",
            "  ],",
        ]
    if "queues" in bindings:
        lines += [
            '  "queues": {',
            '    "producers": [',
            '      { "binding": "IMPORTS", "queue": "learn-mcp-order-imports" },',
            '      { "binding": "EVENTS", "queue": "learn-mcp-events" }',
            "    ],",
            '    "consumers": [',
            "      {",
            '        "queue": "learn-mcp-order-imports",',
            '        "max_batch_size": 10,',
            '        "max_batch_timeout": 5,',
            '        "max_retries": 3,',
            '        "dead_letter_queue": "learn-mcp-order-imports-dlq"',
            "      },",
            "      {",
            '        "queue": "learn-mcp-events",',
            '        "max_batch_size": 10,',
            '        "max_batch_timeout": 5,',
            '        "max_retries": 3,',
            '        "dead_letter_queue": "learn-mcp-events-dlq"',
            "      }",
            "    ]",
            "  },",
        ]
    if "workflows" in bindings:
        lines += [
            '  "workflows": [',
            "    {",
            '      "name": "learn-mcp-sales-report",',
            '      "binding": "REPORTS",',
            '      "class_name": "SalesReportWorkflow"',
            "    }",
            "  ],",
        ]
    lines.append("}")
    path.write_text("\n".join(lines) + "\n")


def write_package(path, step):
    package = json.loads((CANON / "package.json").read_text())
    package["name"] = f"learn-mcp-step-{step['id']}"
    package["scripts"]["dev"] = f"wrangler dev --port 87{step['id']}"
    path.write_text(json.dumps(package, indent=2) + "\n")


def write_vitest(path, step):
    path.write_text((CANON / "vitest.config.ts").read_text())


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    for step in STEPS:
        target = OUT / step["dir"]
        (target / "src").mkdir(parents=True)
        (target / "test").mkdir()
        (target / "e2e").mkdir()
        (target / "migrations").mkdir()
        (target / "docs").mkdir()

        for relative in feature_files(step):
            source = CANON / relative
            destination = target / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, destination)

        write_mcp(target / "src" / "mcp.ts", step)
        write_index(target / "src" / "index.ts", step)
        write_wrangler(target / "wrangler.jsonc", step)
        write_package(target / "package.json", step)
        write_vitest(target / "vitest.config.ts", step)

        for migration in step["migrations"]:
            shutil.copy2(
                CANON / "migrations" / f"{migration}.sql",
                target / "migrations" / f"{migration}.sql",
            )

        shutil.copy2(CANON / "tsconfig.json", target / "tsconfig.json")
        shutil.copy2(CANON / "test" / "setup.ts", target / "test" / "setup.ts")
        shutil.copy2(CANON / "test" / "helpers.ts", target / "test" / "helpers.ts")
        shutil.copy2(CANON / "test" / "raw.d.ts", target / "test" / "raw.d.ts")
        for test_file in sorted((CANON / "test").glob("step-*.test.ts")):
            test_step = int(test_file.name.split("-")[1])
            if test_step <= int(step["id"]):
                shutil.copy2(test_file, target / "test" / test_file.name)
        shutil.copy2(CANON / "e2e" / "harness.mjs", target / "e2e" / "harness.mjs")
        shutil.copy2(CANON / ".dev.vars.example", target / ".dev.vars.example")
        shutil.copy2(CANON / "worker-configuration.d.ts", target / "worker-configuration.d.ts")

        # The step folders keep the bootcamp README that ships with the repo,
        # so nothing is copied over it.

    print(f"generated {len(STEPS)} step folders in {OUT}")


if __name__ == "__main__":
    main()
