import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const siteRoot = path.resolve(__dirname, "..");
const esbuildBin = path.join(siteRoot, "node_modules", ".bin", "esbuild");

function collectFiles(dir, exts, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, exts, out);
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

const jsFiles = [
  ...collectFiles(path.join(siteRoot, "lib"), [".js", ".mjs"]),
  ...collectFiles(path.join(siteRoot, "scripts"), [".js", ".mjs"]),
  path.join(siteRoot, "next.config.mjs"),
].filter((f) => existsSync(f));

const jsxFiles = [
  ...collectFiles(path.join(siteRoot, "app"), [".jsx", ".js"]),
  ...collectFiles(path.join(siteRoot, "components"), [".jsx", ".js"]),
];

for (const file of jsFiles) {
  execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
}

for (const file of jsxFiles) {
  const source = readFileSync(file, "utf8");
  execFileSync(
    esbuildBin,
    [
      "--loader=jsx",
      "--format=esm",
      "--log-level=error",
      `--sourcefile=${path.relative(siteRoot, file)}`,
    ],
    {
      input: source,
      stdio: ["pipe", "ignore", "inherit"],
    },
  );
}

console.log(`Checked ${jsFiles.length} .js/.mjs file(s) and ${jsxFiles.length} app/component file(s) cleanly.`);
