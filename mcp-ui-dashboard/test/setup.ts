import { env } from "cloudflare:workers";
import { beforeAll } from "vitest";

beforeAll(async () => {
  void env;
});
