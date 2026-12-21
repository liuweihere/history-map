#!/usr/bin/env node
/**
 * Thin CLI adapter for Knowledge Compiler story verification.
 * Usage: node scripts/verify-story-export.mjs <story_id> [--strict]
 */
import { verifyStory } from "./knowledge-compiler/verify.mjs";

const argv = process.argv.slice(2);
const strict = argv.includes("--strict");
const storyId = argv.find((arg) => !arg.startsWith("--"));

const report = await verifyStory(storyId, { strict });
if (report.exitCode === 2) {
  console.error(report.format());
} else {
  console.log(report.format());
}
process.exit(report.exitCode);
