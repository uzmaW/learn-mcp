import { describe, expect, it } from "vitest";

import { callTool, listTools } from "./helpers";

describe("step 11: Durable Objects", () => {
  it("publishes the draft tools", async () => {
    const tools = await listTools();
    expect(tools).toContain("create_draft_order");
    expect(tools).toContain("get_draft_order");
    expect(tools).toContain("clear_draft_order");
  });

  it("keeps a draft between calls", async () => {
    const saved = await callTool("create_draft_order", {
      customer: "Initech",
      lines: [{ product: "Crate", quantity: 1, unitCents: 250 }],
    });
    expect(saved.isError).toBeUndefined();

    const draft = await callTool("get_draft_order", {});
    const data = draft.structuredContent?.draft as { customer: string; lines: unknown[] };
    expect(data.customer).toBe("Initech");
    expect(data.lines).toHaveLength(1);
  });

  it("keeps drafts apart per user", async () => {
    const draft = await callTool(
      "get_draft_order",
      {},
      { company: "acme", user: "bob" },
    );
    expect(draft.structuredContent?.draft ?? null).toBeNull();
  });

  it("clears the draft", async () => {
    await callTool("clear_draft_order", {});
    const draft = await callTool("get_draft_order", {});
    expect(draft.structuredContent?.draft ?? null).toBeNull();
  });
});
