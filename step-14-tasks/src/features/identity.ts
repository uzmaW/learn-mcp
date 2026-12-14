import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { requireRole } from "../auth";
import { guardedTool, text, type ToolOutput } from "../core";
import type { AppEnv, Identity } from "../types";

export function registerIdentityTools(
  mcp: McpServer,
  env: AppEnv,
  identity: Identity,
): void {
  const tool = <S extends z.ZodType>(
    name: string,
    config: {
      title?: string;
      description?: string;
      inputSchema: S;
    },
    handler: (input: z.infer<S>) => Promise<ToolOutput>,
  ) => {
    mcp.registerTool(
      name,
      config as never,
      (async (input: z.infer<S>) =>
        guardedTool(name, env, identity, 1, () => handler(input))) as never,
    );
  };

  tool(
    "whoami",
    {
      title: "Who am I",
      description:
        "Return the signed-in user, the company you are calling in, and your role in that company.",
      inputSchema: z.object({}),
    },
    async () => {
      const membership = await env.DB.prepare(
        "SELECT role FROM members WHERE user_id = ? AND company_id = ?",
      )
        .bind(identity.userId, identity.companyId)
        .first<{ role: string }>();
      return text(
        `Signed in as ${identity.userId} in ${identity.companyId} (${membership?.role ?? identity.role}).`,
        {
          userId: identity.userId,
          companyId: identity.companyId,
          role: membership?.role ?? identity.role,
          email: identity.email ?? null,
          scopes: identity.scopes,
        },
      );
    },
  );

  tool(
    "list_companies",
    {
      title: "List my companies",
      description:
        "List every company you belong to, with your role in each. Use this before switching context.",
      inputSchema: z.object({}),
    },
    async () => {
      const rows = await env.DB.prepare(
        `SELECT c.id, c.name, m.role FROM members m
         JOIN companies c ON c.id = m.company_id
         WHERE m.user_id = ? ORDER BY c.name`,
      )
        .bind(identity.userId)
        .all<{ id: string; name: string; role: string }>();
      return text(`You belong to ${rows.results.length} companies.`, {
        companies: rows.results,
      });
    },
  );

  tool(
    "list_company_members",
    {
      title: "List company members",
      description:
        "List the members of your company and their roles. Only owners and admins may call this.",
      inputSchema: z.object({}),
    },
    async () => {
      requireRole(identity, ["owner", "admin"]);
      const rows = await env.DB.prepare(
        "SELECT user_id, role FROM members WHERE company_id = ? ORDER BY user_id",
      )
        .bind(identity.companyId)
        .all<{ user_id: string; role: string }>();
      return text(`Returned ${rows.results.length} members.`, {
        members: rows.results,
      });
    },
  );
}
