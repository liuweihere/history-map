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

**查重（必须第一步，防重复录入）**——故事名、时间线、注册表三处核对：

```bash
grep "<故事名>" wiki/wiki/synthesis/curriculum/小星星历史时间线.md   # 时间线已有？
grep -il "<故事名>\|<拼音>" wiki/scripts/export-history-data.ts     # 已注册？
ls wiki/06_Exports/json/ | grep <拼音>                               # 已导出？
```

- 已在系统 → 转为"已有故事的处理"：核对用户意图是修订（改内容）、回填
  （补真实口述）、还是误触发（报告现状即结束），**绝不新建第二套文件**
- 同名不同故事（如多个"望梅止渴"变体）→ 先向用户确认是否同一故事

**外部材料落位（材料导入路径）**：

| 用户材料 | 落到 | content_mode |
|---|---|---|
| 亲子口述/少儿图书摘录/视频转述 | `raw/sources/kids-narration/<前缀>-小星星讲述.md`（真实内容直接替换占位） | 儿童口述 |
| 讲述提纲/家长记录 | `raw/sources/teaching-notes/<前缀>-亲子讲述提纲.md` | 正史改写 |
| 史料文本/学术材料 | `raw/sources/historical-digests/<前缀>-史料提要.md`（agent 再考订补全） | 正史改写 |

**史实底座（历史学家角色，材料不足时补齐或代笔）**：

- 主年份/时代考证 → 正史出处（《史记》《汉书》《后汉书》《三国志》《世说新语》
  《资治通鉴》等），标注史料边界与 `certainty`
- 事实校准红线：不得虚构史料出处；年份/人名/地名拿不准就标 `certainty: low`
  并写明推定依据；禁止 AI 自动判定史实真伪（`wiki/purpose.md`）
- 产出 `raw/sources/historical-digests/前XXX-故事名-史料提要.md`（含原典引文）
- 无用户材料时（故事名触发）：跳过 kids-narration 与 teaching-notes 的 raw
  （但占位口述**页**仍要建，见 Step 3）

## Step 1 · 编号与命名锁定（开工一次定死，全链路不改口）

先查实况（不要信文档写死的编号）：

```bash
grep -c "storyId" wiki/scripts/export-history-data.ts      # 现有故事数
ls wiki/06_Exports/json/ | grep story-                      # 实际导出
grep -o "ms_[0-9]*" wiki/wiki/synthesis/curriculum/小星星历史时间线.md | tail -1  # milestone 最大值
```

定死这组值并全程沿用：

```text
story id    : story_<NNN>_<拼音全拼下划线>       # NNN = 当前最大编号+1（story_017 起）
主年份      : <负数=公元前>                        # 必须已存在于时间线（Step 2 核对）
文件前缀    : 前<N>-故事名（公元前）/ <N>-故事名（公元后）
event id    : event_<拼音>_<年份>_<bce|ce>
map_plan id : map_plan_<年份>_<ce|bce>_<拼音>
child id    : story_<拼音>_age7
note id     : note_<拼音>_<年份>
source ids  : source_<拼音>_historical_digest / _reading_note / _child_retelling（/ _shiji_primary 如有原典）
输出文件    : event_<拼音>_<年份>_<bce|ce>.json / story-<NNN>-<拼音>.json
```

## Step 2 · 时间线占位（先占坑，不点亮）

`wiki/wiki/synthesis/curriculum/小星星历史时间线.md`（表格 10 列，表头：`年份|时代|事件|时间轴提示|地图变化|结果|孩子要理解|故事状态|story_id|milestone_id`）：

- 先搜故事名/同年份行：有占位 → 复用该行（录入后点亮它）；无 → 在正确年代区间按年份顺序插新行
- 新行格式（分量为 planned 期占位）：

```markdown
| <年份> | <时代如"东汉末"> | <孩子能记住的故事名> | <一句提示> | <一句地图变化> | <一句结果> | <一句孩子要理解的> | planned |  | ms_<下一个编号> |
```

- **主年份若时间线里没有行**：加占位行（这本身就是导出硬校验要求的 `Timeline is missing year` 预防）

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

frontmatter（过 `eventFrontmatterSchema`）：

```yaml
---
type: event
id: event_<拼音>_<年份>_<bce|ce>
title: <故事名>
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:            # 必须包含 Step 3 全部 source 页 id
  - source_<拼音>_historical_digest
  - source_<拼音>_child_retelling
  - source_<拼音>_reading_note
year: <整数，负数=公元前>
period: <如 东汉末>
era: <如 三国篇>        # 现行取值：楚汉篇/两汉篇/三国篇/魏晋篇
event_type: <一个词>     # 现行取值：war/collapse/court/daily/dialogue/gathering/invention/march/medicine/cultural_exchange
factions: []             # faction id 数组（无则空）
people: [person_xxx]     # person id 数组，至少 1
places: [place_xxx]      # place id 数组（场景标记的 place_id 必须都在这里）
content_mode: 正史改写
child_ready: true
map_required: true
certainty: high|medium|low
sources:                # raw 相对路径数组（每条必须被某 source 页 sources: 暴露）
  - kids-narration/<前缀>-小星星讲述.md     # 占位口述 raw（最小闭环必含）
  - historical-digests/<前缀>-史料提要.md
causes: [<成因一句>]    # 可选
effects: [<后果一句>]   # 可选
---
```

正文必备小节（exporter 硬校验，缺一即挂）：`# 标题`、`## 事件经过`、`## 历史意义`、`## 结果`、`## 为什么重要`、`## 亲子问题`（列表 ≥1）、`## 儿童讲述`（正文段落）。

### 4b · map-layer 页 `wiki/wiki/entities/map-layers/前XXX-地图计划.md`

frontmatter（过 `mapLayerFrontmatterSchema`）：

```yaml
---
type: map_layer
id: map_plan_<年份>_<ce|bce>_<拼音>
title: <N> <故事名> 地图计划
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - source_<拼音>_historical_digest      # requiredMapSourceIds 对应项必须在此
year: <同 event>
event: event_<拼音>_<年份>_<bce|ce>
display_type: place_story  # 现行主流；行军/撤退类故事可用 retreat_corridor
certainty: high|medium|low
geojson_file: ""
map_bounds: [west, south, east, north]   # 覆盖全部落点+缓冲；缺省会用中国全景
related_factions: []
related_places: [place_xxx]
---
```

17 个必备小节：`地图目标`、`页首导语`、`地图标题`、`地图标题英文`、`焦点标签`、`先看地图`、`阅读抓手`、`地图阅读步骤`、`年度标签`、`记忆锚点`、`讲述脉络`、`地图注脚`、`图例`、`地图注记`、`显示元素`、`不显示`、`儿童提示语` + 2 个数据小节：`场景标记`、`场景几何`。

**`讲述脉络`（硬格式，6-8 行）**：

```markdown
## 讲述脉络

- 困境开局｜<一句话>
- 转折出现｜<一句话>
- 高潮时刻｜<一句话>
- 收尾定格｜<一句话>
- 成语点题｜<一句话>
```

（全角 `｜`，标签建议四字；按孩子复述顺序：困境 → 高潮 → 收尾 → 成语点题）

**`场景标记`**：`- place_<拼音>｜<副标题>｜capital|uprising`，place_id 必须在 event 页 `places` 列表。

**`场景几何`**：内嵌 ```json 代码块，GeoJSON FeatureCollection，只放 `route`（详见 history-map-geodata skill）。

`图例` 行格式：`- key｜label`（如 `- route｜行军路线`）。`地图注记` 行格式：`- kind｜文本｜lng, lat`（kind 现行取值：context/route/label/place——参考既有故事页）。

### 4c · child-story 页 `wiki/wiki/synthesis/child-stories/前XXX-age7.md`

frontmatter（过 `childStoryFrontmatterSchema`）：`type: child_story`、`id: story_<拼音>_age7`、`title: <故事名>：<副题>`、`event: <event id>`、`age_level: 7`、`content_mode: 儿童改写`、`child_ready: true`，其余同基础字段；`source_refs` 必须含全部 source 页 id。
正文 = 给 7 岁孩子的完整故事（开场钩子、拟声词、对话体、结尾一个温和提问；200-500 字；不写史实争议）。

### 4d · parent-note 页 `wiki/wiki/synthesis/parent-notes/前XXX-家长说明.md`

frontmatter（过 `parentNoteFrontmatterSchema`）：`type: parent_note`、`id: note_<拼音>_<年份>`、`event: <event id>`，其余同基础。
正文必备小节：`## 本节学习目标`、`## 建议讲法`、`## 正史支点`、`## 正史与文学区分`、`## 地图提示`、`## 适合追问孩子的问题`（列表，exporter 硬校验）。

## Step 5 · 实体页（只补故事真正用到的）

门槛（`wiki/schema.md` Entity Creation Threshold）：跨两个以上故事复用 / 当前故事的关键理解节点 / 被地图或导出字段直接引用。三者皆无 → 留在事件页，不建页。

**person 页** `wiki/wiki/entities/people/<人名>.md`（过 `personFrontmatterSchema`）：`type: person`、`id: person_<拼音>`、`name: <人名>`、`roles: [<首要身份>]`，`source_refs` 至少 1 项（可用 source 页 id 或书目）。
已存在的人物页：`events` 列表加新 event id、`keywords` 补关键词、正文事件列表补 `[[文件名]]` 链接（见 `wiki/README.md` Step 5）。

**place 页** `wiki/wiki/entities/places/<地名>.md`（过 `placeFrontmatterSchema`）：`type: place`、`id: place_<拼音>`、`name: <地名>`、`certainty: high|medium|low`、`lat: <纬度，中国 18-54>`、`lng: <经度，中国 73-135>`、`map_label: <地图短名>`，加 `modern_location: <今地名>`。**lat 纬度在前、lng 经度在后，写反必挂。**
已存在的地点页：补齐缺失坐标字段；「历史事件」小节补新事件 `[[链接]]`。

**faction 页** `wiki/wiki/entities/factions/<势力名>.md`（过 `factionFrontmatterSchema`）：`type: faction`、`id: faction_<拼音>`、`name: <势力名>`、`color: "<hex>"`，`source_refs` 至少 1 项。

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

## Step 7 · 点亮时间线

仅当 Step 2-6 全部完成且导出成功后：时间线行改 `recorded` + 填 `story_id`。此前保持 `planned`（Recorded Gate，见完成契约）。

## Step 8 · 导出、同步、验收

转 `history-export-verify` skill 执行（命令序列、校验门故障对照、浏览器验收、完成报告格式）。

## 完成报告格式（诚实状态语言）

结束时按完成契约报告，二选一：

- **完成**：列出导出文件、同步文件数、测试结果、浏览器验证证据（截图/描述）
- **未完成**：明确停留层级——仅时间线占位 / 仅 source ingest / story bundle 草稿未注册 / 已注册导出失败（附报错）/ 已导出未同步
