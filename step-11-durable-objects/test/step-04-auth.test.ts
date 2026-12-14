import { describe, expect, it } from "vitest";

import { api, callTool, listTools } from "./helpers";

describe("step 04: authorization", () => {
  it("publishes the identity and note tools", async () => {
    const tools = await listTools();
    expect(tools).toContain("whoami");
    expect(tools).toContain("list_companies");
    expect(tools).toContain("list_company_members");
    expect(tools).toContain("create_note");
  });

  it("answers whoami with the signed-in company", async () => {
    const result = await callTool("whoami");
    expect(result.structuredContent?.companyId).toBe("acme");
    expect(result.structuredContent?.role).toBe("owner");
  });

  it("signs a new user up and returns a session token", async () => {
    const response = await api("/api/auth/sign-up", {
      method: "POST",
      body: JSON.stringify({
        email: `unit-${Date.now()}@example.test`,
        password: "correct horse battery",
        name: "Unit Owner",
      }),
    });
    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      token?: string;
      company?: { id?: string };
    };
    expect(body.token?.length).toBeGreaterThan(20);
    expect(body.company?.id).toBeTruthy();
  });

  it("refuses an unauthenticated MCP call", async () => {
    const response = await api("/mcp", {
      method: "POST",
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    expect(response.status).toBe(401);
  });

  it("publishes protected resource metadata", async () => {
    const response = await api("/.well-known/oauth-protected-resource");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { scopes_supported?: string[] };
    expect(body.scopes_supported).toContain("mcp:tools");
  });

  it("keeps members out of the member list", async () => {
    const result = await callTool("list_company_members", {}, { role: "member" });
    expect(result.isError).toBe(true);
  });

  it("stores a note for the signed-in user", async () => {
    const created = await callTool("create_note", {
      customer: "Acme",
      title: "Check in",
      body: "Called on Monday",
      tag: "sales",
    });
    expect(created.isError).toBeUndefined();
    const noteId = created.structuredContent?.note?.id as string;
    expect(noteId).toBeTruthy();

    const listed = await callTool("list_notes", {});
    const notes = (listed.structuredContent?.notes ?? []) as Array<{ id: string }>;
    expect(notes.some((note) => note.id === noteId)).toBe(true);

    const removed = await callTool("delete_note", { id: noteId });
    expect(removed.isError).toBeUndefined();
  });
});
