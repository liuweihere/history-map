---
name: publish-history
description: 发布内容更新到 Web 本地预览或 iPad 真机（ship-ipad 全链路打包签名与排障）。
---

# 发布历史地图内容（Web 与 iPad）

前置约定：内容改动先按 `.cursor/skills/history-export-verify/SKILL.md`（故事）或 `.cursor/skills/history-poet-ingest/SKILL.md`（诗与足迹）完成导出、同步与 `--strict` 校验。`site/next.config.mjs` 的 `output: "export"` 是静态托管与 Capacitor iOS 壳的共同前提，禁改回动态服务端模式。

## 1. 发布命令

| 目标 | 命令 | 说明 |
|---|---|---|
| 本地 Web | `npm --prefix site run dev` | 自动执行 `sync:data` 并启动本地热更新预览 |
| 静态产物 | `npm --prefix site run build` | 同步数据并导出静态站点至 `site/out/`；构建后校验 out 是否刷新，未刷新即失败 |
| iPad 真机 | `npm --prefix site run ship-ipad` | 一键全链路：`wiki` 导出 → `next build` → `cap copy` → `xcodebuild` → 安装到 iPad |

`ship-ipad` 常用参数：
- `npm --prefix site run ship-ipad -- --skip-export`：`wiki/` 无改动时跳过导出（省 ~10s）。
- `npm --prefix site run ship-ipad -- --device <UDID>`：连接多台 iOS 设备时指定目标设备。

真机前置条件：iPad 通过数据线连接、屏幕解锁并已信任本机；Xcode 已安装且 `xcode-select` 指向 `/Applications/Xcode.app`。

## 2. iPad 真机常见故障

| 现象 | 根因 | 处理 |
|---|---|---|
| `provisioning profile has expired` | Apple Personal Team 免费签名有效期仅 7 天 | 脚本自动清 `DerivedData` 重签；若仍失败，打开 Xcode 手动 Run 一次刷新描述文件 |
| `No Accounts` | Xcode 内 Apple ID 登录态失效 | Xcode → Settings → Accounts 重新登录 |
| `The device is currently locked` | iPad 处于锁屏态 | 解锁亮屏后重跑命令 |
| 安装后打开 App 内容仍旧 | WKWebView 本地缓存；或构建输出未刷新到 `site/out/`，`cap copy` 打包了旧站点 | 先确认 `site/out/index.html` 是本次 build 后的新产物（构建脚本已 fail-closed）；再在 iPad 多任务界面上划彻底关闭 App 后重开 |
