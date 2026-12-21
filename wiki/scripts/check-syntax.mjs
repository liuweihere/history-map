import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wikiRoot = path.resolve(__dirname, "..");
const scriptsDir = path.join(wikiRoot, "scripts");
const compilerDir = path.join(scriptsDir, "knowledge-compiler");

function listMjs(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".mjs"))
    .sort()
    .map((name) => path.join(dir, name));
}

const mjsFiles = [...listMjs(scriptsDir), ...listMjs(compilerDir)];

for (const file of mjsFiles) {
  execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
}

// 试加载 TypeScript 编译入口与事务锁模块，拦截语法或导入断链
await import(pathToFileURL(path.join(scriptsDir, "export-lock.ts")).href);
await import(pathToFileURL(path.join(compilerDir, "index.ts")).href);
await import(pathToFileURL(path.join(scriptsDir, "export-history-data.ts")).href);

console.log(`Checked ${mjsFiles.length} .mjs script(s) and 3 .ts module(s) cleanly.`);
