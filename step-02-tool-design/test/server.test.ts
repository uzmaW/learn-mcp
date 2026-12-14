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

  if (name !== undefined) {
    headers["Mcp-Name"] = name;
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
      .filter(Boolean);

    return JSON.parse(data[data.length - 1] ?? "{}") as RpcResponse;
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

describe("learn-mcp-step-02 notes tools", () => {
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
