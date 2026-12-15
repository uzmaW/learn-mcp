import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          UPSTREAM_URL: "http://127.0.0.1:8821/mcp",
          OAUTH_ISSUER: "http://127.0.0.1:8840",
          OAUTH_AUDIENCE: "http://127.0.0.1:8840",
          ALLOWED_ORIGINS: "http://127.0.0.1:8830",
          RATE_LIMIT_PER_MINUTE: "120",
        },
      },
    }),
  ],
  test: {
    include: ["test/**/*.test.ts"],
  },
});
