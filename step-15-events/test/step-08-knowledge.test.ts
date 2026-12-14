import { describe, expect, it } from "vitest";

import { callTool, listTools } from "./helpers";

describe("step 08: semantic search", () => {
  it("publishes the knowledge tools", async () => {
    const tools = await listTools();
    expect(tools).toContain("ingest_documents");
    expect(tools).toContain("semantic_search");
    expect(tools).toContain("list_knowledge_documents");
  });

  it("ingests a document and finds it again", async () => {
    const ingested = await callTool("ingest_documents", {
      title: "Refunds",
      text: "Refunds are accepted within 30 days of delivery.",
    });
    expect(ingested.isError).toBeUndefined();

    const found = await callTool("semantic_search", {
      query: "refunds delivery",
      minScore: 0.3,
    });
    expect(found.isError).toBeUndefined();
    const results = (found.structuredContent?.results ?? []) as Array<{
      title: string;
      score: number;
    }>;
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].score).toBeGreaterThan(0);
  });

  it("abstains when nothing is close enough", async () => {
    const found = await callTool("semantic_search", {
      query: "quantum chromodynamics calibration",
      minScore: 0.95,
    });
    expect(found.isError).toBeUndefined();
    expect(found.structuredContent?.abstained).toBe(true);
  });

  it("lists the stored documents", async () => {
    const listed = await callTool("list_knowledge_documents", {});
    expect(listed.isError).toBeUndefined();
    const documents = (listed.structuredContent?.documents ?? []) as Array<{
      title: string;
    }>;
    expect(documents.some((document) => document.title === "Refunds")).toBe(true);
  });
});
