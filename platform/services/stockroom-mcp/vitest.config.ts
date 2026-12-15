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
          SERVICE_TOKEN: "service-test-token",
          INTERNAL_COMPANY_ID: "internal-service",
          AUTH_AUDIENCE: "http://localhost/mcp",
          OAUTH_ISSUER: "http://127.0.0.1:8840",
          OAUTH_AUDIENCE: "http://127.0.0.1:8840",
          ALLOWED_ORIGINS: "http://127.0.0.1:8830",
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
