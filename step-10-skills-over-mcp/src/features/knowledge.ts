import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { guardedTool, text, type ToolOutput } from "../core";
import {
  listDocuments,
  logSearchQuery,
  searchDocuments,
  storeDocument,
} from "../lib/knowledge";
import type { AppEnv, Identity } from "../types";

async function readLocalFile(path: string, root: string): Promise<string | null> {
  try {
    const fs = await import("node:fs/promises");
    const resolved = path.startsWith("/") ? path : `${root}/${path}`;
    if (!resolved.startsWith(root)) return null;
    return await fs.readFile(resolved, "utf8");
  } catch {
    return null;
  }
}

export function registerKnowledgeTools(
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
    "ingest_documents",
    {
      title: "Ingest documents",
      description:
        "Store documents in this company's knowledge base so that semantic_search can find them later. Give a file path inside the knowledge folder, or the text itself.",
      inputSchema: z.object({
        path: z.string().min(1).optional(),
        text: z.string().min(1).optional(),
        title: z.string().min(1).max(200).optional(),
      }),
    },
    5,
    async ({ path, text: inlineText, title }) => {
      if (!path && !inlineText) {
        return {
          content: [
            { type: "text", text: "Give either a path to ingest or the text itself." },
          ],
          isError: true,
        };
      }

      const root = env.KNOWLEDGE_ROOT ?? "./knowledge";
      const content = inlineText ?? (path ? await readLocalFile(path, root) : null);
      if (!content) {
        return {
          content: [
            {
              type: "text",
              text: `Could not read ${path ?? "the document"}. Check the path inside ${root}.`,
            },
          ],
          isError: true,
        };
      }

      const stored = await storeDocument(env, {
        companyId: identity.companyId,
        path: path ?? title ?? "inline.txt",
        title: title ?? (path ? path.split("/").pop() ?? path : "Inline note"),
        content,
      });

      return text(
        `Ingested ${stored.document.title} as ${stored.chunks} chunk(s).`,
        { document: stored.document, chunks: stored.chunks },
        "table",
      );
    },
  );

  tool(
    "semantic_search",
    {
      title: "Semantic search",
      description:
        "Search this company's documents by meaning. Returns the best matching passages with their source. When nothing matches well enough, say so instead of guessing.",
      inputSchema: z.object({
        query: z.string().min(1),
        limit: z.number().int().min(1).max(20).optional().default(5),
        minScore: z.number().min(0).max(1).optional().default(0.7),
      }),
    },
    2,
    async ({ query, limit, minScore }) => {
      const results = await searchDocuments(env, {
        companyId: identity.companyId,
        query,
        limit,
        minScore,
      });
      await logSearchQuery(env, {
        companyId: identity.companyId,
        userId: identity.userId,
        query,
        resultCount: results.length,
      });

      if (results.length === 0) {
        return text(
          `No passage in this company's documents matches "${query}" closely enough (minimum score ${minScore}).`,
          { results: [], abstained: true },
        );
      }

      const citations = results.map((result) => ({
        source: `${result.path}#${result.chunkIndex}`,
        title: result.title,
        score: Number(result.score.toFixed(3)),
        excerpt: result.content.slice(0, 280),
      }));

      return text(
        `Found ${results.length} passage(s) for "${query}".`,
        { results, citations, abstained: false },
        "table",
      );
    },
  );

  tool(
    "list_knowledge_documents",
    {
      title: "List knowledge documents",
      description:
        "List the documents this company has ingested for semantic search.",
      inputSchema: z.object({}),
    },
    1,
    async () => {
      const documents = await listDocuments(env, identity.companyId);
      return text(`Returned ${documents.length} documents.`, { documents }, "table");
    },
  );
}
