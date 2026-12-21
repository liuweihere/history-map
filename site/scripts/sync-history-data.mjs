import { copyFile, mkdir, readdir, readFile, unlink } from "node:fs/promises";
import { realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, "..");
const wikiRoot = path.resolve(root, "../wiki");
const wikiJsonRoot = path.join(wikiRoot, "06_Exports/json");
const siteJsonRoot = path.join(root, "public/data/generated");

// 同步白名单（spec 0001 §3.5）：clearStaleExports 与拷贝循环共用这一个判定，
// 绝不拆成两套——「清了不拷」或「拷了不清」都会在 site 侧留下脏副本。
// 注意：本脚本须保持零本地相对 import（会被 footprint-data.test.mjs 单文件拷入临时目录）；
// 与 wiki/scripts/export-lock.ts 的 isGeneratedExportName 一致性由 cross-package-contract.test.mjs 守护。
export function isHistoryExport(fileName) {
  return (
    fileName === "pre403-milestones.geojson" ||
    ((fileName.startsWith("event_") ||
      fileName.startsWith("story-") ||
      fileName.startsWith("poem_") ||
      fileName.startsWith("person_") ||
      fileName === "timeline-rail.json") &&
      fileName.endsWith(".json"))
  );
}

async function ensureReadable(filePath) {
  try {
    await readFile(filePath, "utf8");
  } catch (error) {
    throw new Error(`Missing source export: ${filePath}\nRun the wiki exporter first.`);
  }
}

async function clearStaleExports(keepSet) {
  await mkdir(siteJsonRoot, { recursive: true });
  const existingFiles = await readdir(siteJsonRoot);

  await Promise.all(
    existingFiles
      .filter((fileName) => isHistoryExport(fileName) && !keepSet.has(fileName))
      .map((fileName) => unlink(path.join(siteJsonRoot, fileName))),
  );
}

async function main() {
  await mkdir(siteJsonRoot, { recursive: true });
  const files = (await readdir(wikiJsonRoot)).filter((fileName) => isHistoryExport(fileName)).sort();

  // 先覆盖拷贝最新产物，再仅删陈旧副本，避免全删再拷在 dev 运行期制造瞬时 404。
  for (const file of files) {
    const from = path.join(wikiJsonRoot, file);
    const to = path.join(siteJsonRoot, file);
    await ensureReadable(from);
    await copyFile(from, to);
  }

  await clearStaleExports(new Set(files));

  console.log(`Synced ${files.length} history export file(s) into public/data/generated.`);
}

// 只有作为脚本直接运行时才执行 main；被测试 import 时不产生拷贝副作用。
// 用 realpath 比对，避免 `node /symlinked/abs/path/script.mjs` 因符号链接
// 静默跳过 main（比报错更糟：exit 0 但一个文件都没拷）。
const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
})();

if (isDirectRun) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
