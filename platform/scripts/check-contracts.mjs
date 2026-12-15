#!/usr/bin/env node
import { driftedTargets } from "./sync-contracts.mjs";

const drifted = driftedTargets();
if (drifted.length > 0) {
  console.error("The contract copies drifted from packages/contracts/src/index.ts:");
  for (const target of drifted) console.error(`- ${target}`);
  console.error("Run: node platform/scripts/sync-contracts.mjs");
  process.exit(1);
}
console.log("Contract copies are in sync.");
