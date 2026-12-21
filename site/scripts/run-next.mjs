import { existsSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

const mode = process.argv[2];
const passthroughArgs = process.argv.slice(3);

if (!["dev", "build", "start"].includes(mode)) {
  console.error("Usage: node scripts/run-next.mjs <dev|build|start> [...next-args]");
  process.exit(1);
}

const shouldSyncData = mode === "dev" || mode === "build";
const shouldClearCache = mode === "dev" || mode === "build";
// Next 的 output: "export" 会把自定义 distDir 当作静态导出目录；
// 因此 build 必须保持默认 .next（产物落 site/out），dev 才隔离到 .next-dev。
const cacheDir = mode === "dev" ? ".next-dev" : ".next";

if (shouldSyncData) {
  const syncResult = spawnSync(process.execPath, [path.join(projectRoot, "scripts", "sync-history-data.mjs")], {
    cwd: projectRoot,
    stdio: "inherit",
  });

  if (syncResult.status !== 0) {
    process.exit(syncResult.status ?? 1);
  }
}

if (shouldClearCache) {
  rmSync(path.join(projectRoot, cacheDir), { recursive: true, force: true });
}

const nextEnv = { ...process.env, NEXT_DIST_DIR: cacheDir };
delete nextEnv.NODE_ENV;
const buildStartedAt = Date.now();

const nextBin = path.join(projectRoot, "node_modules", "next", "dist", "bin", "next");
const nextResult = spawnSync(process.execPath, [nextBin, mode, ...passthroughArgs], {
  cwd: projectRoot,
  stdio: "inherit",
  env: nextEnv,
});

if (nextResult.status !== 0) {
  process.exit(nextResult.status ?? 1);
}

if (mode === "build") {
  const outputIndex = path.join(projectRoot, "out", "index.html");
  if (!existsSync(outputIndex)) {
    console.error("build 未生成 site/out/index.html：静态导出目录必须为 out");
    process.exit(1);
  }
  if (statSync(outputIndex).mtimeMs < buildStartedAt) {
    console.error("build 后 site/out/index.html 未刷新：检查 next.config 的 distDir 是否把静态导出改到了其它目录");
    process.exit(1);
  }
}

process.exit(nextResult.status ?? 1);
