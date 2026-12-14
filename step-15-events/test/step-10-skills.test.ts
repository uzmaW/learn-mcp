import { describe, expect, it } from "vitest";

import { callTool, listTools } from "./helpers";

describe("step 10: skills", () => {
  it("publishes the skill tools", async () => {
    const tools = await listTools();
    expect(tools).toContain("list_skills");
    expect(tools).toContain("update_company_playbook");
  });

  it("lists the shared playbook and the company skill", async () => {
    const result = await callTool("list_skills", {});
    expect(result.isError).toBeUndefined();
    const skills = (result.structuredContent?.skills ?? []) as Array<{
      uri: string;
      name: string;
    }>;
    expect(skills.length).toBeGreaterThanOrEqual(2);
    expect(skills.some((skill) => skill.uri.startsWith("skill://"))).toBe(true);
  });

  it("lets admins update the company playbook", async () => {
    const updated = await callTool("update_company_playbook", {
      salesTargetCents: 500000,
    });
    expect(updated.isError).toBeUndefined();
    const settings = updated.structuredContent?.settings as { version: number };
    expect(settings.version).toBeGreaterThan(1);
  });

  it("refuses playbook updates from members", async () => {
    const result = await callTool(
      "update_company_playbook",
      { salesTargetCents: 1 },
      { role: "member" },
    );
    expect(result.isError).toBe(true);
  });
});
