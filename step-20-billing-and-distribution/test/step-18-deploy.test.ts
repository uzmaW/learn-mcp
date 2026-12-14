import { describe, expect, it } from "vitest";

import wranglerConfig from "../wrangler.jsonc?raw";
import packageJson from "../package.json?raw";

function parseJsonc(raw: string): Record<string, any> {
  return JSON.parse(raw.replace(/,\s*([}\]])/g, "$1")) as Record<string, any>;
}

describe("step 18: deploy configuration", () => {
  it("ships a wrangler configuration for the worker", () => {
    const config = parseJsonc(wranglerConfig) as {
      name: string;
      main: string;
      d1_databases?: Array<{ binding: string }>;
    };
    expect(config.name).toBeTruthy();
    expect(config.main).toBe("src/index.ts");
    expect(config.d1_databases?.[0]?.binding).toBe("DB");
  });

  it("keeps the deploy scripts in package.json", () => {
    const pkg = parseJsonc(packageJson) as { scripts?: Record<string, string> };
    expect(pkg.scripts?.deploy).toContain("wrangler deploy");
    expect(pkg.scripts?.["db:migrate:remote"]).toContain("--remote");
  });

  it("keeps observability enabled", () => {
    const config = parseJsonc(wranglerConfig) as {
      observability?: { enabled?: boolean };
    };
    expect(config.observability?.enabled).toBe(true);
  });
});
