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

  await reporter.checkAsync("tools/list exposes exactly greet and get_time", async () => {
    const tools = await listTools(baseUrl);
    assertEqual(tools, ["get_time", "greet"], "tool list");
  });

  await reporter.checkAsync("greet returns a greeting for the requested name", async () => {
    const result = await callTool(baseUrl, "greet", { name: "Ada" });
    assert(toolText(result).includes("Ada"), "greeting should mention Ada");
    assert(result.structuredContent?.greeting?.includes("Ada"), "structured greeting should mention Ada");
  });

  await reporter.checkAsync("five concurrent greetings keep their own name", async () => {
    const names = ["Ada", "Grace", "Alan", "Edsger", "Barbara"];
    const results = await Promise.all(names.map((name) => callTool(baseUrl, "greet", { name })));
    results.forEach((result, index) => {
      assert(
        toolText(result).includes(names[index]),
        `greeting ${index} should mention ${names[index]}`,
      );
    });
  });

  await reporter.checkAsync("get_time answers with an IANA time zone", async () => {
    const result = await callTool(baseUrl, "get_time", { timezone: "Europe/London" });
    assert(toolText(result).includes("Europe/London"), "time should mention the zone");
    assert(result.isError === undefined, "valid zone should not be an error");
  });

  await reporter.checkAsync("get_time rejects an unknown time zone", async () => {
    const result = await callTool(baseUrl, "get_time", { timezone: "Mars/Olympus" });
    assert(result.isError === true, "invalid zone should set isError");
    assert(toolText(result).includes("Unknown time zone"), "error should explain the zone");
  });

  await reporter.checkAsync("a missing required argument is a validation error", async () => {
    const result = await callTool(baseUrl, "greet", {});
    assert(result.isError === true, "missing name should set isError");
  });

  return reporter.finish();
}
