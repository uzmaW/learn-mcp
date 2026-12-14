import {
  assert,
  assertEqual,
  callTool,
  createReporter,
  listTools,
  toolText,
} from "./harness.mjs";

export async function run(baseUrl) {
  const reporter = createReporter();

  await reporter.checkAsync("tools/list exposes the four note tools", async () => {
    const tools = await listTools(baseUrl);
    assertEqual(
      tools,
      ["create_note", "delete_note", "get_note", "list_notes"],
      "tool list",
    );
  });

  let noteId = "";

  await reporter.checkAsync("create_note stores a note and returns its id", async () => {
    const result = await callTool(baseUrl, "create_note", {
      customer: "Karachi Foods",
      title: "Price list request",
      body: "Asked for the spring price list.",
      tag: "sales",
    });
    assert(result.isError === undefined, "create_note should not error");
    noteId = result.structuredContent?.note?.id ?? "";
    assert(noteId.length > 0, "create_note should return the new note id");
    assert(toolText(result).includes("Karachi Foods"), "text should mention the customer");
  });

  await reporter.checkAsync("list_notes returns the created note", async () => {
    const result = await callTool(baseUrl, "list_notes", { limit: 10 });
    const notes = result.structuredContent?.notes ?? [];
    assert(
      notes.some((note) => note.id === noteId),
      "the created note should be listed",
    );
  });

  await reporter.checkAsync("list_notes filters by tag", async () => {
    const result = await callTool(baseUrl, "list_notes", { tag: "billing" });
    const notes = result.structuredContent?.notes ?? [];
    assert(
      notes.every((note) => note.tag === "billing"),
      "only billing notes should come back",
    );
  });

  await reporter.checkAsync("get_note returns the full note body", async () => {
    const result = await callTool(baseUrl, "get_note", { id: noteId });
    assert(
      result.structuredContent?.note?.body?.includes("spring price list"),
      "the note body should come back",
    );
  });

  await reporter.checkAsync("get_note reports a missing note as an error", async () => {
    const result = await callTool(baseUrl, "get_note", {
      id: "00000000-0000-4000-8000-000000000000",
    });
    assert(result.isError === true, "a missing note should set isError");
  });

  await reporter.checkAsync("delete_note removes the note", async () => {
    const result = await callTool(baseUrl, "delete_note", { id: noteId });
    assert(result.isError === undefined, "delete_note should not error");
    const listed = await callTool(baseUrl, "list_notes", { limit: 50 });
    const notes = listed.structuredContent?.notes ?? [];
    assert(
      !notes.some((note) => note.id === noteId),
      "the deleted note should be gone",
    );
  });

  await reporter.checkAsync("an invalid UUID is a validation error", async () => {
    const result = await callTool(baseUrl, "get_note", { id: "not-a-uuid" });
    assert(result.isError === true, "an invalid id should set isError");
  });

  return reporter.finish();
}
