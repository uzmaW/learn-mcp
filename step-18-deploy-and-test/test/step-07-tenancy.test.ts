import { describe, expect, it } from "vitest";

import { callTool } from "./helpers";

describe("step 07: multi-tenancy", () => {
  it("never mixes data between companies", async () => {
    await callTool("create_order", {
      customer: "Acme Customer",
      lines: [{ product: "Crate", quantity: 1, unitCents: 500 }],
    });

    const other = await callTool(
      "list_orders",
      { limit: 20 },
      { company: "other-company", user: "mallory" },
    );
    const orders = (other.structuredContent?.orders ?? []) as unknown[];
    expect(orders).toHaveLength(0);
  });

  it("scopes notes to the company as well", async () => {
    await callTool("create_note", {
      customer: "Acme",
      title: "Private",
      body: "Only for acme",
      tag: "sales",
    });

    const other = await callTool("list_notes", {}, { company: "other-company" });
    const notes = (other.structuredContent?.notes ?? []) as unknown[];
    expect(notes).toHaveLength(0);
  });

  it("resolves the role from the membership table", async () => {
    const result = await callTool("whoami", {}, { role: "member" });
    expect(result.structuredContent?.companyId).toBe("acme");
  });
});
