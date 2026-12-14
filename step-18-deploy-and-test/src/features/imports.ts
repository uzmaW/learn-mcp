import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { HttpError } from "../auth";
import { guardedTool, text, type ToolOutput } from "../core";
import { createImport, getImport } from "../db/imports";
import { parseCsvOrders } from "../lib/csv";
import { nowIso } from "../lib/time";
import type { AppEnv, Identity } from "../types";

const IMPORT_CHUNK = 50;
const MAX_IMPORT_ROWS = 5_000;

export function registerImportTools(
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
    units: number,
    handler: (input: z.infer<S>) => Promise<ToolOutput>,
  ) => {
    mcp.registerTool(
      name,
      config as never,
      (async (input: z.infer<S>) =>
        guardedTool(name, env, identity, units, () => handler(input))) as never,
    );
  };

  tool(
    "import_orders",
    {
      title: "Import orders from CSV",
      description:
        "Queue a CSV order import for background processing. Bad rows are reported without blocking good rows.",
      inputSchema: z.object({
        csv: z.string().min(1).max(2_000_000),
      }),
    },
    5,
    async ({ csv }) => {
      if (!env.IMPORTS) {
        throw new HttpError(503, "Background imports are not configured on this server.");
      }
      const rows = parseCsvOrders(csv);
      if (rows.length === 0) throw new HttpError(400, "The CSV has no data rows.");
      if (rows.length > MAX_IMPORT_ROWS) {
        throw new HttpError(400, `Import at most ${MAX_IMPORT_ROWS} rows at a time.`);
      }
      const importId = await createImport(env, {
        companyId: identity.companyId,
        userId: identity.userId,
        totalRows: rows.length,
      });
      for (let offset = 0; offset < rows.length; offset += IMPORT_CHUNK) {
        await env.IMPORTS.send({
          importId,
          companyId: identity.companyId,
          userId: identity.userId,
          role: identity.role,
          rows: rows.slice(offset, offset + IMPORT_CHUNK),
          totalRows: rows.length,
          createdAt: nowIso(),
        });
      }
      return text(
        `Queued ${rows.length} rows as import ${importId}.`,
        { importId, totalRows: rows.length, status: "processing" },
        "table",
      );
    },
  );

  tool(
    "get_import_status",
    {
      title: "Get import status",
      description:
        "Return progress and the first failed rows for an import you started.",
      inputSchema: z.object({ importId: z.string().min(1) }),
    },
    1,
    async ({ importId }) => {
      const record = await getImport(env, identity.companyId, importId);
      if (!record) throw new HttpError(404, "Import not found.");
      return text(`Import ${importId} is ${record.status}.`, { import: record });
    },
  );
}
