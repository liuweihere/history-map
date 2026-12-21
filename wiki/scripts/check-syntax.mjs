import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wikiRoot = path.resolve(__dirname, "..");
const scriptsDir = path.join(wikiRoot, "scripts");

const mjsFiles = readdirSync(scriptsDir)
  .filter((name) => name.endsWith(".mjs"))
  .sort();

for (const name of mjsFiles) {
  execFileSync(process.execPath, ["--check", path.join(scriptsDir, name)], { stdio: "inherit" });
}

// 试加载 TypeScript 编译入口与事务锁模块，拦截语法或导入断链
await import(pathToFileURL(path.join(scriptsDir, "export-lock.ts")).href);
await import(pathToFileURL(path.join(scriptsDir, "export-history-data.ts")).href);

console.log(`Checked ${mjsFiles.length} .mjs script(s) and 2 .ts module(s) cleanly.`);
