import {
  McpServer,
  ResourceNotFoundError,
  ResourceTemplate,
  type CallToolResult,
} from "@modelcontextprotocol/server";
import { createMcpHandler, type StatelessMcpHandler } from "agents/mcp/server";
import { env } from "cloudflare:workers";
import { z } from "zod";

const SERVER_NAME = "learn-mcp-step-03";
const SERVER_VERSION = "0.1.0";
const NOTE_PREFIX = "note:";
const LIST_LIMIT_MAX = 50;
const RESOURCE_LIST_LIMIT_MAX = 100;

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

function noteUri(id: string): string {
  return `note://${id}`;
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

function noteToResource(note: Note) {
  return {
    uri: noteUri(note.id),
    name: `note-${note.id}`,
    title: `${note.customer}: ${note.title}`,
    description: `A ${note.tag} note for ${note.customer}, created ${note.createdAt}. Read it with resources/read.`,
    mimeType: "text/plain",
  };
}

/**
 * Set once the module-level handler exists, so tool callbacks can publish
 * `notifications/resources/list_changed` to every client that has an open
 * `subscriptions/listen` stream on this handler instance. With no open
 * subscription the call is a safe no-op.
 */
let notifyResourcesChanged: (() => void) | null = null;

function announceResourceListChanged(): void {
  try {
    notifyResourcesChanged?.();
  } catch {
    // A failed publish must never fail the note write that triggered it.
  }
}

function createServer(): McpServer {
  const notes = env.NOTES;

  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      instructions:
        "Stockroom account notes. Use list_notes to browse notes, get_note when you have a note ID, create_note to save a customer interaction, and delete_note only when the user explicitly asks to remove a note. Every note is also readable as a note://{id} resource through resources/read, and a resources list is available with resources/list. The summarize_notes prompt packages a ready-made summary request.",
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

      // The note is now part of the resources list; tell subscribed clients.
      announceResourceListChanged();

      return {
        content: [
          {
            type: "text",
            text: `Created note ${note.id} for ${note.customer}: ${note.title} [${note.tag}]. It is also readable as the resource ${noteUri(note.id)}.`,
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
        "Delete one account note by its UUID. Use this only when the user explicitly asks to remove a note. This permanently deletes the note and its note://{id} resource; list_notes can confirm it is gone.",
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
      let note: Note | null = null;
      try {
        note = await readNote(notes, id);
        if (!note) {
          return noteNotFound(id);
        }

        await notes.delete(noteKey(id));
      } catch {
        return storageError("delete the note");
      }

      // The note's resource is gone from the list; tell subscribed clients.
      announceResourceListChanged();

      return {
        content: [
          {
            type: "text",
            text: `Deleted note ${note.id} (${note.title}) for ${note.customer}. Its resource ${noteUri(note.id)} no longer exists.`,
          },
        ],
        structuredContent: { deleted: true, note },
      };
    },
  );

  server.registerResource(
    "note",
    new ResourceTemplate(noteUri("{id}"), {
      // resources/list: enumerate every stored note under this template.
      list: async () => {
        try {
          const allNotes = await readAllNotes(notes);
          return {
            resources: allNotes
              .slice(0, RESOURCE_LIST_LIMIT_MAX)
              .map((note) => noteToResource(note)),
          };
        } catch {
          return { resources: [] };
        }
      },
      // Autocomplete for the {id} variable, so clients can suggest note IDs.
      complete: {
        id: async () => {
          try {
            const allNotes = await readAllNotes(notes);
            return allNotes.map((note) => note.id);
          } catch {
            return [];
          }
        },
      },
    }),
    {
      title: "Account note",
      description:
        "One Stockroom account note, addressed by its UUID. Read with resources/read using the URI note://{id}; list every note with resources/list.",
      mimeType: "text/plain",
    },
    async (uri, variables) => {
      const id = String(variables.id ?? "");
      const parsedId = z.uuid().safeParse(id);
      if (!parsedId.success) {
        throw new ResourceNotFoundError(
          uri.href,
          `Not a note ID: ${id}. Note URIs look like note://<uuid>.`,
        );
      }

      let note: Note | null;
      try {
        note = await readNote(notes, id);
      } catch {
        throw new ResourceNotFoundError(
          uri.href,
          `Could not read note ${id} from storage. Try again in a moment.`,
        );
      }

      if (!note) {
        throw new ResourceNotFoundError(
          uri.href,
          `Note ${id} was not found. Use resources/list to find a valid note.`,
        );
      }

      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "text/plain",
            text: formatNote(note),
          },
        ],
      };
    },
  );

  server.registerPrompt(
    "summarize_notes",
    {
      title: "Summarize account notes",
      description:
        "A ready-made request that summarizes the account notes, optionally limited to one tag (sales, support, billing or other). The user picks this prompt; the model then gathers the notes itself.",
      argsSchema: z.object({
        tag: NoteTag.optional().describe(
          "Optional tag to limit the summary: sales, support, billing or other. Leave it out to summarize all notes.",
        ),
      }),
    },
    ({ tag }) => {
      const scope = tag ? `the ${tag} account notes` : "the account notes";
      const filterHint = tag
        ? `Call the list_notes tool with tag: "${tag}" so only those notes are returned.`
        : "Call the list_notes tool with a limit of 50 so all notes are returned.";

      return {
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text: [
                `Summarize ${scope} from this MCP server.`,
                "",
                "How to gather the notes:",
                `1. ${filterHint} Each note in the result already includes its full body.`,
                "2. If you need to re-read or verify a single note, use its UUID: either call the get_note tool, or read its note://{id} resource with resources/read. resources/list shows every available note resource.",
                "",
                "What to produce:",
                "- a short executive summary (2-4 sentences) of what is happening across the notes;",
                "- recurring themes or repeated customer asks;",
                "- anything per-customer that stands out (risks, follow-ups, deadlines);",
                "- a short 'needs follow-up' list, most urgent first.",
                "",
                `Cite each point with the note's UUID. If there are no notes${tag ? ` tagged ${tag}` : ""}, say so plainly instead of inventing content.`,
              ].join("\n"),
            },
          },
        ],
      };
    },
  );

  return server;
}

const handler: StatelessMcpHandler = createMcpHandler(() => createServer(), {
  route: "/mcp",
});

notifyResourcesChanged = () => handler.notify.resourcesChanged();

export default {
  fetch: handler.fetch,
};
