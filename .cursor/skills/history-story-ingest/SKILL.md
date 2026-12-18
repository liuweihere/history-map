---
name: history-story-ingest
description: 录入、修订或口述回填历史故事包（材料导入、故事名触发、儿童口述回填三条分支）。
---

# 历史故事包录入管线（Story Bundle Ingest）

前置必读：`AGENTS.md`（常驻硬约束、编号取法与停机条件）与 `GLOSSARY.md`。
关联指针：各页面 YAML/正文骨架查同目录 [`TEMPLATES.md`](TEMPLATES.md)；地图场景细节查 `.cursor/skills/history-map-geodata/SKILL.md`；导出、严格校验与报错排障查 `.cursor/skills/history-export-verify/SKILL.md`。

## 分支与默认取值

- **材料导入**：外部书摘、讲义、口述或史料先落 `wiki/raw/sources/`，再进 L2→L4。
- **故事名触发**：无外部材料时，以历史学家角色考订并撰写 L1 史料提要，同走完整 L1→L4。
- **口述回填**：孩子看站内故事后复述，直接跳至文末「口述回填分支」。

| 决策点 | 默认取值 |
|---|---|
| 交付层级 | 完整**故事包上线**（仅当用户明说「只占位/只写草稿」才提前停在对应层并如实报告） |
| 口述页 | 无真实录音时一律建诚实**占位**页（`narration_status=placeholder`） |
| L2 来源页数 | 无外部讲义时取最小闭环 2 页（`史料提要` + `小星星讲述` 占位） |
| 年份有异说 | 取学界公认代表整数年 + `certainty: low`，在家长说明写清推定依据 |
| 实体建页门槛 | 跨两篇以上复用、核心理解节点、或被地图/导出字段直接引用才建页；其余留事件正文 |
| 故事顺序 | 追加到 `STORY_CONFIGS` 末尾，三位编号按当前故事总数连续递增 |

## Step 0 · 查重与四步史源考订

1. **四维查重**（命中既有故事时按 `AGENTS.md` 停机条件核实是修订、回填还是误触发，禁建第二套文件）：

```bash
grep -n "<故事关键词>" wiki/wiki/synthesis/curriculum/小星星历史时间线.md
grep -in "<拼音>" wiki/scripts/export-history-data.ts
ls wiki/06_Exports/json/ | grep -i "<拼音>"
ls wiki/wiki/entities/{people,places,factions}/ | grep "<人名或地名>"
```

   实体复用遵循时代对口（如东汉洛阳复用 `洛阳-东汉.md`，曹魏西晋复用 `洛阳.md`；跨时代异名同址如 `吴郡/苏州`、`建康/金陵` 在 `related` 双向互指）。

2. **历史学家四步考订**（产出 `wiki/raw/sources/historical-digests/<前缀>-史料提要.md`，固定含 `## 原典引文`、`## 史实要点`、`## 存疑与演义成分` 三节）：
   - **定主年份**：取核心事件单一整数年（公元前为负数）。
   - **核准主轴原典**：锁定直接记载本事的古代**主轴原典**及具体篇名/门类（如 `世说新语·言语`、`晋书·谢安传`），**逐字核校一至两句原典引文**（禁凭记忆默写异字）。未载该轶事的背景正史只写进家长说明，不进 `source_refs`（`AGENTS.md` 硬约束 #5）。
   - **多源分歧降级**：史料记载冲突时不折中编造，主体取正史或主源，异说记入存疑并将 `certainty` 降为 `medium`/`low`。
   - **切分史料性质**：演义、志人笔记小说或文学名篇（如《桃花源记》）的戏剧与想象细节可入儿童故事，但必须在家长说明逐条厘清边界。

3. **外部材料落盘**（仅材料导入分支）：口述/少儿书摘落 `kids-narration/<前缀>-小星星讲述.md`（`儿童口述`）；讲义落 `teaching-notes/<前缀>-亲子讲述提纲.md`（`正史改写`）；史料落 `historical-digests/<前缀>-史料提要.md`。

**完成判据**：无重复建档；史料提要 raw 与占位口述 raw（`kids-narration/<前缀>-小星星讲述.md`）已落盘且原典引文逐字准确。

## Step 1–2 · 锁定编号与时间线占位

1. 按 `AGENTS.md` 三条命令实测下一个 `story_<NNN>_<拼音>` 与 `ms_<NNN>`（`sort -V | tail -1` + 1），一次定死全部文件前缀（公元前 `前<N>-<故事名>`，公元后 `<N>-<故事名>`）与页 ID。
2. 在 `wiki/wiki/synthesis/curriculum/小星星历史时间线.md` 查该年/该事：
   - 已有 `planned` 占位行 → 直接复用（核对 `event.title` 与该行「事件」列逐字一致）。
   - 无对应行 → 按所属朝代区块内年份顺序插入 `planned` 占位行（10 列：`年份 | 时代 | 事件 | 时间轴提示 | 地图变化 | 结果 | 孩子要理解 | planned |  | ms_<新号>`；**禁整表重排**）。

**完成判据**：主年份在时间线有唯一可匹配的 `planned` 行，`milestone_id` 全表唯一。

## Step 3–5 · 撰写 L2 来源页、L3 四页与实体页

全部 frontmatter 与必选小节严格照抄 [`TEMPLATES.md`](TEMPLATES.md)（禁写 YAML `#` 注释）。各页核心语义：

- **L2 `source` 页**（`wiki/wiki/sources/`）：每份 raw 对应一页；`source_refs` 填直接支撑本事的古代**主轴原典**（精确到 `书名·篇名`）；占位口述页固定写占位声明句，不塞「女儿口述」到 `source_refs`。
- **L3 `event` 页**（`wiki/wiki/entities/events/<前缀>.md`）：`source_refs` 覆盖本故事全部 L2 `source` 页 ID；`sources` 路径全部被 L2 `source` 页暴露；`places` 覆盖全部场景标记 `place_id`；`## 为什么重要` 与 `## 结果` 写纯文本（不写 `**` 或反引号，避免前台裸露 Markdown 符号）。
- **L3 `map-layer` 页**（`wiki/wiki/entities/map-layers/<前缀>-地图计划.md`）：17 节骨架见 `TEMPLATES.md`；`display_type`、`map_bounds`、标记、`route` 几何、`政权叠加`、图例与注记规则按 `history-map-geodata/SKILL.md` 执行；`## 记忆锚点` 至少收录一句可诵读的原典点睛短句；`## 讲述脉络` 6–8 行。
- **L3 `child-story` 页**（`wiki/wiki/synthesis/child-stories/<前缀>-age7.md`）：200–500 字，面向 6–7 岁口语叙事（开场钩子、画面对话、温和收尾提问，不写史学考据争议）；`tags` 从故事标签闭集（`人物`、`山河/都城`、`器物/发明`、`制度/战事`、`典故`）选取。
- **L3 `parent-note` 页**（`wiki/wiki/synthesis/parent-notes/<前缀>-家长说明.md`）：`## 正史与文学区分` 必填（导出至前台「给家长展开」）；`## 适合追问孩子的问题` 至少 3 条列表。
- **实体页**（`wiki/wiki/entities/{people,places,factions}/`）：
  - 新建实体照抄 `TEMPLATES.md`；绝大多数故事 `factions: []`，不凭空建势力页。
  - **复用既有实体页**时，同步在 frontmatter（`events`、`related`、`source_refs`、`sources`）与正文事件列表双向补齐链接；若复用的是**已上线诗人页**（如曹植、陶渊明），保持 `related` 与 `poem_ids` 逐首同序且保留原 `poem_catalog` 引用，不破坏诗人页契约。

**完成判据**：L2 来源页、L3 四页与所需实体页全部落盘，引用 ID 与路径闭合。

## Step 6–8 · 注册、两轮导出点亮与验收

1. 在 `wiki/scripts/export-history-data.ts` 的 `STORY_CONFIGS` 末尾追加配置项，并在 `PERSON_FILE_BY_ID` / `FACTION_FILE_BY_ID` / `PLACE_FILE_BY_ID` 补登新实体映射（批量录入 N 篇时一次注册完再统一跑导出）。
2. 按 `history-export-verify/SKILL.md` 执行**两轮导出与验收**：
   - 第 1 轮 `export:history`（验证未点亮态结构通过）→ 回时间线将该行改为 `recorded` 并填入 `story_id` → 第 2 轮 `export:history`（确认幂等）→ `sync:data` → `verify:story <story_id> --strict`（必须 `RESULT: PASS`，0 提醒 0 失败）。
   - 按 `AGENTS.md` 门禁节奏执行测试与构建，并输出三行硬指标报告。

## 口述回填分支（孩子真实复述后）

1. 将 `wiki/wiki/sources/<前缀>-小星星讲述.md` 与 `wiki/raw/sources/kids-narration/<前缀>-小星星讲述.md` 中的占位声明整段替换为孩子真实口述转写（保留孩子原话语气，删净「占位状态 / 待回填 / 儿童口述记录位」触发词），更新 `updated` 日期。
2. 在 `wiki/wiki/sources/<前缀>-小星星讲述.md` 的 YAML frontmatter 中显式添加 `narration_status: recorded`（注意禁止写 `#` 注释；若正文仍残留占位关键词，导出器会触发诚实守卫报错拦截）。
3. 运行单轮 `export:history` → `sync:data` → `verify:story <story_id> --strict`，确认产物 `narration_status` 升为 `recorded` 且与 `timeline-rail.json` 一致。
