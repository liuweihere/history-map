---
name: history-export-verify
description: 导出、同步、严格校验与排障：执行两轮 export:history、sync:data、verify:story --strict 与门禁测试，按故障对照表排障。
---

# 导出 · 同步 · 验收与故障排障

前置必读：`AGENTS.md`（两轮导出原理、导出锁规则、门禁节奏与交付三行硬指标）。
`wiki/scripts/knowledge-compiler/` 为**知识编译器**深模块：`export-history-data.ts`、`verify-story-export.mjs`、`verify-footprint-export.mjs` 均为薄 CLI 适配器。`verify:footprint` 省略 `person_id` 时自动批量校验全部有足迹诗人（`npm --prefix wiki run verify:footprint -- --strict`）。

## 1. 命令序列（前一失败不进下一）

### 单次独立交付（或批量最后一票收官）

```bash
npm --prefix wiki run export:history                          # 1a 第 1 轮：未点亮态结构校验
# ── 将时间线对应行改为 recorded 并填入 story_id ──
npm --prefix wiki run export:history                          # 1b 第 2 轮：把 recorded 编进 timeline-rail.json
npm --prefix site run sync:data                               # 2  同步到 site/public/data/generated
npm --prefix wiki run verify:story -- <story_id> --strict     # 3  严格完整性校验（必出 RESULT: PASS，0 提醒 0 失败）
npm --prefix wiki test                                        # 4  知识库与产物契约测试
npm --prefix site test                                        # 5  站点测试（含无头 Chrome 抽屉布局回归门）
npm --prefix site run build                                   # 6  Next.js 静态导出校验（内部自动执行 sync:data）
```

### 多票 / 批量纯内容串行录入（中间批次快速门禁）

当 `site/` 代码未动时，中间批次执行上述 **1a → 点亮 → 1b → 2 → 3** 加单文件契约测试 `node --import ./wiki/node_modules/tsx/dist/loader.mjs --test wiki/test/story-source-contract.test.mjs` 即可提交；**4 / 5 / 6 全量门禁统一在收尾批次跑唯一一次**。

## 2. 统一故障对照表（`export:history` + `verify:story` + 环境）

排障时先查下表，勿通读导出器或校验脚本全文：

| 报错 / 失败项 | 根因 | 修复 |
|---|---|---|
| `Event/Map layer/Parent note page missing <小节>` | 对应 L3 页缺必备二级小节或列表为空 | 对照 `history-story-ingest/TEMPLATES.md` 补齐小节 |
| `missing 史料性质边界 section` / `史料性质边界 — 0 条` | `parent-note` 缺史料边界小节或内容为空 | 补 `## 正史与文学区分`（兼容 `正史 / 文学区分`、`史料边界`）并重导出 |
| `bibliography 为空：净化后至少需要 1 项古代主轴原典` | `source_refs` 只有口述/教学/路径/现代共读读本 | 在 `史料提要` 或 `event` 的 `source_refs` 补古代主轴原典（如 `世说新语·言语`） |
| `注意：讲述脉络行数 — 5 行` / `missing 讲述脉络 list` | 脉络不足 6 行（`--strict` 下 FAIL）或未写成全角 `｜` 列表 | 改为 6–8 行 `- 四字标签｜一句话` |
| `亲子追问 — N 条（至少 3）` | `parent-note` 的 `## 适合追问孩子的问题` 少于 3 条 | 补足至少 3 条列表项 |
| `Scene marker place_id X is not listed in event places` | 地图标记 `place_id` 未写入 `event` 页 `places:` | 在 `event` frontmatter `places:` 补齐该 ID |
| `Unsupported annotation kind` | `## 地图注记` 使用了已作废类型 | 仅用 `region` 或 `disturbance`，第三段写 CSS `left/top` |
| `经纬度写反` / `超出中国范围` / `Scene geojson failed` | place 页 `lat/lng` 或 GeoJSON `[lng,lat]` 写反，或 JSON 语法错 | place 页 `lat` 18–54、`lng` 73–135；GeoJSON `[lng, lat]` 且 `title` 单行 |
| `map_bounds 覆盖 ... 之外` | `map_bounds` 未包住全部落点与路线顶点 | 按全部落点与路线顶点四向外扩 2–3° |
| `Timeline is missing year <Y>` / `Timeline year Y is ambiguous` | 主年份不在时间线，或同年多故事未逐字匹配标题 | 时间线补该年行，确保「事件」列与 `event.title` 逐字一致 |
| `milestone_id "ms_0XX" 重复` | 取最大值漏了 `sort -V` 拿到旧号 | 用 `grep -o "ms_[0-9]*" 时间线 \| sort -V \| tail -1` 取最大值 +1 |
| `Discovery failed (story_id)` / `orphan <kind>` / `missing <kind> page` | `event` 页缺/重 `story_id`，或四页 `event:` 断链/孤立 | 在 `event` 页补唯一 `story_id`（`story_NNN_slug`），并核对 `child_story`/`parent_note`/`map_layer` 四页 `event:` 一致 |
| `Map layer source_refs must reference at least one non-oral L2 source page` | `map_layer` 只引了口述页，缺非口述来源页 | 在 `map_layer` 的 `source_refs` 补该故事的 `source_<拼音>_historical_digest` |
| `source_refs is missing canonical/required source page X` | L3 页 `source_refs` 漏填本故事 L2 `source` 页 ID | 补齐对应 `source_<拼音>_*` ID |
| `Event sources contains X, but no source page exposes it` | `event` 的 `sources:` 路径未被任何 L2 `source` 页声明 | 对齐 L2 `source` 页与 `event` 页的 `sources:` 数组 |
| `Child story/Parent note/Map layer event mismatch` | 四页 `event:` ID 不一致 | 统一为该故事的 `event_<拼音>_<年>_<bce|ce>` |
| zod `Expected number, received string` | `year`/`lat`/`lng` 加了引号或混入 `#` 行内注释 | 改为裸数字并删净 frontmatter 内所有 `#` 注释 |
| `✗ 时间线点亮 / 时间线状态 = planned` | 点亮后漏跑第 2 轮 `export:history` 或漏跑 `sync:data` | 点亮时间线 → 重跑 `export:history` → `sync:data` → `verify:story` |
| `site 同步副本 ... 不一致` | 导出后未同步到 `site/` | 运行 `npm --prefix site run sync:data` |
| `.export-lock` 已存在（fail-closed） | 上次导出中断留锁 | 核查锁内 `ownerTag` 确认进程已死且 `06_Exports/json` 完整后人工清锁重跑 |
| `site/.next` `ENOENT`/`ENOTEMPTY` 并发冲突 | `dev` 与 `build` 或测试竞争 `.next` 缓存/产物 | 禁止用自定义 `distDir` 隔离缓存：Next 在 `output: "export"` 下会把它当作静态导出目录，导致 `site/out` 不刷新；必须先停运行中 `dev`，再串行执行 `site test` / `site build`（`build` 自身会校验 `out` 已刷新，否则失败） |
| `listen EPERM .../tsx-*.pipe` / `Failed to launch browser` / `stat /Users/.../package.json EPERM` | 沙箱限制 `tsx` IPC、Chrome 启动或上层目录 `stat` | 该单条命令在非沙箱环境重跑（`basemap unavailable` 日志属离线内置降级，非报错） |

## 3. 本地目视抽检注意

`site` 为静态导出模式（`output: "export"`，不使用 `next start`）：本地预览运行 `npm --prefix site run dev`，在**新浏览器标签页**验证时间轴节点、地图落点/路线与右侧故事抽屉（`典出：《…》` 及「给家长展开」史料边界）；避免在同一标签页连续重载数十次耗尽 WebGL 上下文。
