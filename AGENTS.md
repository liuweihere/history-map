# AGENTS.md · history-map 代理入口知识

> 本文件是任何 agent 在本仓库工作前的必读入口。管线细节在三个 skill 中（见下），本文件只放"必须先知道"的事实与规则。

## 仓库是什么

面向 6-7 岁儿童的中国历史知识系统（monorepo）：

- `wiki/`：知识生产后台（知识编译器）。所有故事内容与地图场景数据的**唯一**来源。
- `site/`：Next.js 15 + MapLibre 前端，**纯渲染引擎**。不存任何故事内容，只读 `site/public/data/generated/` 下的导出 JSON。

**铁律：故事内容永不写在 `site/` 代码里。任何新故事 = 只改 `wiki/` 侧 + 跑导出同步，`site/` 代码一行不动。**

**触发模式（统一 ingest 入口）**：本项目是 wiki 知识编译器，**任何内容进入
系统的唯一入口都是 ingest 管线**（raw 落盘 → source 页 → story bundle →
导出）。默认正规方法是**材料导入**：用户/其他 agent 从外部带原始资料进来
（少儿图书摘录、视频转述、口述、史料），落 `raw/sources/` 后进管线——这是
`wiki/schema.md` 与 `历史来源分层规范.md` 定义的 canonical 流程。
便捷变体是**故事名触发**（"录入谢道韫咏雪"/"两晋故事清单"）：无现成材料时
agent 以历史学家角色代笔产出 L1（史料提要 raw），仍走同一条分层管线——
agent 不绕过分层，只是成为 L1 的作者。孩子的真实讲述是看着 web 之后回填
到占位口述页的反馈（魏晋 12 故事批量录入即此模式，story_010 起）。
拿到故事名或材料后**第一步先查重**（时间线 + `STORY_CONFIGS` + 导出 JSON），
已在系统里的故事按"已有，是否需要修订/回填"处理，绝不重复录入。

## L1-L4 知识分层（录故事的路径）

```
L1 Raw Source      raw/sources/{classical-texts, historical-digests, teaching-notes, kids-narration, source-registry}/
L2 Source Page     wiki/sources/（每份 raw 一页，声明支撑什么断言）
L3 Story Bundle    四件套 + 实体页 + 时间线行（见下）
L4 Product Data    wiki/06_Exports/json/（脚本生成，禁止手改）
                    ↓ npm run sync:data（site 侧）
                  site/public/data/generated/ → 网站渲染
```

完整规范：`wiki/wiki/sources/历史来源分层规范.md`；9 步 SOP：`wiki/README.md`；完成定义：`wiki/wiki/synthesis/story-bundle-completion-contract.md`。

## Ingest 管线 skill 索引（本仓库 .cursor/skills/）

| Skill | 何时用 |
|---|---|
| `history-story-ingest` | 用户要录入/新增/重录/回填一个历史故事时（主编排：材料分类 → 四件套生成 → 注册点亮） |
| `history-map-geodata` | 生成地图场景数据时（地点坐标、场景标记、场景几何 route-only、map_bounds、display_type）——通常由 ingest 流程内部调用 |
| `history-export-verify` | 导出/同步/验收/排障时（命令序列 + 校验门故障对照表 + `verify:story` 完整性验收）——ingest 最后一步必转此 skill |

## 验收工具（2026-12-04 新增）

`cd wiki && npm run verify:story -- <story_id> [--strict]` —— 单故事「Web 数据完整性」
判定器。exporter 管结构合法性（缺小节/缺字段/缺映射），`verify:story` 管喂给
网站的字段是否齐全自洽（讲述脉络条数、亲子追问条数、标记与图例、经纬度是否写反、
bounds 是否覆盖落点、导出产物与 `site/public/data/generated` 是否一致）。
改完故事数据后重跑 export → sync → verify，`RESULT: PASS` 才算网站数据完整。
**新故事首次上线要两轮导出**：`export`（结构校验）→ 点亮时间线 → `export`（把 recorded 编进
`timeline-rail.json`）→ `sync` → `verify`；只跑一轮会得到 `story_status=planned` 的假上线，
且 `verify:story` 会因 rail 里缺 `story_id` 直接 fail。

## 编号与命名事实（防过时提示）

- `story_000`–`story_017` 已占用（项羽 → 马谡失街亭）。**新故事取当前最大编号+1，开工前先数 `STORY_CONFIGS`/导出 JSON 实况，不要信任何文档里写死的"下一个是 story_00X"**（`wiki/README.md` SOP 示例已过时）。本行是活计数器，每次录入后更新。
- 时间线 milestone 已用至 `ms_096`，新占位行递增（同样是活计数器，以 `grep -o "ms_[0-9]*" 时间线 | tail -1` 实况为准）。
- id 命名惯例：`event_<pinyin>_<year>_<bce|ce>`、`map_plan_<year>_<ce|bce>_<pinyin>`、`story_<pinyin>_age7`、`note_<pinyin>_<year>`、`source_<pinyin>_{historical_digest,shiji_primary,reading_note,child_retelling}`、`person_/faction_/place_<拼音>`。
- 输出文件名：`event_<拼音>_<year>_<bce|ce>.json` / `story-<NNN>-<pinyin>.json`（NNN = story 编号三位零填充）。

## 最重要的硬约束（违者导出必挂或渲染必坏）

1. `讲述脉络` 小节：5-8 行（目标 6-8，既有 story_008 起多为 5 行），每行「四字标签｜一句话」，**全角 `｜`** 分隔——exporter 用 `extractKeyValueItems` 解析，纯文本必挂。
2. 三张 ID 映射表（`PERSON_FILE_BY_ID` / `FACTION_FILE_BY_ID` / `PLACE_FILE_BY_ID`，在 `wiki/scripts/export-history-data.ts` 顶部）**必须登记新 person/faction/place id**，漏登报错 `No file mapping configured`。
3. 地点坐标：`lat` 纬度**前**（中国约 18-54）、`lng` 经度**后**（约 73-135），写反地图飞出中国。地点页必带 `lat/lng/map_label`。
4. 场景几何只生成 `route` LineString / MultiLineString（单条 3-6 顶点），**不生成 heartland/disturbance Polygon**（2026-10-07 渲染分工定稿：全部故事 route-only，Polygon 是"套娃色块"根因，大区底色由常驻 Regions 层承担）。
5. event 主年份必须已存在于时间线表格（导出硬校验 `Timeline is missing year`）。录入前先查占位行复用，勿加重复行。**同年已有别的故事时，时间线「事件」列必须与 event 页标题逐字一致**——否则 exporter 定位行会退化，站点可能显示成同一年另一个故事的「孩子要理解」（2026-12-04 修复的 `绝妙好辞` 串行事故）。
6. 口述状态诚实：占位口述页含「待回填」字样 → exporter 自动判 `placeholder`；`narration_status=recorded` 需真实转写或人工确认，不得假装。
7. 完成语言诚实：未完成不得笼统说"已录入"，必须报告停留层级（仅时间线占位 / 仅 source 层 / story bundle 草稿 / 已导出未同步）。
8. 新故事默认**不带 `map_ref`**（走站点按年份解析快照的降级路径，绕开人工审定流程）。
9. 时间线点亮（`planned` → `recorded` + 填 story_id）仅限：四件套完成 + 注册完成 + 导出成功之后。
10. 导出有原子锁 fail-closed：残留 `.export-lock` 不自动删，按锁内 ownerTag 人工核查处置。

## 触发与自动驾驶（agent 必须遵守）

用户说一句「录入 X」或丢一份材料进来，**默认一次跑完整个管线，不中途请求确认**：
检索考订 → raw 落盘 → source 页 → story bundle 四件套 → 实体 → 注册三处 →
`export:history` → `sync:data` → `verify:story` → 点亮时间线 → 完成报告。

只有四种情况可以停下来问人：① 查重命中且判不出「修订/回填/误触发」；
② 同名不同故事；③ 时间线或编号与实况冲突到无法自决；④ 环境阻塞
（`.export-lock` 残留、权限、tsx/浏览器起不来）。**其余一律按 skill 里的默认值表推进。**

三条交付硬指标，缺一视为没做完：

```text
导出：Exported N history story bundle(s) successfully.
同步：Synced N history export file(s)
完整性：verify:story <story_id> → RESULT: PASS
```

三条触发路径：**材料导入**（默认正规，外部资料落 `raw/`）、**故事名触发**
（无材料时 agent 以历史学家角色代笔 L1）、**回填**（孩子讲完后替换占位口述页）。
三条都走同一条 L1→L4 管线，不许捷径。

## 用户规则（本仓库常设）

- 不生成任何新的 markdown 说明/笔记文档；计划性内容一律只更新 `PLAN.md`。（例外：用户明确授权的管线资产 AGENTS.md/skills、以及 wiki 内容页本身——wiki 页是产品数据的生产方式，不是文档。）
- 默认入口是材料导入：外部原始资料（视频转述、少儿图书摘录、亲子口述、史料）先进 `raw/sources/` 再进 ingest；无材料的故事名触发是便捷变体（agent 代笔 L1）。正史考订、坐标、地图数据由 agent 以专业角色补齐。
