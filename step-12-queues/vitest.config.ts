import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const migrations = await readD1Migrations("./migrations");

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          DEV_TOKEN: "test-token",
          AUTH_AUDIENCE: "http://localhost/mcp",
          INTERNAL_TOKEN: "internal-test-token",
          CHECKOUT_BASE_URL: "https://checkout.stripe.test",
          KNOWLEDGE_ROOT: "./knowledge",
          TEST_MIGRATIONS: migrations,
        },
      },
    }),
  ],
  test: {
    setupFiles: ["./test/setup.ts"],
    include: ["test/**/*.test.ts"],
  },
});
