---
name: history-story-ingest
description: >-
  录入中国历史儿童故事到 history-map 知识库并最终发布到网站。两条触发
  路径走同一条 L1→L4 管线：默认"材料导入"——用户或 agent 从外部带
  原始资料（少儿图书摘录/视频转述/口述/史料）进来，落 raw 后进管线；
  便捷变体"故事名触发"——无材料时 agent 以历史学家角色代笔史料提要
  raw（"录入谢道韫咏雪"/"两晋故事清单"）。孩子看 web 后的真实讲述
  回填到占位口述页。全链路：查重、raw 落盘、canonical source 页、
  story bundle 四件套（event/map-layer/child-story/parent-note）、
  实体补齐、导出器注册、时间线点亮。地图数据细节转 history-map-geodata
  skill，最终导出验证转 history-export-verify skill。
---

# 历史故事录入主管线（story bundle ingest）

先读仓库根 `AGENTS.md`（入口事实与硬约束）。本 skill 是主编排，两个子 skill：
`.cursor/skills/history-map-geodata/SKILL.md`（地图场景数据）、
`.cursor/skills/history-export-verify/SKILL.md`（导出验收与排障）。

## 自动驾驶契约（先读这一节）

用户说一句「录入 X」或丢一份材料，**默认一次跑完 Step 0→8，中途不请求确认**。
期望的终态是：检索考订 → 分层落盘 → 注册 → 导出 → 同步 → 数据完整性验收 → 报告，
一条龙交付，不需要用户在中间点"继续"。

**一图流**：查重 → 锁编号/年份 → 时间线占位 → raw + source 页 → event → map-layer
→ child-story → parent-note → 实体 → 注册三处 → `export:history` → `sync:data`
→ `verify:story` → 点亮时间线 → 完成报告。

**唯一允许停下来问的四类情况**（其余一律按默认值推进）：

| # | 情况 | 为什么必须问 |
|---|---|---|
| 1 | 查重命中，且判不出用户意图是「修订 / 回填口述 / 误触发」 | 可能覆盖已有成果 |
| 2 | 同名不同故事（多个版本的「望梅止渴」之类） | 建错资源不可回收 |
| 3 | 时间线/编号与实况冲突到无法自决（同一故事已占两个 story_id、年份与原行冲突） | 会破坏导出与时间线身份 |
| 4 | 环境阻塞：`.export-lock` 残留、权限失败、tsx/浏览器起不来 | 不该硬闯或删别人的锁 |

**默认值表**（这些不要问，直接用）：

| 决策点 | 默认取值 |
|---|---|
| 解释层级 | 完整 story bundle（可导出、可同步、站点可见） |
| 触发路径 | 有材料 → 材料导入；无材料 → 故事名触发（agent 代笔 L1） |
| 口述页 | 一律建**占位**页，`narration_status=placeholder`，绝不假装 recorded |
| source 页数量 | 无用户材料时最小闭环 2 页（史料提要 + 占位口述） |
| 元年份不确定 | 取公认年份 + `certainty: low` + 在家长说明写推定依据 |
| 新实体是否建页 | 过 Entity Creation Threshold 才建，否则留在事件页正文 |
| 编号 | 数实况最大值 +1，不查任何文档里写死的编号 |
| 地图显示类型 | 按 geodata skill 的 `display_type` 选择表 |
| 故事顺序 | 追加到 `STORY_CONFIGS` 末尾（编号连续） |

## 决策零 · 触发形态与解释层级

**触发形态**（统一 ingest 入口，2026-11-27 定稿）：

- **材料导入（默认正规路径）**：用户/其他 agent 从外部带原始资料进来——
  少儿图书摘录、视频转述、口述转写、史料文本。材料先落 `raw/sources/`
  （复用四类目录，见 Step 0 表），再走全链路。材料不足的专业侧内容
  （史实考订/坐标/叙事）由 agent 角色补齐
- **故事名触发（便捷变体）**：没现成材料时，"录入 X"/"两晋要讲的清单：
  A、B、C"。agent 以历史学家角色代笔产出 L1（史料提要 raw），**仍走同一条
  分层管线**——不绕过 raw/source 分层，只是 agent 成为 L1 作者
- 列表触发：逐个过本 skill 全流程，编号串行递增，最后一次性导出验收
  （避免 N 次导出）
- 孩子真实口述 = 看 web 后的回填反馈（替换占位口述页内容），不是生成前提

**解释层级**：默认 = **完整 story bundle ingest**（可导出、可同步、站点可见）。
仅当用户明说"只占位/只写草稿/先不导出"才做局部动作，且结束报告必须说明停留层级。

## Step 0 · 查重与材料落位

**查重（必须第一步，防重复录入）**——四个维度都要查，别只查故事名：

```bash
# 1) 名称与别名（含去掉前缀的短名、异写）
grep -n "街亭\|失街亭\|马谡" wiki/wiki/synthesis/curriculum/小星星历史时间线.md
# 2) 拼音/id 是否已注册
grep -in "<拼音>" wiki/scripts/export-history-data.ts
# 3) 是否已导出
ls wiki/06_Exports/json/ | grep -i "<拼音>"
# 4) 实体是否已存在（避免造重复人物/地点页）
ls wiki/wiki/entities/{people,places,factions}/ | grep "<人名或地名>"
```

- 已在系统 → 转为"已有故事的处理"：核对用户意图是修订（改内容）、回填
  （补真实口述）、还是误触发（报告现状即结束），**绝不新建第二套文件**
- 同名不同故事（如多个"望梅止渴"变体）→ 先向用户确认是否同一故事
- **实体页去重要看近似名**：仓库里已存在 `洛阳.md` 与 `洛阳-东汉.md` 这类历史遗留
  重复页。新故事优先复用能对上时代的页；确需新建时才建，并在 `related` 里
  指向既有页，避免第三份同地异名页

**检索作业规程（历史学家角色，四步走完才算考订完成）**：

1. **定时代与主年份**：先确定朝代/年号/公历年。一个故事只取**一个主年份**
   （取故事核心事件发生年，不是人物生卒年）；跨年的写 `start_year`/`end_year`。
2. **定正史出处**：锁定一手史书（《史记》《汉书》《后汉书》《三国志》
   《资治通鉴》《世说新语》等）+ **具体篇名**（如《三国志·张郃传》），
   并在史料提要 raw 里保留**原典引文一到两句**。只有篇名没有引文，等于没考订。
3. **多源交叉与矛盾处理**：史料之间说法不一致时（如《三国志》与裴注、《资治通鉴》
   编年差异），主体叙述取正史正文，分歧点写进史料提要的"存疑"段，并把
   `certainty` 降级（high → medium/low），不得取平均值或编一个"更合理"的版本。
4. **演义/传说的切分**：民间传说、小说（《三国演义》《东周列国志》等）、成语故事
   的戏剧化细节**可以进儿童故事增加可读性**，但必须在家长说明
   `## 正史与文学区分` 里逐条点名"哪些是史书没有的"。典型陷阱：
   空城计、草船借箭、挥泪斩马谡的动情细节、温酒斩华雄——史书均无对应记载。

**事实校准红线**：

- 不得虚构史料出处或编造篇名、原文
- 年份/人名/地名拿不准 → `certainty: low` + 写明推定依据，不装确定
- 禁止 AI 自动判定史实真伪（见 `wiki/purpose.md`），只做"出处归档 + 分歧标注"
- 需要核实具体原文/年表时，可用联网检索权威源（ctext 中国哲学书电子化计划、
  维基文库、维基百科年表）交叉，并在史料提要里记下核对来源与版本

**产出** `raw/sources/historical-digests/<前缀>-史料提要.md`，结构固定三段：
`## 原典引文`（带书名篇名）、`## 史实要点`（3-6 条，含年份/人物/地点/结果）、
`## 存疑与演义成分`（没有就明写"无"）。
无用户材料时（故事名触发）：跳过 kids-narration 与 teaching-notes 的 raw，
但占位口述**页**仍要建（见 Step 3）。

**外部材料落位（材料导入路径）**：

| 用户材料 | 落到 | content_mode |
|---|---|---|
| 亲子口述/少儿图书摘录/视频转述 | `raw/sources/kids-narration/<前缀>-小星星讲述.md`（真实内容直接替换占位） | 儿童口述 |
| 讲述提纲/家长记录 | `raw/sources/teaching-notes/<前缀>-亲子讲述提纲.md` | 正史改写 |
| 史料文本/学术材料 | `raw/sources/historical-digests/<前缀>-史料提要.md`（agent 再考订补全） | 正史改写 |

## Step 1 · 编号与命名锁定（开工一次定死，全链路不改口）

先查实况（不要信文档写死的编号）：

```bash
# ⚠️ 不要用 grep -c "storyId"：会数到类型定义/日志引用，偏大（实测 26，实际只有 21 个故事）
grep -c 'storyId: "story_' wiki/scripts/export-history-data.ts   # 现有故事数（正确）
ls wiki/06_Exports/json/story-*.json | wc -l                      # 实际导出数（应与上一行相等，交叉核对）
grep -o "ms_[0-9]*" wiki/wiki/synthesis/curriculum/小星星历史时间线.md | sort -V | tail -1  # milestone 最大值（必须 sort -V！）
```

**⚠️ 时间线不是全局按年份排序**：最大 milestone_id 可能出现在表格中段（实测 `ms_096` 在 228 年那条），`tail -1` 会拿到最后一行的旧号（实测 `ms_095`），直接触发 `milestone_id "ms_0XX" 重复` 导出硬失败。必须 `sort -V | tail -1` 取真实最大值再 +1。

定死这组值并全程沿用：

```text
story id    : story_<NNN>_<拼音全拼下划线>       # NNN = 当前故事数量（从 000 连续编号，数量即下一个编号）
主年份      : <负数=公元前>                        # 必须已存在于时间线（Step 2 核对）
文件前缀    : 前<N>-故事名（公元前）/ <N>-故事名（公元后）
event id    : event_<拼音>_<年份>_<bce|ce>
map_plan id : map_plan_<年份>_<ce|bce>_<拼音>
child id    : story_<拼音>_age7
note id     : note_<拼音>_<年份>
source ids  : source_<拼音>_historical_digest / _reading_note / _child_retelling（/ _shiji_primary 如有原典）
输出文件    : event_<拼音>_<年份>_<bce|ce>.json / story-<NNN>-<拼音>.json
```

- **NNN = 当前故事数量**（`story_000` 起连续编号 → 下一个编号 = 数量）。不要把它当成"最大编号"：最大是 `story_017` 时其实已有 18 个故事，新故事是 `story_018`。本次踩坑正是把"最大 017 → 已有 18 个"误当成"17 个"，导致新编号与导出 bundle 数一起算错。
- 拼音按**音节**下划线分隔（如 `ma_su_shi_jieting`、`yang_xiu_jue_miao_hao_ci`），不要整名连写。`verify-story-export.mjs` 注释里的 `story_017_masu_shi_jieting` 是笔误，以本条为准。

## Step 2 · 时间线占位（先占坑，不点亮）

`wiki/wiki/synthesis/curriculum/小星星历史时间线.md`（表格 10 列，表头：`年份|时代|事件|时间轴提示|地图变化|结果|孩子要理解|故事状态|story_id|milestone_id`）：

- 先搜故事名/同年份行：有占位 → 复用该行（录入后点亮它）；无 → 在正确年代区间按年份顺序插新行
- 新行格式（分量为 planned 期占位）：

```markdown
| <年份> | <时代如"东汉末"> | <孩子能记住的故事名> | <一句提示> | <一句地图变化> | <一句结果> | <一句孩子要理解的> | planned |  | ms_<下一个编号> |
```

- **主年份若时间线里没有行**：加占位行（这本身就是导出硬校验要求的 `Timeline is missing year` 预防）
- **插入位置按相邻行的年代分组**：这张表不是全局按年份严格排序（199/200 交错、280/200/207/280 跳回），把新行放进它所属年代块里、块内保持年份递增即可，不要为了「排序好看」整表重排（重排会搅乱 milestone 顺序与既有 diff）
- **同年已有别的故事时必须注意**：「事件」列尽量与 event 页标题**逐字一致**。
  exporter 按 `年份 + 事件列 == event 标题` 定位行；对不上时会退化为按 `story_id` 找，
  再退化为"该年唯一未点亮行"。三者都失配就报
  `Timeline year X is ambiguous`——这是保护，不是 bug，去把「事件」列改成和标题一致即可。
  （历史教训：`绝妙好辞` 与 `杨修绝妙好辞` 措辞不同，曾导致该故事在站点上显示成
  曹操那句「真正的强大，有时候是藏起来的」）

## Step 3 · L2 canonical source 页（每份 raw 一页）

**最小闭环 = 史料提要 raw + 占位口述页（2 页）**——与魏晋 12 故事批量录入
实况一致（story_010 起的 `sourcePageFiles` 均为 2 页）。用户提供了提纲/口述
材料才增加对应页。

每页 frontmatter 必须过 exporter zod 校验（`sourceFrontmatterSchema`）：

```yaml
---
type: source
id: source_<拼音>_<historical_digest|reading_note|child_retelling|shiji_primary>
title: <N> <故事名> <史料提要|亲子讲述提纲|小星星讲述|史记摘录>
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - <书目，如 史记/世说新语>
content_mode: 正史改写|儿童口述
child_ready: false|true
sources:
  - <raw 相对路径，如 historical-digests/<前缀>-史料提要.md>
---
```

- 占位口述页（**无真实口述时必建**）：content_mode 儿童口述、child_ready true、
  `sources: [kids-narration/<前缀>-小星星讲述.md]`（raw 文件也建占位），正文
  固定写「儿童口述记录位。当前为占位状态，待孩子真实讲述后回填转写内容。」
  → exporter 判 `narration_status=placeholder`；孩子看完 web 讲述后把真实
  转写替换进去即升 recorded（人工确认）
- 占位口述 raw 文件同样放「占位状态待回填」正文（exporter 只读 source 页正文，
  但 raw 存在性被 `assertFileExists` 校验）
- 教育编辑写 child-story 时参考用户材料语气；无材料则按 age7 基线写

## Step 4 · L3 四件套（核心交付）

### 4a · event 页 `wiki/wiki/entities/events/前XXX-故事名.md`

frontmatter **结构照抄「附录 · event 页」**（唯一结构来源，别在这里另记一份）。这里只记它必须自洽的语义：

- `source_refs` 必须包含 Step 3 的**全部** source 页 id（漏一个报 `missing canonical source page`）。
- `people` ≥1；`places` 必须覆盖 `场景标记` 的每个 place_id。
- `sources` 是 raw 相对路径数组，**每条都必须被某个 source 页的 `sources:` 暴露**（否则报 `no source page exposes it`）。
- `era` 现行取值：楚汉篇/两汉篇/三国篇/魏晋篇；`event_type` 取一个词：war / collapse / court / daily / dialogue / gathering / invention / march / medicine / cultural_exchange。
- `certainty` 反映**史料分歧程度**，不是"我有多大把握把它写好"：正史明确=high，细节有异说=medium，年份/地点推定=low。

正文必备小节（exporter 硬校验，缺一即挂）：`# 标题`、`## 事件经过`、`## 历史意义`、`## 结果`、`## 为什么重要`、`## 亲子问题`（列表 ≥1）、`## 儿童讲述`（正文段落）。

### 4b · map-layer 页 `wiki/wiki/entities/map-layers/前XXX-地图计划.md`

frontmatter **结构照抄「附录 · map-layer 页 · frontmatter」**。语义要点：

- `source_refs` 必须含 `requiredMapSourceIds` 里列的每一项（通常是该故事的 `_historical_digest`）。
- `map_bounds: [west, south, east, north]` 要覆盖**全部落点 + 场景几何顶点**，外扩 2-3°；缺省会用中国全景（相机打开就切掉落点）。
- `display_type` 按 geodata skill 的「display_type 选择表」取值，别造新词。
- 正文：**17 节的完整骨架在「附录 · map-layer 页 · 正文 17 节骨架」**，直接抄。

**哪些节真被机检**（其余是编辑完整性要求，不是机检——不要为"要不要机检"反复试探）：儿童提示语（或 `先看地图`）、年度标签、地图阅读步骤、阅读抓手、记忆锚点、讲述脉络、页首导语、地图标题、地图标题英文、焦点标签、地图注脚、图例、场景标记、场景几何。`地图目标`、`显示元素`、`不显示` 不进机检。

**`## 政权叠加`（可选，exporter 会读）**：取值仅 `chuhan` / `sanguo`。判据是**地图上是否需要区分两方以上势力**——需要（蜀魏、楚汉、司马氏 vs 曹爽/曹髦）就填；单一势力或个人轶事（曹操单军望梅、曹刘对话、一家人雅集）不填。缺省导出 `overlay_boundary: null`，地图只剩 8 大区底色。现有 21 页里 6 页有 overlay，全部符合这条判据。

**`讲述脉络`（硬格式，新故事 6-8 行）**：

```markdown
## 讲述脉络

- 困境开局｜<一句话>
- 形势转变｜<一句话>
- 转折出现｜<一句话>
- 高潮时刻｜<一句话>
- 收尾定格｜<一句话>
- 成语点题｜<一句话>
```

（全角 `｜`，标签建议四字；按孩子复述顺序：困境 → 高潮 → 收尾 → 成语点题。**新故事必须 6-8 行**；5 行仅 `story_008` 起的历史遗留，`verify:story --strict` 会把 5 行判 warn→FAIL，不要照抄 5 行。）

**`场景标记`**：`- place_<拼音>｜<副标题>｜capital|uprising`，place_id 必须在 event 页 `places` 列表。

**`场景几何`**：内嵌一个 `json` 代码块（围栏标记为三个反引号 + json），GeoJSON FeatureCollection，只放 `route`（详见 history-map-geodata skill）。

`图例` 行格式：`- key｜label`（如 `- route｜行军路线`）。`地图注记` 行格式：`- kind｜文本｜lng, lat`（kind 现行取值：context/route/label/place——参考既有故事页）。

### 4c · child-story 页 `wiki/wiki/synthesis/child-stories/前XXX-age7.md`

frontmatter（过 `childStoryFrontmatterSchema`）：`type: child_story`、`id: story_<拼音>_age7`、`title: <故事名>：<副题>`、`event: <event id>`、`age_level: 7`、`content_mode: 儿童改写`、`child_ready: true`、`tags: [<标签>…]`（星槎标签闭集，见 ADR 0015；写错导出会硬失败），其余同基础字段；`source_refs` 必须含全部 source 页 id。
正文 = 给 7 岁孩子的完整故事（开场钩子、拟声词、对话体、结尾一个温和提问；200-500 字；不写史实争议）。

### 4d · parent-note 页 `wiki/wiki/synthesis/parent-notes/前XXX-家长说明.md`

frontmatter（过 `parentNoteFrontmatterSchema`）：`type: parent_note`、`id: note_<拼音>_<年份>`、`event: <event id>`，其余同基础。
正文必备小节：`## 本节学习目标`、`## 建议讲法`、`## 正史支点`、`## 正史与文学区分`、`## 地图提示`、`## 适合追问孩子的问题`（列表，exporter 硬校验）。

## Step 5 · 实体页（只补故事真正用到的）

门槛（`wiki/schema.md` Entity Creation Threshold）：跨两个以上故事复用 / 当前故事的关键理解节点 / 被地图或导出字段直接引用。三者皆无 → 留在事件页，不建页。

**person 页** `wiki/wiki/entities/people/<人名>.md` —— 结构见「附录 · person 页」。语义：`roles` 填首要身份（如 `参军`、`丞相`）；`source_refs` 至少 1 项（source 页 id 或书目）。
已存在的人物页：`events` 加新 event id、`keywords` 补关键词、正文事件列表补 `[[文件名]]`、**`source_refs` 加新 source 页 id、`sources` 加 raw 路径**——否则旧页的出处与新事件脱节。

**place 页** `wiki/wiki/entities/places/<地名>.md` —— 结构见「附录 · place 页」。语义：`lat` 在前 `lng` 在后（写反不报错，地图飞出中国）；`map_label` 是地图上显示的短名；`certainty` + `modern_location` 说明考证把握（拿不准用城市级精度 + `low`）。
已存在的地点页：补齐缺失坐标；「历史事件」补 `[[链接]]`；`source_refs`/`sources` 同步补。

**faction 页** `wiki/wiki/entities/factions/<势力名>.md` —— 结构见「附录 · faction 页」。语义：`color` 用 `"#rrggbb"`；**只在 story bundle 真的引用 faction 时才建页**（本仓库绝大多数故事 `factions: []`，别顺手造）。

## Step 6 · 注册导出器（最易漏）

`wiki/scripts/export-history-data.ts` 两处：

1. `STORY_CONFIGS` 数组末尾新增（字段逐个对齐现有项）：

```ts
{
  storyId: "story_<NNN>_<拼音>",
  eventFile: "wiki/entities/events/<前缀>.md",
  childStoryFile: "wiki/synthesis/child-stories/<前缀>-age7.md",
  parentNoteFile: "wiki/synthesis/parent-notes/<前缀>-家长说明.md",
  mapLayerFile: "wiki/entities/map-layers/<前缀>-地图计划.md",
  sourcePageFiles: ["wiki/sources/<前缀>-史料提要.md", "wiki/sources/<前缀>-小星星讲述.md"],
  requiredMapSourceIds: ["source_<拼音>_historical_digest"],
  outputEventFile: "event_<拼音>_<年份>_<bce|ce>.json",
  outputStoryFile: "story-<NNN>-<拼音>.json",
},
```

（最小 2 页版；用户给了讲述提纲材料才在 `sourcePageFiles` 加第三页。
**列表批量录入时**：N 个故事依次完成 Step 1-7，`STORY_CONFIGS` 一次加 N
项、三张映射表一次补齐，Step 8 只跑一轮导出验收。）

2. 顶部三张映射表补登新 id：`PERSON_FILE_BY_ID` / `FACTION_FILE_BY_ID` / `PLACE_FILE_BY_ID`，格式 `<id>: "wiki/entities/<子目录>/<中文名>.md"`。漏登报错 `No file mapping configured`。

## Step 7 · 点亮时间线（第一轮导出之后）

时间线行改 `recorded` + 填 `story_id`。前置只有两项：占位行已存在、第一轮 `export:history` 已通过（证明结构/年份校验都过）。此前保持 `planned`。

> ⚠️ **顺序坑（2026-12-04 修正，原文档自相矛盾）**：`verify:story` 会检查 timeline-rail 里是否已有该 `story_id`，**没点亮时它必定 fail**；而点亮又会改写 `timeline-rail.json` 的 `story_status`。所以正确顺序是**两轮导出**：
>
> `export`（未点亮）→ 点亮时间线 → `export`（把 recorded 重编进 rail）→ `sync` → `verify` → 测试
>
> 只跑一轮会导致 rail 仍是旧状态：站点拿到 `story_status=planned` 的假上线，verify 也过不了。旧版「verify PASS 后才允许点亮」的写法无法执行，已作废。

## Step 8 · 导出、同步、验收（必须跑完，不许跳）

转 `history-export-verify` skill 执行完整命令序列。**新增故事的最小必跑集（注意两轮导出）**：

```bash
cd wiki   && npm run export:history        # 第 1 轮：结构校验（未点亮也能过）
# ── 回 Step 7 点亮时间线（recorded + story_id）──
cd wiki   && npm run export:history        # 第 2 轮：把 recorded 编进 timeline-rail
cd ../site && npm run sync:data                                       # 同步到 public/data/generated
cd ../wiki && npm run verify:story -- story_<NNN>_<拼音> --strict      # Web 数据完整性
cd ../site && npm test                                                # 回归测试
cd ../site && npm run build                                           # 构建（内部会再跑一次 sync:data）
```

- 沙箱里 `tsx` 起不来（`listen EPERM .../tsx-501/*.pipe`）是环境限制，不是代码问题：导出/测试/构建一律在非沙箱终端跑。
- `npm run build`（`scripts/run-next.mjs`）内部会先执行 `sync:data`，日志出现 `Synced N ...` 属正常，不要误判为漏同步。
- **测试不需要手改计数**：导出/里程碑相关测试已改为从 `STORY_CONFIGS.length` 与课程时间线表格行数派生（2026-12-04 根治），新增故事不必动 `site/test`。

`verify:story` 是「喂给网站的字段够不够、对不对」的判定器：它检查
`narration_flow` 行数、`panel` 各列表条数、`scene` 标记/图例/几何、坐标经纬度是否写反、
`map_bounds` 是否覆盖全部落点、口述状态诚实性，以及**导出产物与 site 同步副本是否一致**。
报 `✗` 就回去改地图页/事件页，改完从**第 2 轮 export** 起重跑 export → sync → verify，**不许带着 ✗ 收工**。

`RESULT: PASS` 是唯一收工判据；它同时也是「时间线已点亮且 rail 与 story 两侧一致」的证明。

## 回填模式（孩子讲完之后的第四种触发）

触发说法如「孩子讲了街亭，回填」「把谢道韫的口述换成真实录音稿」。

1. 定位占位口述页 `wiki/wiki/sources/<前缀>-小星星讲述.md`
2. 把正文里「占位状态 / 待回填 / 儿童口述记录位」的句子**整段替换**为真实转写
   （保留孩子原话语气，可加「（爸爸补充：…）」但不改写孩子的表达）
3. `content_mode: 儿童口述`、`child_ready: true` 保持；`updated` 改当天
4. 同步替换 `raw/sources/kids-narration/<前缀>-小星星讲述.md` 里的占位正文
5. 重跑 Step 8（export → sync → verify:story），此时 `narration_status` 应变
   `recorded`，`verify:story` 会核对 story 与 timeline-rail 两侧状态是否一致
6. 时间线已是 `recorded` 则不用再改；`verify:story` 会校验两侧一致

**红线**：不得为了"看起来完成"把占位页改成 recorded 措辞——exporter 靠
「占位状态/待回填/儿童口述记录位」三个关键词判定，改措辞等于伪造口述状态。

## 附录 · 可复制骨架（照抄字段，别通读既有故事反推）

用途：下列骨架覆盖 exporter / `verify:story` 会读的全部字段与小节。新故事从这里起步、只替换占位符即可，不必逐份通读既有 story 文件反推结构。

### source 页 · 史料提要

```yaml
---
type: source
id: source_<拼音>_historical_digest
title: <N> <故事名> 史料提要
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - <书目，如 三国志>
content_mode: 正史改写
child_ready: false
sources:
  - historical-digests/<前缀>-史料提要.md
---
```

### source 页 · 占位口述

```yaml
---
type: source
id: source_<拼音>_child_retelling
title: <N> <故事名> 小星星讲述
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - <书目，如 三国志>
content_mode: 儿童口述
child_ready: true
sources:
  - kids-narration/<前缀>-小星星讲述.md
---
```

正文固定写：「儿童口述记录位。当前为占位状态，待孩子真实讲述后回填转写内容。」

### event 页

```yaml
---
type: event
id: event_<拼音>_<年份>_<bce|ce>
title: <故事名>
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - source_<拼音>_historical_digest
  - source_<拼音>_child_retelling
year: <整数，负数=公元前>
period: <如 东汉末>
era: <楚汉篇|两汉篇|三国篇|魏晋篇>
event_type: <war|collapse|court|daily|dialogue|gathering|invention|march|medicine|cultural_exchange>
factions: []
people: [person_<拼音>]
places: [place_<拼音>]
content_mode: 正史改写
child_ready: true
map_required: true
certainty: high|medium|low
sources:
  - kids-narration/<前缀>-小星星讲述.md
  - historical-digests/<前缀>-史料提要.md
---
```

正文必备：`## 事件经过`、`## 历史意义`、`## 结果`、`## 为什么重要`、`## 亲子问题`（≥1）、`## 儿童讲述`。

### map-layer 页 · frontmatter

```yaml
---
type: map_layer
id: map_plan_<年份>_<ce|bce>_<拼音>
title: <N> <故事名> 地图计划
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - source_<拼音>_historical_digest
year: <同 event>
event: event_<拼音>_<年份>_<bce|ce>
display_type: place_story
certainty: high|medium|low
geojson_file: ""
map_bounds: [west, south, east, north]
related_factions: []
related_places: [place_<拼音>]
---
```

### map-layer 页 · 正文 17 节骨架

```markdown
## 地图目标
<一句话：孩子要在地图上看到什么>
## 页首导语
<一句话>
## 地图标题
<标题>
## 地图标题英文
<English Title>
## 焦点标签
<焦点>
## 先看地图
<一句话>
## 阅读抓手
- <抓手｜一句话>
## 地图阅读步骤
- <第一步>
## 年度标签
- <年份标签>
## 记忆锚点
- <锚点>
## 讲述脉络
- <四字标签>｜<一句话>（共 6-8 行）
## 地图注脚
<一句话>
## 图例
- route｜<中文标签>
## 地图注记
- region｜<区域注记>｜left: 56%; top: 26%
## 显示元素
- <说明>
## 不显示
- <说明>
## 儿童提示语
<一句话>
## 政权叠加
sanguo
## 场景标记
- place_<拼音>｜<副标题>｜capital
## 场景几何
（内嵌下面这个 json 代码块）
```

### 场景几何 · 最小合法 JSON（可直接改用）

以落点 `(lng, lat)` 为锚取三点折线：`[lng-0.015, lat+0.002]`、`[lng, lat-0.005]`、`[lng+0.015, lat-0.012]`（保证 3 顶点、有方向感、落在 bounds 内；首尾不必是真实道路）。下例锚定洛阳 (112.45, 34.615)：

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "properties": { "id": "story-route", "kind": "route", "title": "Luoyang Palace Night" },
      "geometry": {
        "type": "LineString",
        "coordinates": [[112.435, 34.617], [112.45, 34.61], [112.465, 34.603]]
      }
    }
  ]
}
```

⚠️ JSON 字符串里**不能换行**：`title` 等字段必须写成单行（本次误在 title 里加换行，直接破坏 JSON）。

### child-story 页

```yaml
---
type: child_story
id: story_<拼音>_age7
title: <故事名>：<副题>
event: event_<拼音>_<年份>_<bce|ce>
age_level: 7
content_mode: 儿童改写
child_ready: true
# 星槎星宿图谱的标签，闭集：人物 / 山河/都城 / 器物/发明 / 制度/战事 / 典故
# （故事不写「诗文」——那条标签专属诗页）。写词汇表之外的词，导出直接硬失败。
tags: [人物, 典故]
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - source_<拼音>_historical_digest
  - source_<拼音>_child_retelling
---
```

### parent-note 页

```yaml
---
type: parent_note
id: note_<拼音>_<年份>
title: <故事名> 家长说明
event: event_<拼音>_<年份>_<bce|ce>
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - source_<拼音>_historical_digest
---
```

正文必备：`## 本节学习目标`、`## 建议讲法`、`## 正史支点`、`## 正史与文学区分`、`## 地图提示`、`## 适合追问孩子的问题`（**至少 3 条**，`verify:story` 硬性检查条数）。

### place 页

```yaml
---
type: place
id: place_<拼音>
title: <地名>
name: <地名>
review_status: draft
certainty: high|medium|low
modern_location: <今地名>
lat: <纬度，18-54>
lng: <经度，73-135>
map_label: <地图短名>
source_refs:
  - source_<拼音>_historical_digest
---
```

### person 页

```yaml
---
type: person
id: person_<拼音>
title: <人名>
name: <人名>
review_status: draft
roles: [<首要身份>]
source_refs:
  - source_<拼音>_historical_digest
created: YYYY-MM-DD
updated: YYYY-MM-DD
---
```

### faction 页

```yaml
---
type: faction
id: faction_<拼音>
title: <势力名>
name: <势力名>
review_status: draft
color: "#rrggbb"
source_refs:
  - source_<拼音>_historical_digest
---
```

（绝大多数故事 `factions: []`，没有 faction 页就不需要这段。）

## 完成报告格式（诚实状态语言）

结束时按完成契约报告，二选一：

- **完成**：列出导出文件、同步文件数、`verify:story` 结果、测试结果、浏览器验证证据
- **未完成**：明确停留层级——仅时间线占位 / 仅 source ingest / story bundle 草稿未注册 / 已注册导出失败（附报错）/ 已导出未同步 / `verify:story` 有 ✗（附具体项）

**收工前顺手两件事**（否则下一个 agent 会看到过时数字）：
1. 更新 `AGENTS.md` 的活计数器两行（`story_000`–`story_0NN`、`milestone 已用至 ms_0NN`），保持「截至 <本次编号>」口径。
2. 若本次新增了 source/entity 的新命名惯例或踩到新坑，把可复用的写进对应 skill，而不是新建说明文档。

报告必须包含这三行，缺一视为没做完：

```text
导出：Exported N history story bundle(s) successfully.
同步：Synced N history export file(s)
完整性：verify:story <story_id> → RESULT: PASS
```
