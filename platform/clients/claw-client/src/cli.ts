import { ClawMcpClient, fetchClientCredentialsToken } from "./index.ts";

interface CliOptions {
  url: string;
  issuer?: string;
  clientId?: string;
  clientSecret?: string;
  tool?: string;
  args: Record<string, unknown>;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    url: process.env.MCP_URL ?? "http://127.0.0.1:8850/mcp",
    issuer: process.env.OAUTH_ISSUER,
    clientId: process.env.OAUTH_CLIENT_ID,
    clientSecret: process.env.OAUTH_CLIENT_SECRET,
    args: {},
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = argv[index + 1];
    switch (argument) {
      case "--url":
        options.url = value ?? options.url;
        index += 1;
        break;
      case "--issuer":
        options.issuer = value;
        index += 1;
        break;
      case "--client-id":
        options.clientId = value;
        index += 1;
        break;
      case "--client-secret":
        options.clientSecret = value;
        index += 1;
        break;
      case "--tool":
        options.tool = value;
        index += 1;
        break;
      case "--args":
        options.args = JSON.parse(value ?? "{}");
        index += 1;
        break;
      default:
        break;
    }
  }
  return options;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  let token = process.env.MCP_TOKEN;
  if (!token && options.issuer && options.clientId && options.clientSecret) {
    token = await fetchClientCredentialsToken({
      issuer: options.issuer,
      clientId: options.clientId,
      clientSecret: options.clientSecret,
    });
  }

  const client = new ClawMcpClient({ url: options.url, token });
  if (options.tool) {
    const result = await client.callTool(options.tool, options.args);
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  const tools = await client.listTools();
  console.log(JSON.stringify({ tools: tools.map((tool) => tool.name) }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
