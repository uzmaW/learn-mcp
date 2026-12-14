import {
  assert,
  assertEqual,
  callTool,
  createReporter,
  listTools,
  rpc,
  toolText,
} from "./harness.mjs";

export async function run(baseUrl) {
  const reporter = createReporter();

  await reporter.checkAsync("tools/list still exposes the four note tools", async () => {
    const tools = await listTools(baseUrl);
    assertEqual(
      tools,
      ["create_note", "delete_note", "get_note", "list_notes"],
      "tool list",
    );
  });

  let noteId = "";

  await reporter.checkAsync("create_note stores a note for the resource read", async () => {
    const result = await callTool(baseUrl, "create_note", {
      customer: "Lahore Retail",
      title: "Delivery delay",
      body: "Delivery slipped by two days.",
      tag: "support",
    });
    noteId = result.structuredContent?.note?.id ?? "";
    assert(noteId.length > 0, "create_note should return the new note id");
  });

  await reporter.checkAsync("resources/list enumerates note resources", async () => {
    const { body } = await rpc(baseUrl, "resources/list", {});
    if (body.error) throw new Error(`resources/list failed: ${JSON.stringify(body.error)}`);
    const resources = body.result?.resources ?? [];
    assert(resources.length > 0, "resources/list should return the stored notes");
    assert(
      resources.some((resource) => resource.uri === `note://${noteId}`),
      "the created note should appear as a resource",
    );
  });

  await reporter.checkAsync("resources/read returns the note body", async () => {
    const { body } = await rpc(baseUrl, "resources/read", { uri: `note://${noteId}` });
    if (body.error) throw new Error(`resources/read failed: ${JSON.stringify(body.error)}`);
    const contents = body.result?.contents ?? [];
    assert(contents.length > 0, "resources/read should return content");
    assert(
      String(contents[0].text ?? "").includes("Delivery slipped"),
      "the note body should be in the resource",
    );
  });

  await reporter.checkAsync("resources/read reports an unknown note", async () => {
    const { body } = await rpc(baseUrl, "resources/read", {
      uri: "note://00000000-0000-4000-8000-000000000000",
    });
    assert(Boolean(body.error), "an unknown note should be an error");
  });

  await reporter.checkAsync("prompts/list exposes summarize_notes", async () => {
    const { body } = await rpc(baseUrl, "prompts/list", {});
    if (body.error) throw new Error(`prompts/list failed: ${JSON.stringify(body.error)}`);
    const prompts = body.result?.prompts ?? [];
    assert(
      prompts.some((prompt) => prompt.name === "summarize_notes"),
      "summarize_notes should be listed",
    );
  });

  await reporter.checkAsync("prompts/get returns the summary instructions", async () => {
    const { body } = await rpc(baseUrl, "prompts/get", {
      name: "summarize_notes",
      arguments: { tag: "support" },
    });
    if (body.error) throw new Error(`prompts/get failed: ${JSON.stringify(body.error)}`);
    const messages = body.result?.messages ?? [];
    assert(messages.length > 0, "prompts/get should return a message");
    assert(
      String(messages[0].content?.text ?? "").includes("support"),
      "the prompt text should honour the tag argument",
    );
  });

  await reporter.checkAsync("delete_note still removes the note", async () => {
    const result = await callTool(baseUrl, "delete_note", { id: noteId });
    assert(result.isError === undefined, "delete_note should not error");
    assert(toolText(result).includes("Deleted note"), "delete_note should confirm");
  });

  return reporter.finish();
}
