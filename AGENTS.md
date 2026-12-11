# AGENTS.md · history-map 代理入口

> 必读入口。操作细节全在 `.cursor/skills/`；本文件只放"必须常驻、否则会静默出错"的规则。

## 仓库是什么

6-7 岁儿童中国历史知识系统（monorepo）：`wiki/` = 知识编译器（故事内容与地图数据的**唯一**来源）；`site/` = Next.js 渲染引擎，只读 `site/public/data/generated/`。

**铁律：故事内容永不写进 `site/`。任何新故事 = 只改 `wiki/` + 跑导出同步，`site/` 代码一行不动。**

## 唯一入口：ingest 管线

任何内容进入系统都走同一条 L1→L4 管线，**没有捷径**：

```
L1 Raw        raw/sources/{classical-texts,historical-digests,teaching-notes,kids-narration,source-registry}/
L2 Source     wiki/sources/（每份 raw 一页，声明支撑什么断言）
L3 Bundle     event + map-layer + child-story + parent-note + 实体 + 时间线行
L4 Product    wiki/06_Exports/json/（脚本生成，禁止手改）→ npm run sync:data → site
```

三条触发路径，走同一条管线：

- **材料导入**（默认正规）：外部资料（少儿书摘、视频转述、口述、史料）落 `raw/sources/` 再进管线。
- **故事名触发**：无材料时 agent 以历史学家角色代笔 L1（史料提要 raw）。
- **回填**：孩子看 web 后讲出来，替换占位口述页正文。

拿到故事名或材料，**第一步先查重**（时间线 + `STORY_CONFIGS` + 导出 JSON + 实体页）。

## skill 索引（.cursor/skills/）


| Skill                   | 何时用                                        |
| ----------------------- | ------------------------------------------ |
| `history-story-ingest`  | 录入/新增/重录/回填故事（主编排）                         |
| `history-poet-ingest`   | 诗人录入 / 诗作补录（生平考订、诗目与系年、诗页、足迹）              |
| `history-map-geodata`   | 地图场景数据（坐标、标记、route 几何、bounds、display_type） |
| `history-export-verify` | 导出/同步/验收/排障（命令序列 + 故障对照表）                  |


**报错先查对应 skill 的故障对照表**（故事查 `history-export-verify`，诗与足迹查 `history-poet-ingest`），不要通读 exporter / verify 脚本源码。

`wiki/README.md`、`历史来源分层规范.md`、`story-bundle-completion-contract.md` 是 skill 之前的历史设计记录（已挂"过期"横幅），只作缘起阅读，不作操作依据。

**文档分派**（ADR 0012）：`docs/adr/` 记「为什么」、`docs/specs/` 记「怎么做」、`docs/BACKLOG.md` 是唯一的开放工作清单、`.cursor/skills/` 记「按什么步骤做」。一份内容只存一处；临时执行记录不建文件（写进 commit message）。

## 编号与命名（不记数字，只记取法）

写死的数字必然过期且不报错。开工前实测：

```bash
grep -c 'storyId: "story_' wiki/scripts/export-history-data.ts   # 故事数量（= 下一个 story 编号）
ls wiki/06_Exports/json/story-*.json | wc -l                      # 交叉核对，应相等
grep -o "ms_[0-9]*" wiki/wiki/synthesis/curriculum/小星星历史时间线.md | sort -V | tail -1  # milestone 最大值
ls wiki/06_Exports/json/poem_*.json wiki/06_Exports/json/person_*.json 2>/dev/null | wc -l  # 诗与足迹导出文件数
```

- **下一个 story 编号 = 当前故事数量**（000 连续编号），不是"最大编号 +1"。
- ⚠️ 两个必错写法：`grep -c "storyId"`（数到类型定义，偏大 5）；`ms_* | tail -1`（时间线非全局排序 → 拿到旧号 → `milestone_id 重复` 硬失败）。
- id：`event_<拼音>_<年>_<bce|ce>`、`map_plan_<年>_<ce|bce>_<拼音>`、`story_<拼音>_age7`、`note_<拼音>_<年>`、`source_<拼音>_{historical_digest,shiji_primary,reading_note,child_retelling,life_chronology,poem_catalog}`、`poem_<诗题拼音>_<作者拼音>`、`person_/faction_/place_<拼音>`。
- 输出：`event_<拼音>_<年>_<bce|ce>.json` / `story-<NNN>-<拼音>.json`（NNN 三位零填充）；诗与足迹：`poem_<诗题拼音>_<作者拼音>.json` / `person_<拼音>.json`。

## 硬约束（违反时不报错，只产出坏数据）

会报错的规则（漏登映射表、缺小节、年份不在时间线…）不在此列——查故障对照表。

1. `讲述脉络`：每行「四字标签｜一句话」，**全角 `｜`**，新故事 **6-8 行**（`--strict` 下 5 行 FAIL）。
2. 地点 `lat` 纬度**前**（18-54）、`lng` 经度**后**（73-135），写反地图飞出中国。
3. 场景几何只生成 `route` LineString/MultiLineString，**不生成 Polygon**（套娃色块根因，大区底色归常驻 Regions 层）。
4. **同年已有别的故事时，时间线「事件」列必须与 event 标题逐字一致**——否则站点显示成同一年另一个故事的「孩子要理解」（`绝妙好辞` 事故）。
5. 诚实状态：口述占位页含「待回填」→ `placeholder`，不得假装 `recorded`；诗页 `base_text` 未逐字读图核对不得写「已逐字核对」；未完成不得说"已录入"，必须报停留层级。
6. 新故事不起用 `map_ref`（走年份解析降级路径）。
7. 时间线点亮（`planned`→`recorded`+填 story_id）只能在四件套 + 注册 + 首次导出成功之后。
8. 导出锁 fail-closed：残留 `.export-lock` 不自动删，按 ownerTag 人工核查。
9. 诗 id 必须带作者 `poem_<诗题拼音>_<作者拼音>`；诗页文件名 `<诗题>.md` 非 id 派生，跨作者同题须改 `<诗题>（<作者>）.md`，否则同名覆盖不报错；诗页 `source_refs` 为弱引用（拼错不报错，须手核）。
10. wiki 所有 frontmatter 禁写 YAML 行内 `#` 注释（`parseScalar` 会把 `# ...` 原样吞进字段值而不报错）。

**导出轮次**：故事必须**两轮导出**（只跑一轮 = 假上线，`verify:story` 必挂）：`export` → 点亮时间线 → `export` → `sync:data` → `verify:story --strict`；诗与足迹不点亮时间线，单轮 `export` → `sync:data` → `verify:footprint -- person_<拼音> --strict`。

**术语**：点亮 = rail 里 `story_status=recorded`；上线 = 三条硬指标全过；占位 = `narration_status=placeholder`。

## 自动驾驶

「录入 X」或丢一份材料 → **一次跑完，不中途确认**：检索考订 → raw → source → 四件套 → 实体 → 注册 → export → sync → verify → 点亮 → 报告。

只有四种情况可停下问人：① 查重命中且判不出修订/回填/误触发；② 同名不同故事；③ 时间线或编号冲突到无法自决；④ 环境阻塞（锁残留、权限、tsx/浏览器起不来）。**其余按 skill 默认值表推进。**

交付硬指标，缺一视为没做完：

```text
导出：Exported N history story bundle(s) successfully.（诗与足迹另含 Exported M poem(s) and K footprint(s).）
同步：Synced N history export file(s)
完整性：故事 verify:story <story_id> --strict → RESULT: PASS ｜ 诗与足迹 verify:footprint person_<拼音> --strict → RESULT: PASS
```

## 用户规则

- 正史考订、坐标、地图数据由 agent 以专业角色（历史学家 / 地理学家）补齐，不留给用户。

