import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { guardedTool, text, type ToolOutput } from "../core";
import type { AppEnv, Identity, Note } from "../types";

const NoteTag = z.enum(["sales", "support", "billing", "other"]);

function noteKey(companyId: string, userId: string, id: string): string {
  return `company:${companyId}:user:${userId}:note:${id}`;
}

async function readNote(
  env: AppEnv,
  identity: Identity,
  id: string,
): Promise<Note | null> {
  const raw = await env.CACHE.get(noteKey(identity.companyId, identity.userId, id));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Note;
  } catch {
    return null;
  }
}

async function readAllNotes(env: AppEnv, identity: Identity): Promise<Note[]> {
  const prefix = `company:${identity.companyId}:user:${identity.userId}:note:`;
  const notes: Note[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.CACHE.list({ prefix, cursor });
    for (const key of page.keys) {
      const raw = await env.CACHE.get(key.name);
      if (!raw) continue;
      try {
        notes.push(JSON.parse(raw) as Note);
      } catch {
        // Skip unreadable entries.
      }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  notes.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  return notes;
}

function formatNote(note: Note): string {
  return [
    `${note.title} (${note.customer}) [${note.tag}]`,
    `id: ${note.id}`,
    `created: ${note.createdAt}`,
    "",
    note.body,
  ].join("\n");
}

export function registerNotesTools(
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
    "list_notes",
    {
      title: "List account notes",
      description:
        "List this company's notes for you, newest first, optionally filtered by tag. Every note is scoped to your company and your own user id.",
      inputSchema: z.object({
        tag: NoteTag.optional(),
        limit: z.number().int().min(1).max(50).default(20),
      }),
    },
    async ({ tag, limit }) => {
      const all = await readAllNotes(env, identity);
      const filtered = tag ? all.filter((note) => note.tag === tag) : all;
      const page = filtered.slice(0, limit);
      return text(
        `Returned ${page.length} of ${filtered.length} notes.`,
        { notes: page, count: page.length, total: filtered.length },
        "table",
      );
    },
  );

  tool(
    "get_note",
    {
      title: "Get an account note",
      description: "Fetch one account note by its UUID.",
      inputSchema: z.object({ id: z.uuid() }),
    },
    async ({ id }) => {
      const note = await readNote(env, identity, id);
      if (!note) {
        return {
          content: [{ type: "text", text: `Note ${id} was not found.` }],
          isError: true,
        };
      }
      return text(formatNote(note), { note });
    },
  );

  tool(
    "create_note",
    {
      title: "Create an account note",
      description:
        "Save a customer interaction as a note. The note belongs to your company and to you.",
      inputSchema: z.object({
        customer: z.string().min(1).max(120),
        title: z.string().min(1).max(120),
        body: z.string().min(1).max(5000),
        tag: NoteTag.default("other"),
      }),
    },
    async ({ customer, title, body, tag }) => {
      const note: Note = {
        id: crypto.randomUUID(),
        companyId: identity.companyId,
        userId: identity.userId,
        customer,
        title,
        body,
        tag,
        createdAt: new Date().toISOString(),
      };
      await env.CACHE.put(
        noteKey(identity.companyId, identity.userId, note.id),
        JSON.stringify(note),
      );
      return text(
        `Created note ${note.id} for ${note.customer}: ${note.title} [${note.tag}].`,
        { note },
      );
    },
  );

  tool(
    "delete_note",
    {
      title: "Delete an account note",
      description:
        "Delete one of your account notes by its UUID. Use only when the user asks for it.",
      inputSchema: z.object({ id: z.uuid() }),
    },
    async ({ id }) => {
      const note = await readNote(env, identity, id);
      if (!note) {
        return {
          content: [{ type: "text", text: `Note ${id} was not found.` }],
          isError: true,
        };
      }
      await env.CACHE.delete(noteKey(identity.companyId, identity.userId, id));
      return text(`Deleted note ${note.id} (${note.title}).`, { deleted: true, note });
    },
  );
}
