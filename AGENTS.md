# AGENTS.md · history-map 代理入口

> 必读入口。操作步骤在 `.cursor/skills/`；本文件只放**必须常驻、否则静默出错**的规则（违反即报错的规则归各 skill 故障表，见 ADR 0001 / 0012）。

## 仓库边界与领域语言

6–7 岁儿童中国历史知识系统（monorepo）：`wiki/` = 知识编译器（故事、诗歌与地图数据的**唯一**来源）；`site/` = Next.js 静态渲染引擎，只读 `site/public/data/generated/`。

**铁律：内容永不写进 `site/`。新增故事或诗歌 = 只改 `wiki/` + 跑导出同步，`site/` 代码（含 `site/test/`）一行不动。**

领域术语严格遵循 `GLOSSARY.md`（禁用「版图 / 领土 / 五件套 / 四件套」等 `_Avoid_` 词）。

文档分派（ADR 0012）：`docs/adr/` 记「为什么」，`docs/specs/` 记「怎么做」，`docs/BACKLOG.md` 是唯一的开放工作清单，`.cursor/skills/` 记「按什么步骤做」。一份内容只存一处；临时执行记录写进 commit message，不建文件。

## 唯一入口：L1→L4 管线

```text
L1 Raw      wiki/raw/sources/{classical-texts,historical-digests,teaching-notes,kids-narration,source-registry}/
L2 Source   wiki/wiki/sources/（每份 raw 一页，声明支撑什么断言）
L3 Bundle   故事包（event + map-layer + child-story + parent-note + 实体 + 时间线行）或 诗与人物页
L4 Product  wiki/06_Exports/json/（脚本生成，禁手改）→ npm --prefix site run sync:data
```

开工第一步**必须先查重**（时间线 + `wiki/wiki/entities/events/` `story_id` + 导出 JSON + 实体页）。

## Skill 索引（`.cursor/skills/`）

| Skill | 触发分支 |
|---|---|
| `history-story-ingest` | 录入、修订或口述回填**故事包**（材料导入 / 故事名触发 / 口述回填） |
| `history-poet-ingest` | **诗人**录入、**诗页**补录、75+80 底本读图核对、**足迹**构建 |
| `history-map-geodata` | 考证地点坐标、配置 `display_type` / `map_bounds` / 标记 / `route` 几何 / 图例注记 |
| `history-export-verify` | 执行导出、同步、严格校验与排障（含故事校验故障对照表） |
| `publish-history` | 本地 Web 预览或通过 `ship-ipad` 打包签名安装至 iPad 真机 |

报错先查故障对照表（故事查 `history-export-verify/SKILL.md`，诗与足迹查 `history-poet-ingest/TROUBLESHOOTING.md`），勿通读导出器源码。

## 编号与命名（只记取法，禁写死计数）

```bash
grep -h '^story_id:' wiki/wiki/entities/events/*.md | wc -l              # 当前故事数 = 下一个 story 三位编号
ls wiki/06_Exports/json/story-*.json | wc -l                                  # 交叉核对，须与上行相等
grep -o "ms_[0-9]*" wiki/wiki/synthesis/curriculum/小星星历史时间线.md | sort -V | tail -1  # milestone 真实最大值（禁漏 sort -V）
```

- ID 口径：`story_<NNN>_<拼音>`（`000` 起连续编号）、`event_<拼音>_<年>_<bce|ce>`、`map_plan_<年>_<ce|bce>_<拼音>`、`story_<拼音>_age7`、`note_<拼音>_<年>`、`source_<拼音>_{historical_digest,shiji_primary,reading_note,child_retelling,life_chronology,poem_catalog}`、`poem_<诗题拼音>_<作者拼音>`、`person_/faction_/place_<拼音>`（音节下划线分隔）。
- 产物文件：`event_<拼音>_<年>_<bce|ce>.json`、`story-<NNN>-<拼音>.json`、`poem_<诗题拼音>_<作者拼音>.json`、`person_<拼音>.json`。

## 静默出错硬约束（11 条）

1. `讲述脉络`：每行 `四字标签｜一句话`，**全角 `｜`**，新故事 **6–8 行**（5 行在 `--strict` 下 FAIL）。
2. 地点页 `lat` 纬度在前（`18–54`）、`lng` 经度在后（`73–135`）；GeoJSON 坐标相反为 `[lng, lat]`。
3. 场景几何只出 `route` `LineString`/`MultiLineString`，**禁出 `Polygon`**（大区底色归常驻 Regions 层）。
4. **同年多故事**：时间线「事件」列必须与 `event` 页 `title` **逐字一致**，否则串联到同年另一故事的 `lesson`。
5. **原典落款精确性**：`event` 与 `source` 页的 `source_refs` 只填**直接记载本事迹**的古代**主轴原典**（精确到篇名/门类，如 `世说新语·言语`）；未载该轶事的背景正史只写进家长说明，否则前台 `典出：` 会误报出处。
6. **诚实状态**：口述未录保持 `placeholder`（含占位关键词）；诗页 `base_text` 未读原图核对不得写「已逐字核对」；未走完验收不得报「已上线」。
7. 新故事不写 `map_ref`（走年份解析路径）。
8. 时间线**点亮**（`planned` → `recorded` + 填 `story_id`）必须在 `event` 页声明 `story_id` 且第 1 轮导出通过之后，点亮后必须跑**第 2 轮导出**把状态编进 `timeline-rail.json`。
9. 导出锁 `.export-lock` fail-closed：残留锁按 `ownerTag` 人工核查本机进程与产物完整性后处理，禁自动盲删。
10. 诗页文件名 `<诗题>.md` 非 ID 派生，跨作者同题须写 `<诗题>（<作者>）.md` 防覆盖；诗页 `source_refs` 为弱引用，须手核存在性。
11. wiki 所有 YAML frontmatter **禁写 `#` 注释**（解析器会把 `# ...` 吞进字段值且不报错）。

## 自动驾驶与交付硬指标

收到录入请求默认一次跑完，仅四类情况停下问人：① 查重命中且意图（修订/回填/误触发）不明；② 同名不同故事；③ 时间线或编号冲突无法自决；④ 环境阻塞（锁残留、权限失败）。正史考订、坐标与地图数据由代理以历史学家/地理学家角色补齐。

- **导出轮次**：故事**两轮**（`export` → 点亮 → `export` → `sync:data` → `verify:story --strict`）；诗与足迹**单轮**（`export` → `sync:data` → `verify:footprint --strict`）。
- **门禁节奏**：单次独立交付跑完 `wiki test`、`site test`、`site build`；**多票/批量纯内容串行录入**时，中间批次只跑导出、同步、`verify --strict` 与单文件契约测试，全量测试与静态构建统一在**收尾批次跑唯一一次**。
- **交付报告必含三行**（缺一视为未上线）：

```text
导出：Exported N history story bundle(s) successfully.（诗与足迹另含 Exported M poem(s) and K footprint(s).）
同步：Synced N history export file(s)
完整性：verify:story <story_id> --strict → RESULT: PASS ｜ verify:footprint person_<拼音> --strict → RESULT: PASS
```
