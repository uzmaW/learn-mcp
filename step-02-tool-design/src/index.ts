import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { env } from "cloudflare:workers";
import { z } from "zod";

const SERVER_NAME = "learn-mcp-step-02";
const SERVER_VERSION = "0.1.0";
const NOTE_PREFIX = "note:";
const LIST_LIMIT_MAX = 50;

const NoteTag = z.enum(["sales", "support", "billing", "other"]);

const NoteSchema = z.object({
  id: z.uuid(),
  customer: z.string().min(1).max(120),
  title: z.string().min(1).max(120),
  body: z.string().min(1).max(5000),
  tag: NoteTag,
  createdAt: z.iso.datetime(),
});

type Note = z.infer<typeof NoteSchema>;

const GetNoteOutput = z.object({ note: NoteSchema });

const ListNotesOutput = z.object({
  notes: z.array(NoteSchema),
  count: z.number().int().min(0),
  total: z.number().int().min(0),
});

const DeleteNoteOutput = z.object({
  deleted: z.literal(true),
  note: NoteSchema,
});

function noteKey(id: string): string {
  return `${NOTE_PREFIX}${id}`;
}

async function readNote(kv: KVNamespace, id: string): Promise<Note | null> {
  const raw = await kv.get<Note>(noteKey(id), "json");
  if (raw === null) {
    return null;
  }

  const parsed = NoteSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

async function readAllNotes(kv: KVNamespace): Promise<Note[]> {
  const keys: string[] = [];
  let cursor: string | undefined;

  while (true) {
    const page = await kv.list({ prefix: NOTE_PREFIX, cursor, limit: 1000 });
    keys.push(...page.keys.map((key) => key.name));

    if (page.list_complete || page.cursor === undefined) {
      break;
    }

    cursor = page.cursor;
  }

  const notes: Note[] = [];
  for (const key of keys) {
    const raw = await kv.get<Note>(key, "json");
    const parsed = NoteSchema.safeParse(raw);
    if (parsed.success) {
      notes.push(parsed.data);
    }
  }

  notes.sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
  );

  return notes;
}

function noteNotFound(id: string): CallToolResult {
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: `Note ${id} was not found. Use list_notes to find a valid note ID.`,
      },
    ],
  };
}

function storageError(action: string): CallToolResult {
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: `Could not ${action} in Workers KV. Try again in a moment.`,
      },
    ],
  };
}

function formatNote(note: Note): string {
  return [
    `Note ${note.id}`,
    `Customer: ${note.customer}`,
    `Title: ${note.title}`,
    `Tag: ${note.tag}`,
    `Created: ${note.createdAt}`,
    "",
    note.body,
  ].join("\n");
}

function formatNoteList(notes: Note[], total: number, tag?: Note["tag"]): string {
  if (notes.length === 0) {
    return tag
      ? `No notes found with tag ${tag}.`
      : "No notes found. Use create_note to add the first one.";
  }

  const filter = tag ? ` with tag ${tag}` : "";
  const lines = notes.map(
    (note) =>
      `- ${note.id} [${note.tag}] ${note.customer}: ${note.title} (${note.createdAt})`,
  );

  return [
    `Showing ${notes.length} of ${total} notes${filter}.`,
    ...lines,
  ].join("\n");
}

function createServer(): McpServer {
  const notes = env.NOTES;

  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      instructions:
        "Stockroom account notes. Use list_notes to browse notes, get_note when you have a note ID, create_note to save a customer interaction, and delete_note only when the user explicitly asks to remove a note.",
    },
  );

  server.registerTool(
    "list_notes",
    {
      title: "List account notes",
      description:
        "List account notes newest first, optionally filtered by tag. Use this to browse notes or find a note ID before calling get_note or delete_note. The structured result includes each note's full body.",
      inputSchema: z.object({
        tag: NoteTag.optional().describe(
          "Optional tag to filter notes: sales, support, billing or other.",
        ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(LIST_LIMIT_MAX)
          .default(20)
          .describe(
            `Maximum number of notes to return, newest first. Defaults to 20; maximum ${LIST_LIMIT_MAX}.`,
          ),
      }),
      outputSchema: ListNotesOutput,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ tag, limit }) => {
      try {
        const allNotes = await readAllNotes(notes);
        const filtered = tag
          ? allNotes.filter((note) => note.tag === tag)
          : allNotes;
        const page = filtered.slice(0, limit);

        return {
          content: [
            {
              type: "text",
              text: formatNoteList(page, filtered.length, tag),
            },
          ],
          structuredContent: {
            notes: page,
            count: page.length,
            total: filtered.length,
          },
        };
      } catch {
        return storageError("list notes");
      }
    },
  );

  server.registerTool(
    "get_note",
    {
      title: "Get an account note",
      description:
        "Fetch one account note by its UUID. Use this when you already have a note ID from list_notes or create_note. Returns the full note text.",
      inputSchema: z.object({
        id: z
          .uuid()
          .describe("The UUID of the note, as returned by list_notes or create_note."),
      }),
      outputSchema: GetNoteOutput,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ id }) => {
      try {
        const note = await readNote(notes, id);
        if (!note) {
          return noteNotFound(id);
        }

        return {
          content: [{ type: "text", text: formatNote(note) }],
          structuredContent: { note },
        };
      } catch {
        return storageError("read the note");
      }
    },
  );

  server.registerTool(
    "create_note",
    {
      title: "Create an account note",
      description:
        "Create a new account note for a customer interaction such as a call, meeting or email. Use this when the user reports an update that should be saved. Returns the new note ID for later get_note or delete_note calls.",
      inputSchema: z.object({
        customer: z
          .string()
          .min(1)
          .max(120)
          .describe("Customer or account name, for example Karachi Foods."),
        title: z
          .string()
          .min(1)
          .max(120)
          .describe("Short summary of the note, for example Price list request."),
        body: z
          .string()
          .min(1)
          .max(5000)
          .describe("The note text, up to 5000 characters."),
        tag: NoteTag.default("other").describe(
          "Note category: sales, support, billing or other. Defaults to other.",
        ),
      }),
      outputSchema: GetNoteOutput,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ customer, title, body, tag }) => {
      const note: Note = {
        id: crypto.randomUUID(),
        customer,
        title,
        body,
        tag,
        createdAt: new Date().toISOString(),
      };

      try {
        await notes.put(noteKey(note.id), JSON.stringify(note));
      } catch {
        return storageError("create the note");
      }

      return {
        content: [
          {
            type: "text",
            text: `Created note ${note.id} for ${note.customer}: ${note.title} [${note.tag}].`,
          },
        ],
        structuredContent: { note },
      };
    },
  );

  server.registerTool(
    "delete_note",
    {
      title: "Delete an account note",
      description:
        "Delete one account note by its UUID. Use this only when the user explicitly asks to remove a note. This permanently deletes the note; list_notes can confirm it is gone.",
      inputSchema: z.object({
        id: z
          .uuid()
          .describe("The UUID of the note to delete, from list_notes or create_note."),
      }),
      outputSchema: DeleteNoteOutput,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ id }) => {
      try {
        const note = await readNote(notes, id);
        if (!note) {
          return noteNotFound(id);
        }

        await notes.delete(noteKey(id));

        return {
          content: [
            {
              type: "text",
              text: `Deleted note ${note.id} (${note.title}) for ${note.customer}.`,
            },
          ],
          structuredContent: { deleted: true, note },
        };
      } catch {
        return storageError("delete the note");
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
