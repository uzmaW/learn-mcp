import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

export interface Env {
  ASSETS: Fetcher;
}

const WIDGETS = {
  kpi: "ui://stockroom/kpi.html",
  table: "ui://stockroom/table.html",
  chart: "ui://stockroom/chart.html",
} as const;

const MONTHLY = [
  { label: "Jan", value: 18400 },
  { label: "Feb", value: 22100 },
  { label: "Mar", value: 19800 },
  { label: "Apr", value: 27600 },
  { label: "May", value: 31200 },
  { label: "Jun", value: 28900 },
];

const ORDERS = [
  { id: "ord_1041", customer: "Northwind", totalCents: 12900, status: "completed" },
  { id: "ord_1042", customer: "Initech", totalCents: 8450, status: "completed" },
  { id: "ord_1043", customer: "Globex", totalCents: 21100, status: "completed" },
  { id: "ord_1044", customer: "Umbrella", totalCents: 5600, status: "pending" },
];

const EVENTS = [
  { type: "order.created", at: "2026-01-06T09:12:00.000Z" },
  { type: "sales.threshold_reached", at: "2026-01-06T09:13:00.000Z" },
  { type: "orders.imported", at: "2026-01-06T09:15:00.000Z" },
];

function widgetMeta(widget: keyof typeof WIDGETS): Record<string, unknown> {
  return {
    "ui/resourceUri": WIDGETS[widget],
    "openai/outputTemplate": WIDGETS[widget],
  };
}

export function createDashboardServer(env: Env): McpServer {
  const mcp = new McpServer(
    { name: "mcp-ui-dashboard", version: "0.1.0" },
    {
      instructions:
        "A tiny demo server for the standalone MCP UI dashboard. It answers with structured data and MCP App widget metadata.",
    },
  );

  mcp.registerTool(
    "dashboard_summary",
    {
      title: "Sales summary",
      description: "Return the demo sales summary with a KPI widget.",
      inputSchema: z.object({}),
    },
    (async () => ({
      content: [
        {
          type: "text" as const,
          text: "Demo sales summary: 148000 cents booked over 6 months, 4 open orders.",
        },
      ],
      structuredContent: {
        kpis: {
          revenueCents: 148000,
          orders: 4,
          averageOrderCents: 37000,
        },
        series: MONTHLY,
      },
      _meta: widgetMeta("kpi"),
    })) as never,
  );

  mcp.registerTool(
    "dashboard_orders",
    {
      title: "Recent orders",
      description: "Return the demo orders with a table widget.",
      inputSchema: z.object({}),
    },
    (async () => ({
      content: [{ type: "text" as const, text: "Returned 4 demo orders." }],
      structuredContent: { rows: ORDERS },
      _meta: widgetMeta("table"),
    })) as never,
  );

  mcp.registerTool(
    "dashboard_events",
    {
      title: "Recent events",
      description: "Return the demo events with a chart widget.",
      inputSchema: z.object({}),
    },
    (async () => ({
      content: [{ type: "text" as const, text: "Returned 3 demo events." }],
      structuredContent: {
        series: MONTHLY.map((point) => ({ label: point.label, value: point.value })),
      },
      _meta: widgetMeta("chart"),
    })) as never,
  );

  mcp.registerTool(
    "ask",
    {
      title: "Ask",
      description: "Answer a question with the demo data. Used by the dashboard chat box.",
      inputSchema: z.object({ message: z.string().min(1) }),
    },
    (async ({ message }: { message: string }) => {
      const lower = message.toLowerCase();
      if (lower.includes("order")) {
        return {
          content: [
            {
              type: "text" as const,
              text: `There are ${ORDERS.length} demo orders. The largest is ${ORDERS[2].customer} at ${ORDERS[2].totalCents} cents.`,
            },
          ],
          structuredContent: { rows: ORDERS },
          _meta: widgetMeta("table"),
        };
      }
      if (lower.includes("event")) {
        return {
          content: [
            {
              type: "text" as const,
              text: `The demo stream recorded ${EVENTS.length} events, starting with ${EVENTS[0].type}.`,
            },
          ],
          structuredContent: { rows: EVENTS },
          _meta: widgetMeta("table"),
        };
      }
      return {
        content: [
          {
            type: "text" as const,
            text: `Demo answer for "${message}": the demo company booked ${MONTHLY.reduce((sum, month) => sum + month.value, 0)} cents over ${MONTHLY.length} months.`,
          },
        ],
        structuredContent: {
          kpis: {
            revenueCents: MONTHLY.reduce((sum, month) => sum + month.value, 0),
            months: MONTHLY.length,
          },
        },
        _meta: widgetMeta("kpi"),
      };
    }) as never,
  );

  mcp.registerTool(
    "whoami",
    {
      title: "Who am I",
      description: "Return the identity of the current MCP session.",
      inputSchema: z.object({}),
    },
    (async () => ({
      content: [{ type: "text" as const, text: "Connected to the demo MCP UI dashboard server." }],
      structuredContent: { server: "mcp-ui-dashboard", mode: "demo" },
    })) as never,
  );

  for (const [name, uri] of Object.entries(WIDGETS)) {
    mcp.registerResource(
      `dashboard-${name}`,
      uri,
      {
        title: `Dashboard ${name}`,
        description: `Dashboard ${name} MCP App widget`,
        mimeType: "text/html;profile=mcp-app",
      },
      async () => ({
        contents: [
          {
            uri,
            mimeType: "text/html;profile=mcp-app",
            text: `<!doctype html><html lang="en"><body><h1>${name}</h1><p>Widget resource ${uri}.</p></body></html>`,
          },
        ],
      }),
    );
  }

  void env;
  return mcp;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/mcp") {
      const handler = createMcpHandler(() => createDashboardServer(env));
      return handler.fetch(request);
    }
    if (url.pathname === "/health") {
      return Response.json({ ok: true, server: "mcp-ui-dashboard" });
    }
    return env.ASSETS.fetch(request);
  },
};
