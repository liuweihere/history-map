#!/usr/bin/env node
/**
 * ship-ipad —— 内容更新到真机 iPad 的一键脚本
 *
 * 流程：wiki 导出 → sync → next build → cap copy → xcodebuild → devicectl 安装
 *
 * 用法：
 *   npm run ship-ipad                    # 自动发现已连接的物理设备
 *   npm run ship-ipad -- --device <UDID> # 指定设备
 *   npm run ship-ipad -- --skip-export   # 跳过 wiki 导出（wiki 未改时）
 *
 * 常见故障 → 提示：
 *   - 设备锁屏        → "The device is currently locked"：解锁 iPad 重跑
 *   - 签名过期(7天)   → "provisioning profile has expired"：自动清 DerivedData 重签；
 *                       若仍报 "No Accounts"：打开 Xcode → Settings → Accounts 重新登录
 *   - 未连设备        → 引导插线、查看 Finder 信任
 */
import { spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const siteRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(siteRoot, "..");
const wikiRoot = path.join(repoRoot, "wiki");
const iosRoot = path.join(siteRoot, "ios", "App");
const DEVELOPER_DIR = "/Applications/Xcode.app/Contents/Developer";

const args = process.argv.slice(2);
const udidArg = args.includes("--device") ? args[args.indexOf("--device") + 1] : null;
const skipExport = args.includes("--skip-export");

const log = (msg) => console.log(`\n\x1b[36m▶ ${msg}\x1b[0m`);
const ok = (msg) => console.log(`\x1b[32m✓ ${msg}\x1b[0m`);
const die = (msg) => { console.error(`\n\x1b[31m✗ ${msg}\x1b[0m`); process.exit(1); };

function run(cmd, label, { cwd = siteRoot, capture = false } = {}) {
  const result = spawnSync(cmd[0], cmd.slice(1), {
    cwd,
    stdio: capture ? "pipe" : "inherit",
    encoding: "utf8",
    env: { ...process.env, DEVELOPER_DIR },
  });
  if (result.status !== 0) {
    const output = (result.stdout || "") + (result.stderr || "");
    // 签名过期 → 自动清理重试由调用方处理；这里只透传
    if (capture && output) process.stdout.write(output);
    die(`${label} 失败（exit ${result.status}）`);
  }
  return result;
}

// ── 0. 设备发现 ────────────────────────────────────────────────
log("发现 iOS 设备");
const listResult = spawnSync("xcrun", ["devicectl", "list", "devices"], {
  encoding: "utf8", env: { ...process.env, DEVELOPER_DIR },
});
if (listResult.status !== 0) die("devicectl 不可用，请确认 Xcode 已安装且 xcode-select 指向它");
const lines = (listResult.stdout || "").split("\n");
const devices = [];
for (const line of lines) {
  if (/unavailable|simulat/i.test(line)) continue;
  // Identifier 列形如 "00008027-001525C20C05802E (UDID)"，提取式匹配
  const m = line.match(/\b[0-9A-Fa-f]{8}-[0-9A-Fa-f]{16}\b/);
  if (m) devices.push(m[0]);
}
const udid = udidArg || devices[0];
if (!udid) die("未发现已连接的物理设备：插上 iPad（数据线）、解锁并在 Finder 里信任本机后重跑");
if (devices.length > 1 && !udidArg) {
  console.log("发现多台设备，默认用第一台；可用 --device <UDID> 指定：");
  devices.forEach((d) => console.log("  " + d));
}
ok(`目标设备 ${udid}`);

// ── 1. wiki 导出（可跳过）──────────────────────────────────────
if (skipExport) {
  console.log("▷ 跳过 wiki 导出（--skip-export）");
} else {
  log("导出 wiki 数据");
  const exportScript = path.join(wikiRoot, "scripts", "export-history-data.ts");
  if (!existsSync(exportScript)) die(`找不到 ${exportScript}`);
  run([process.execPath, "--experimental-strip-types", exportScript], "wiki 导出", { cwd: wikiRoot });
  ok("wiki 导出完成");
}

// ── 2. 构建 + 同步 + 拷贝 ──────────────────────────────────────
log("构建静态站点（含数据同步）");
run(["npm", "run", "build"], "next build");
ok("next build 完成");

log("拷贝到 Capacitor iOS 工程");
run(["npx", "cap", "copy", "ios"], "cap copy");
ok("cap copy 完成");

// ── 3. xcodebuild（签名过期自动清缓存重试一次）────────────────
const derivedData = path.join(os.homedir(), "Library/Developer/Xcode/DerivedData");
function xcodebuild() {
  const result = spawnSync("xcodebuild", [
    "-scheme", "App",
    "-destination", `id=${udid}`,
    "-allowProvisioningUpdates",
    "-allowProvisioningDeviceRegistration",
    "build",
  ], { cwd: iosRoot, encoding: "utf8", env: { ...process.env, DEVELOPER_DIR } });
  return { status: result.status, output: (result.stdout || "") + (result.stderr || "") };
}

log("xcodebuild 编译签名");
let build = xcodebuild();
if (build.status !== 0 && /profile.*expired|has expired/i.test(build.output)) {
  console.log("▷ 检测到描述文件过期（Personal Team 签名仅 7 天有效），清理 DerivedData 重新签名…");
  // 清本工程的 DerivedData
  const ddDirs = existsSync(derivedData)
    ? spawnSync("find", [derivedData, "-maxdepth", "1", "-name", "App-*"], { encoding: "utf8" })
    : null;
  const dirs = ((ddDirs && ddDirs.stdout) || "").trim();
  if (dirs) dirs.split("\n").forEach((d) => { console.log(`  rm -rf ${d}`); rmSync(d, { recursive: true, force: true }); });
  build = xcodebuild();
}
if (build.status !== 0) {
  if (/No Accounts/i.test(build.output)) {
    die("Xcode 账号已登出：请打开 Xcode → Settings → Accounts → 重新登录 Apple ID 后重跑本脚本");
  }
  console.error(build.output.split("\n").slice(-30).join("\n"));
  die("xcodebuild 失败（上方为最后 30 行日志）");
}
ok("xcodebuild 完成");

// ── 4. 定位 App.app 并安装 ─────────────────────────────────────
log("定位构建产物");
const findResult = spawnSync("find", [
  path.join(derivedData), "-name", "App.app", "-path", "*iphoneos*",
], { encoding: "utf8" });
// 排除 Index.noindex（索引构建残缺产物，无 bundle id），优先正式 Build/Products
const appCandidates = (findResult.stdout || "")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l && !l.includes("Index.noindex") && existsSync(l));
const appPath = appCandidates.find((l) => l.includes("Build/Products")) || appCandidates[0];
if (!appPath) die("没找到构建产物 App.app（检查 DerivedData）");
ok(appPath);

log("安装到 iPad");
const install = spawnSync("xcrun", ["devicectl", "device", "install", "app", "--device", udid, appPath], {
  encoding: "utf8", env: { ...process.env, DEVELOPER_DIR },
});
if (install.status !== 0) {
  const out = (install.stdout || "") + (install.stderr || "");
  if (/currently locked/i.test(out)) die("iPad 正在锁屏：请解锁（亮屏即可）后重跑本脚本");
  if (/expired/i.test(out)) die("描述文件过期且自动重签未成功：打开 Xcode 手动 Run 一次可刷新签名");
  console.error(out.split("\n").slice(-15).join("\n"));
  die("安装失败（上方为最后 15 行日志）");
}
ok("安装成功 🎉");

console.log(`
\x1b[33m提示\x1b[0m
- 若打开 App 仍是旧内容：从后台划掉重开（WKWebView 有缓存）
- Personal Team 签名 7 天过期一次，过期后重跑本脚本会自动重签；
  若提示账号登出，需在 Xcode → Settings → Accounts 重新登录
`);