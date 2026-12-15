#!/usr/bin/env node
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const platformRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const canonicalPath = join(platformRoot, "packages/contracts/src/index.ts");

export const TARGETS = [
  "services/auth-server/src/contracts.ts",
  "services/edge-gateway/src/contracts.ts",
  "services/stockroom-mcp/src/contracts.ts",
  "clients/claw-client/src/contracts.ts",
];

export function contractPaths() {
  return {
    canonical: canonicalPath,
    targets: TARGETS.map((target) => join(platformRoot, target)),
  };
}

export function driftedTargets() {
  const { canonical, targets } = contractPaths();
  const canonicalSource = readFileSync(canonical, "utf8");
  return targets.filter((target) => {
    try {
      return readFileSync(target, "utf8") !== canonicalSource;
    } catch {
      return true;
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { canonical, targets } = contractPaths();
  for (const target of targets) {
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(canonical, target);
    console.log(`synced ${target}`);
  }
}
