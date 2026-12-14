import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import worker from "../src/index";

const PROTOCOL_VERSION = "2026-07-28";
const NOTE_PREFIX = "note:";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface StructuredNote {
  id: string;
  customer: string;
  title: string;
  body: string;
  tag: string;
  createdAt: string;
}

interface StructuredContent {
  note?: StructuredNote;
  notes?: StructuredNote[];
  count?: number;
  total?: number;
  deleted?: boolean;
}

interface ToolInfo {
  name: string;
  description?: string;
  annotations?: Record<string, boolean>;
  inputSchema?: {
    properties?: Record<string, unknown>;
    required?: string[];
  };
  outputSchema?: {
    properties?: Record<string, unknown>;
    required?: string[];
  };
}

interface RpcResult {
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: StructuredContent;
  isError?: boolean;
  tools?: ToolInfo[];
  resources?: Array<{
    uri: string;
    name: string;
    title?: string;
    description?: string;
    mimeType?: string;
  }>;
  resourceTemplates?: Array<{
    uriTemplate: string;
    name: string;
    title?: string;
    description?: string;
    mimeType?: string;
  }>;
  prompts?: Array<{
    name: string;
    title?: string;
    description?: string;
    arguments?: Array<{ name: string; required?: boolean }>;
  }>;
  messages?: Array<{
    role: string;
    content: { type: string; text?: string };
  }>;
  contents?: Array<{
    uri: string;
    mimeType?: string;
    text?: string;
  }>;
}

interface RpcResponse {
  jsonrpc?: string;
  id?: number;
  result?: RpcResult;
  error?: { code: number; message: string };
}

function rpc(
  id: number,
  method: string,
  params: Record<string, unknown>,
  name?: string,
): Promise<Response> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": PROTOCOL_VERSION,
    "Mcp-Method": method,
    Host: "localhost",
  };

  // The modern envelope requires an Mcp-Name header that mirrors
  // params.name (tools/call, prompts/get) or params.uri (resources/read).
  const headerName = (params.name ?? params.uri ?? name) as string | undefined;

  if (headerName !== undefined) {
    headers["Mcp-Name"] = headerName;
  }

  return worker.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method,
        params: {
          ...params,
          _meta: {
            "io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
            "io.modelcontextprotocol/clientInfo": {
              name: "vitest",
              version: "0.0.0",
            },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      }),
    }),
  );
}

function callTool(
  id: number,
  name: string,
  args: Record<string, unknown>,
): Promise<Response> {
  return rpc(id, "tools/call", { name, arguments: args }, name);
}

async function readResponse(response: Response): Promise<RpcResponse> {
  const text = await response.text();
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("text/event-stream")) {
    const data = text
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice("data:".length).trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line) as RpcResponse);

    // A response may stream notifications (e.g. resources/list_changed)
    // before or after the result; the result is the message with an id.
    const result = data.find((message) => message.id !== undefined);
    return result ?? data[data.length - 1] ?? {};
  }

  return JSON.parse(text) as RpcResponse;
}

function firstText(body: RpcResponse): string {
  return (
    body.result?.content?.find((item) => item.type === "text")?.text ?? ""
  );
}

async function clearNotes(): Promise<void> {
  const page = await env.NOTES.list({ prefix: NOTE_PREFIX });
  await Promise.all(page.keys.map((key) => env.NOTES.delete(key.name)));
}

async function createNote(
  id: number,
  overrides: Partial<Omit<StructuredNote, "id" | "createdAt">> = {},
): Promise<StructuredNote> {
  const response = await callTool(id, "create_note", {
    customer: "Karachi Foods",
    title: "Price list request",
    body: "Called Ali at Karachi Foods; wants a price list on Friday.",
    tag: "sales",
    ...overrides,
  });
  const body = await readResponse(response);

  expect(body.error).toBeUndefined();
  expect(body.result?.isError).toBeUndefined();
  expect(body.result?.structuredContent?.note).toBeDefined();

  return body.result?.structuredContent?.note as StructuredNote;
}

beforeEach(async () => {
  await clearNotes();
});

describe("learn-mcp-step-03 notes tools", () => {
  it("lists the four notes tools with descriptions, schemas and annotations", async () => {
    const response = await rpc(1, "tools/list", {});
    expect(response.status).toBe(200);

    const body = await readResponse(response);
    expect(body.error).toBeUndefined();

    const tools = body.result?.tools ?? [];
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "create_note",
      "delete_note",
      "get_note",
      "list_notes",
    ]);

    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    expect(byName.get("list_notes")?.annotations?.readOnlyHint).toBe(true);
    expect(byName.get("get_note")?.annotations?.readOnlyHint).toBe(true);
    expect(byName.get("delete_note")?.annotations?.destructiveHint).toBe(true);
    expect(byName.get("create_note")?.annotations?.destructiveHint).toBe(false);
    expect(byName.get("create_note")?.description).toContain("customer interaction");
    expect(byName.get("create_note")?.inputSchema?.required).toEqual(
      expect.arrayContaining(["customer", "title", "body"]),
    );
    expect(byName.get("list_notes")?.outputSchema?.properties).toHaveProperty(
      "notes",
    );
  });

  it("creates a note, defaults its tag and fetches the full note", async () => {
    const created = await createNote(2, { tag: undefined });

    expect(created.id).toMatch(UUID_PATTERN);
    expect(created.tag).toBe("other");
    expect(created.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const body = await readResponse(
      await callTool(3, "get_note", { id: created.id }),
    );

    expect(body.error).toBeUndefined();
    expect(body.result?.structuredContent?.note).toEqual(created);
    expect(firstText(body)).toContain("Called Ali at Karachi Foods");
  });

  it("lists notes newest first, filters by tag and respects the limit", async () => {
    const first = await createNote(10, { title: "First note", tag: "sales" });
    await new Promise((resolve) => setTimeout(resolve, 10));
    const second = await createNote(11, { title: "Second note", tag: "support" });
    await new Promise((resolve) => setTimeout(resolve, 10));
    const third = await createNote(12, { title: "Third note", tag: "sales" });

    const sales = await readResponse(
      await callTool(13, "list_notes", { tag: "sales", limit: 50 }),
    );
    const salesNotes = sales.result?.structuredContent?.notes as StructuredNote[];

    expect(salesNotes.map((note) => note.id)).toEqual([third.id, first.id]);
    expect(sales.result?.structuredContent?.count).toBe(2);
    expect(sales.result?.structuredContent?.total).toBe(2);

    const limited = await readResponse(
      await callTool(14, "list_notes", { limit: 1 }),
    );
    const limitedNotes = limited.result
      ?.structuredContent?.notes as StructuredNote[];

    expect(limitedNotes).toHaveLength(1);
    expect(limitedNotes[0]?.id).toBe(third.id);
    expect(limited.result?.structuredContent?.count).toBe(1);
    expect(limited.result?.structuredContent?.total).toBe(3);
    expect(firstText(limited)).toContain("Showing 1 of 3 notes");

    const empty = await readResponse(
      await callTool(15, "list_notes", { tag: "billing" }),
    );
    expect(empty.result?.structuredContent?.count).toBe(0);
    expect(empty.result?.structuredContent?.total).toBe(0);
    expect(firstText(empty)).toContain("No notes found with tag billing");
  });

  it("deletes a note and returns a recoverable error when it is missing", async () => {
    const created = await createNote(20);

    const deleted = await readResponse(
      await callTool(21, "delete_note", { id: created.id }),
    );
    expect(deleted.result?.structuredContent?.deleted).toBe(true);
    expect(deleted.result?.structuredContent?.note?.id).toBe(created.id);
    expect(firstText(deleted)).toContain("Deleted note");

    const missing = await readResponse(
      await callTool(22, "get_note", { id: created.id }),
    );
    expect(missing.result?.isError).toBe(true);
    expect(firstText(missing)).toContain("not found");
    expect(firstText(missing)).toContain("list_notes");

    const deletedAgain = await readResponse(
      await callTool(23, "delete_note", { id: created.id }),
    );
    expect(deletedAgain.result?.isError).toBe(true);
    expect(firstText(deletedAgain)).toContain("not found");
  });

  it("returns a tool error instead of throwing for invalid input", async () => {
    const response = await callTool(30, "create_note", {
      customer: "Karachi Foods",
      title: "Missing body",
      tag: "urgent",
    });
    const body = await readResponse(response);

    const failed = body.error !== undefined || body.result?.isError === true;
    expect(failed).toBe(true);

    const message = body.error?.message ?? firstText(body);
    expect(message.length).toBeGreaterThan(0);
  });

  it("keeps all 20 concurrent creates in KV without cross-request state", async () => {
    const inputs = Array.from({ length: 20 }, (_, index) => ({
      customer: `Customer ${index}`,
      title: `Concurrent note ${index}`,
      body: `Body for concurrent note ${index}`,
      tag: index % 2 === 0 ? "sales" : "support",
    }));

    const responses = await Promise.all(
      inputs.map((input, index) => callTool(100 + index, "create_note", input)),
    );
    const bodies = await Promise.all(responses.map(readResponse));
    const created = bodies.map(
      (body) => body.result?.structuredContent?.note as StructuredNote,
    );

    expect(new Set(created.map((note) => note.id)).size).toBe(20);

    for (const [index, note] of created.entries()) {
      expect(note.title).toBe(`Concurrent note ${index}`);
      expect(note.body).toBe(`Body for concurrent note ${index}`);
    }

    const listed = await readResponse(
      await callTool(200, "list_notes", { limit: 50 }),
    );
    expect(listed.result?.structuredContent?.count).toBe(20);
    expect(listed.result?.structuredContent?.total).toBe(20);
    expect(
      (listed.result?.structuredContent?.notes as StructuredNote[]).map(
        (note) => note.title,
      ).sort(),
    ).toEqual(inputs.map((input) => input.title).sort());
  });
});

describe("learn-mcp-step-03 resources", () => {
  it("lists every note as a note://{id} resource", async () => {
    const first = await createNote(300, { title: "Sales visit", tag: "sales" });
    await new Promise((resolve) => setTimeout(resolve, 10));
    const second = await createNote(301, { title: "Billing query", tag: "billing" });

    const listed = await readResponse(await rpc(302, "resources/list", {}));
    expect(listed.error).toBeUndefined();

    const resources = listed.result?.resources ?? [];
    const uris = resources.map((resource) => resource.uri).sort();
    expect(uris).toEqual([`note://${first.id}`, `note://${second.id}`].sort());

    const firstResource = resources.find(
      (resource) => resource.uri === `note://${first.id}`,
    );
    expect(firstResource?.name).toBe(`note-${first.id}`);
    expect(firstResource?.title).toContain("Karachi Foods");
    expect(firstResource?.mimeType).toBe("text/plain");
  });

  it("exposes the note://{id} resource template", async () => {
    const listed = await readResponse(
      await rpc(303, "resources/templates/list", {}),
    );
    expect(listed.error).toBeUndefined();

    const templates = listed.result?.resourceTemplates ?? [];
    expect(templates).toHaveLength(1);
    expect(templates[0]?.uriTemplate).toBe("note://{id}");
    expect(templates[0]?.name).toBe("note");
    expect(templates[0]?.mimeType).toBe("text/plain");
  });

  it("reads a note resource by URI and errors on unknown notes", async () => {
    const created = await createNote(
      310,
      { title: "Read me", body: "Resource body for the read test." },
    );

    const read = await readResponse(
      await rpc(311, "resources/read", { uri: `note://${created.id}` }),
    );
    expect(read.error).toBeUndefined();

    const contents = read.result?.contents as
      | Array<{ uri: string; mimeType?: string; text?: string }>
      | undefined;
    expect(contents).toHaveLength(1);
    expect(contents?.[0]?.uri).toBe(`note://${created.id}`);
    expect(contents?.[0]?.mimeType).toBe("text/plain");
    expect(contents?.[0]?.text).toContain("Resource body for the read test.");
    expect(contents?.[0]?.text).toContain(created.customer);

    const missing = await readResponse(
      await rpc(312, "resources/read", {
        uri: "note://00000000-0000-4000-8000-000000000000",
      }),
    );
    expect(missing.error !== undefined || missing.result?.contents === undefined)
      .toBe(true);
  });
});

describe("learn-mcp-step-03 prompts", () => {
  it("lists the summarize_notes prompt with an optional tag argument", async () => {
    const listed = await readResponse(await rpc(320, "prompts/list", {}));
    expect(listed.error).toBeUndefined();

    const prompts = listed.result?.prompts ?? [];
    expect(prompts.map((prompt) => prompt.name)).toContain("summarize_notes");

    const prompt = prompts.find((item) => item.name === "summarize_notes");
    expect(prompt?.title).toBe("Summarize account notes");
    expect(prompt?.description).toContain("summarize");

    const arguments_ = prompt?.arguments ?? [];
    expect(arguments_.map((argument) => argument.name)).toEqual(["tag"]);
    expect(arguments_.every((argument) => !argument.required)).toBe(true);
  });

  it("returns the prompt template with and without a tag", async () => {
    const all = await readResponse(
      await rpc(321, "prompts/get", { name: "summarize_notes" }),
    );
    expect(all.error).toBeUndefined();

    expect(all.result?.messages).toHaveLength(1);
    expect(all.result?.messages?.[0]?.role).toBe("user");
    const allText = all.result?.messages?.[0]?.content.text ?? "";
    expect(allText).toContain("account notes");
    expect(allText).toContain("list_notes");
    expect(allText).toContain("resources/read");
    expect(allText).toContain("note://{id}");
    expect(allText).not.toContain('tag: "sales"');

    const tagged = await readResponse(
      await rpc(322, "prompts/get", {
        name: "summarize_notes",
        arguments: { tag: "sales" },
      }),
    );
    expect(tagged.error).toBeUndefined();

    const taggedText = tagged.result?.messages?.[0]?.content.text ?? "";
    expect(taggedText).toContain('tag: "sales"');
    expect(taggedText).toContain("list_notes");
  });
});
