#!/usr/bin/env node
/**
 * Thin CLI adapter for Knowledge Compiler footprint verification.
 * Usage: node scripts/verify-footprint-export.mjs [person_id] [--strict]
 * Omitting person_id checks every exported person with has_footprint === true.
 */
import { verifyFootprint } from "./knowledge-compiler/verify.mjs";

const argv = process.argv.slice(2);
const strict = argv.includes("--strict");
const personId = argv.find((arg) => !arg.startsWith("--"));

const report = await verifyFootprint(personId, { strict });
if (report.exitCode === 2) {
  console.error(report.format());
} else {
  console.log(report.format());
}
process.exit(report.exitCode);
