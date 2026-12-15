---
name: history-export-verify
description: >-
  编译导出 history-map 知识库并验证网站呈现：运行 export:history /
  sync:data / npm test / build，对照故障表排障，浏览器验收新故事。
  在录入新故事（history-story-ingest）的最后一步被调用，或用户要求
  导出/同步/验证故事数据、排查导出报错时独立使用。
---

# 导出 · 同步 · 验收（工程师角色）

前置阅读：仓库根 `AGENTS.md`。exporter（`wiki/scripts/export-history-data.ts`）
是唯一编译入口：先全部编译+校验（staging 目录），全过才原子发布（锁 + 备份 +
回滚）。任何校验失败时旧产物原封不动。

## 命令序列（固定顺序，前一失败不进下一）

```bash
cd wiki && npm run export:history   # 1a 第 1 轮：编译+校验+发布（未点亮时间线也能过）
# → 回 ingest skill Step 7 点亮时间线（recorded + story_id）
cd wiki && npm run export:history   # 1b 第 2 轮：把 recorded 重编进 timeline-rail（漏了这步 = 假上线）
cd ../site && npm run sync:data     # 2 同步到 public/data/generated
cd ../wiki && npm run verify:story -- <story_id> --strict   # 3 Web 数据完整性
cd ../site && npm test              # 4 回归测试全绿
cd ../site && npm run build         # 5 构建成功（退出 0；内部会先跑 sync:data）
```

**为什么是两轮导出**：`verify:story` 要求 `timeline-rail.json` 里已有该 `story_id`（未点亮必定 fail），
而点亮时间线又会改变 rail 的 `story_status`。只跑一轮导出 → rail 里仍是 `planned`，站点假上线、verify 必挂。

**第 3 步是本 skill 的核心判据**：它检查站点渲染器真正读取的字段是否齐全自洽
（`narration_flow` 行数与标签、`panel` 各列表条数、`scene` 标记/图例/几何、
经纬度是否写反、`map_bounds` 是否覆盖落点、口述状态诚实性、导出产物与 site
同步副本是否逐字段一致）。有 `✗` 就回去修页面并重跑 1→2→3，**不许带 ✗ 收工**。

排查单项输出含义：

| 输出 | 含义 | 处理 |
|---|---|---|
| `注意：讲述脉络行数 — 5 行` | 能渲染但偏薄；`--strict` 会 warn→FAIL | 补到 6-8 行 |
| `亲子追问 — N 条（至少 3）` | parent-note 的 `## 适合追问孩子的问题` 少于 3 条（skill 原文没写最小条数） | 补到至少 3 条列表 |
| `史料性质边界 — 0 条（至少 1）` | `story-*.json` 缺 `panel.source_boundary` | parent-note 补 `## 正史与文学区分`（或兼容标题）并重导出 |
| `主轴原典落款 — sources.bibliography 为空` | 净化口述/教学/路径/共读读本后无古代主轴原典 | 在史料提要或事件页 `source_refs` 补古代原典（如 `世说新语·言语`） |
| `经纬度写反` 或 `超出中国范围` | lat/lng 或 [lng,lat] 反了 | 改 place 页 / 场景几何 |
| `map_bounds 覆盖 ... 之外` | 相机打开会切掉落点 | 按落点外扩 2-3° 重设 bounds |
| `place_id 不在 story.places` | 标记与 event 页 places 不一致 | event `places:` 补 id |
| `site 同步副本 ... 不一致` | 忘了 sync 或 sync 失败 | 重跑 `sync:data` |
| `✗ 时间线点亮 / 时间线状态 = planned` | 漏了第 2 轮 export，或时间线行还没填 `story_id` | 点亮时间线 → 再跑一次 `export:history` → `sync` → `verify` |
| `时间线 lesson 一致` | 时间线行与事件页串行 | 查 Step 2 的「事件」列是否等于标题 |
| `listen EPERM ... /tsx-501/*.pipe` | 沙箱禁止 tsx 建 IPC 管道，**不是代码问题** | 在非沙箱终端重跑 `export:history` |
| `Failed to launch the browser process: Code: null` | 同上，Puppeteer 在沙箱里起不来 | 非沙箱终端跑 `npm test` |

## 校验门故障对照表（按报错速查）

| 报错/现象 | 根因 | 修复 |
|---|---|---|
| `Event page missing 结果/为什么重要/亲子问题/儿童讲述 section` | event 页缺必备小节 | 补对应 `## 小节`（内容非空） |
| `Map layer page missing <小节> content/list` | map-layer 页 17 小节或数据小节缺失 | 补对应小节 |
| `Map layer page missing 讲述脉络 list` | 讲述脉络写了纯文本 | 改回列表行 `标签｜句子`（全角竖线） |
| `Parent note page missing 适合追问孩子的问题 list` | parent-note 缺该小节 | 补 `## 适合追问孩子的问题` 列表 |
| `missing 史料性质边界 section (...)` | parent-note 缺史料边界小节或正文为空 | 补 `## 正史与文学区分`（兼容 `正史 / 文学区分`、`史料边界`、`典故出处与史料分层（重要）`） |
| `bibliography 为空：净化后至少需要 1 项古代主轴原典` | `source_refs` 只写了口述/家长讲述/路径/现代共读读本 | 在 `source_refs` 补至少 1 项古代主轴原典（推荐精确到 `书名·篇名`） |
| `Scene marker place_id X is not listed in event places` | 标记与 event 页 places 不一致 | event `places:` 加该 id 或删标记 |
| `Scene geojson ... failed / must be a FeatureCollection` | json 代码块不合法 | 修 JSON（注意 [lng, lat] 顺序） |
| `Timeline is missing year <Y>` | event 主年份不在时间线 | 时间线补/改占位行年份（Step 2 本应预防） |
| `milestone_id "ms_0XX" 重复` | 新增行复用了已占用号（常见于用 `grep -o "ms_[0-9]*" ... \| tail -1` 取值） | 用 `grep -o "ms_[0-9]*" 时间线 \| sort -V \| tail -1` 取真实最大值再 +1 |
| `No file mapping configured for person/faction/place <id>` | 三张映射表漏登 | `PERSON_FILE_BY_ID`/`FACTION_FILE_BY_ID`/`PLACE_FILE_BY_ID` 补一行 |
| `Event/Child story/Parent note source_refs is missing canonical source page X` | 四件套 source_refs 未含全部 source 页 id | 对应页 frontmatter 补 id |
| `Map layer source_refs is missing required source page X` | requiredMapSourceIds 不在 map-layer source_refs | 同上 |
| `Event sources contains X, but no source page exposes it` | event `sources:` 路径未被任何 source 页声明 | 核对 source 页 `sources:` 数组 |
| `raw source: missing file ...` | source 页 sources 路径指空 | 核对 raw 文件实际路径 |
| `Child story/Parent note/Map layer event mismatch` | 四件套 frontmatter `event:` 不一致 | 统一为 event id |
| zod `Expected number, received string`（year 等） | frontmatter 值类型错 | year/lat/lng 等写裸数字不加引号 |
| 导出锁已存在（fail-closed） | `.export-lock` 残留 | 读锁内 ownerTag（pid/时间/staging 路径）：确认本机进程已死 + `06_Exports/json` 完整（必要时从同级 `export-backup-*` 恢复）后删锁重跑；**绝不自动删他人锁** |

## 测试注意

- `site npm test` 含 Puppeteer 浏览器测试。在受限沙箱里 Chrome 启动会假失败（`Failed to launch the browser process: Code: null`）——需在非沙箱终端跑，或视为环境问题而非代码回归。
- `basemap unavailable, fallback: Error: offline basemap` 是测试内置的离线降级路径日志，不是失败。
- **新增故事不需要手改测试计数**：导出/里程碑测试已从 `STORY_CONFIGS.length` 与课程时间线表格行数派生（2026-12-04）。若新增断言，请同样派生，别写死 `17`/`95` 这类数字——历史上每录一个故事要手改 4 个文件的 8 处断言。

**降低排查成本**：本 skill 的对照表 + ingest skill 的「可复制骨架」已覆盖常见报错。排障时**不要**通读 `wiki/scripts/verify-story-export.mjs` 全文或 exporter 的 zod schema 段；只有出现对照表里没有的新报错时，才去读源码定位。

## 网站验收（数据侧终验）

site 是单页应用，无独立故事路由：

1. `npm run build && (npm start &)`，然后 `curl localhost:3000 | grep <故事名>`（SSG 阶段数据已注入 HTML）
2. 浏览器目视（**用新标签页**）：时间线节点出现且可点 → 点击后地图相机 fitBounds 落点 + DOM Marker 卡片（含副标题）+ 路线虚线渲染 + 右侧面板显示地图标题/图例/讲述脉络/记忆锚点/亲子追问
3. **勿在同一标签页反复导航数十次**：WebGL 上下文耗尽会让 map 静默失败（0 marker、load 不发），换新标签页即恢复——这是环境坑不是代码坑，勿重复排查
4. 验收后停掉 dev/start 服务

## 完成判据（全过才算"网站已更新"）

- [ ] `export:history` 输出 N+1 个 bundle（N = 录入前数量），且**点亮后跑过第 2 轮**（`timeline-rail.json` 里该 `milestone_id` 的 `story_status=recorded`）
- [ ] `sync:data` 同步文件数增加（新 event_*.json + story-*.json + timeline-rail.json 更新）
- [ ] `verify:story <story_id> --strict` → `RESULT: PASS`
- [ ] `npm test` 全绿（不需要手改计数；若挂了先看是不是派生逻辑被绕过）
- [ ] `npm run build` 退出 0
- [ ] `curl | grep 故事名` 命中
- [ ] 浏览器：节点可点、故事可读、地图渲染（或明确报告降级原因）
- [ ] 打开新 `story-*.json`：`timeline.lesson` 与时间线「孩子要理解」列一致（同年多故事必查）；`narration_status` 与口述实际状态一致（真实转写/占位）

## 校验门速查：结构与内容的分工

exporter 管**结构**（缺小节、缺字段、缺映射、年份不在时间线、source_refs 不闭环）；
`verify:story` 管**喂给网站的内容**（条数够不够、坐标对不对、副本同不同步）。
两者都过才叫"数据完整"，只过 exporter 只说明"能编译"，不说明"能看"。
