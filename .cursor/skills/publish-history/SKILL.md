---
name: publish-history
description: 发布小星星历史地图的内容更新到 web 与 iPad（wiki 导出 → next build → ship-ipad 全链路）。当用户要求"发布"、"更新到 iPad"、"上线新故事"、"ship"时使用。
---

# 发布历史地图内容

## 前置知识

仓库两段式结构：

- `wiki/`：内容源（五件套 + 实体）。导出脚本 `wiki/scripts/export-history-data.ts`（Zod 校验）产出 `wiki/06_Exports/json/*`
- `site/`：Next.js 15 静态导出 + MapLibre 地图 + Capacitor iOS 壳。数据经 `site/scripts/sync-history-data.mjs` 同步到 `site/public/data/generated/`

发布方向二选一（或都做）：

| 目标 | 命令 | 说明 |
|---|---|---|
| Web | `cd site && npm run dev` | dev 自动 sync + 清缓存，浏览器即所见 |
| iPad | `cd site && npm run ship-ipad` | 一键全链路（见下） |

## iPad 发布（标准路径）

```bash
cd site
npm run ship-ipad                  # 全链路：wiki 导出 → build → cap copy → xcodebuild → 安装
npm run ship-ipad -- --skip-export # wiki 无改动时跳过导出（省 ~10s）
npm run ship-ipad -- --device <UDID>  # 多台设备时指定
```

要求：iPad 数据线连接、解锁、已信任本机；Xcode 已装且 `xcode-select` 指向 `/Applications/Xcode.app`。

## 常见故障（脚本已内置提示/自动处理）

| 现象 | 原因 | 处理 |
|---|---|---|
| `provisioning profile has expired` | Personal Team 免费签名仅 **7 天** | 脚本自动清 DerivedData 重签；仍失败则 Xcode 手动 Run 一次 |
| `No Accounts` | Xcode Apple ID 登出 | Xcode → Settings → Accounts 重新登录 |
| `The device is currently locked` | iPad 锁屏 | 解锁（亮屏即可）重跑 |
| 打开 App 内容仍旧 | WKWebView 缓存 | 从后台划掉重开 |

## 发布前检查清单

- [ ] `wiki` 五件套齐全（event / child-story / parent-note / map-layer / sources）
- [ ] `小星星历史时间线.md` 对应行 `planned → recorded` 且带 story_id
- [ ] `export-history-data.ts` 已注册 STORY_CONFIGS（含实体映射三张表）
- [ ] 新地点有坐标；战役类故事确认 `overlay_boundary` 枚举与 geojson 是否需要新增
- [ ] `site/lib/history-regions.js` 的 STORY_REGION_OVERRIDES 按需补显式大区
- [ ] 导出 0 报错：`cd wiki && node --experimental-strip-types scripts/export-history-data.ts`

## 详细参考

- 架构决策：`docs/adr/`（PLAN.md 已退役，见 ADR 0012）
- 排障与真机 SOP 原始记录：`docs/backlog/` 与 commit message（临时执行记录不建文件）
- 站点构建口径：`site/next.config.mjs` 的 `output: "export"` 是 Capacitor 与静态托管的共同前提，不要改回 `next start`
