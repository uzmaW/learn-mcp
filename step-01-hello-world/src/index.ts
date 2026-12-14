import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

const SERVER_NAME = "learn-mcp-step-01";
const SERVER_VERSION = "0.1.0";

/**
 * Build a fresh MCP server for one request.
 *
 * createMcpHandler calls this factory for every HTTP exchange. Nothing about a
 * request is kept here, so any Worker instance can answer any request.
 */
function createServer(): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      instructions:
        "Stockroom's first remote MCP server. Use greet for a friendly greeting and get_time for the current time in an IANA time zone.",
    },
  );

  server.registerTool(
    "greet",
    {
      title: "Greet someone",
      description:
        "Return a friendly greeting for one person. Use this when the user asks you to greet someone or says hello.",
      inputSchema: z.object({
        name: z
          .string()
          .min(1)
          .max(100)
          .describe("The name of the person to greet, for example Ada"),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ name }) => {
      const greeting = `Hello, ${name}! Welcome to Stockroom.`;
      return {
        content: [{ type: "text", text: greeting }],
        structuredContent: { greeting },
      };
    },
  );

  server.registerTool(
    "get_time",
    {
      title: "Get the current time",
      description:
        "Return the current date and time. Pass an IANA time zone such as Europe/London or Asia/Karachi; without one the server uses UTC.",
      inputSchema: z.object({
        timezone: z
          .string()
          .min(1)
          .max(64)
          .optional()
          .describe("An IANA time zone name, for example Europe/London"),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ timezone }) => {
      const zone = timezone ?? "UTC";

      try {
        const time = new Intl.DateTimeFormat("en-GB", {
          dateStyle: "full",
          timeStyle: "long",
          timeZone: zone,
        }).format(new Date());

        return {
          content: [{ type: "text", text: `${time} (${zone})` }],
          structuredContent: { timezone: zone, time },
        };
      } catch {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Unknown time zone: ${zone}. Use an IANA name such as Europe/London.`,
            },
          ],
        };
      }
    },
  );

  return server;
}

const handler = createMcpHandler(() => createServer(), {
  route: "/mcp",
});

export default {
  fetch: handler.fetch,
};
