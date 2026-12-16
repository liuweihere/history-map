# 故事包页面可复制骨架（唯一结构来源）

> 所有 YAML frontmatter **严禁写 `#` 注释**（`AGENTS.md` 硬约束 #11）。`year`、`age_level`、`lat`、`lng` 写裸数字不加引号。

## 1. L2 `source` 页 · 史料提要 `wiki/wiki/sources/<前缀>-史料提要.md`

```yaml
---
type: source
id: source_<拼音>_historical_digest
title: <N> <故事名> 史料提要
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - <直接载有本事的主轴原典·篇名，如 世说新语·言语>
content_mode: 正史改写
child_ready: false
sources:
  - historical-digests/<前缀>-史料提要.md
---
```

## 2. L2 `source` 页 · 占位口述 `wiki/wiki/sources/<前缀>-小星星讲述.md`

`source_refs` 指向本故事的 `_historical_digest`（不写 `女儿口述`，讲述状态由正文占位词自动判定）：

```yaml
---
type: source
id: source_<拼音>_child_retelling
title: <N> <故事名> 小星星讲述
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - source_<拼音>_historical_digest
content_mode: 儿童口述
child_ready: true
sources:
  - kids-narration/<前缀>-小星星讲述.md
---
```

占位正文固定写：`儿童口述记录位。当前为占位状态，待孩子真实讲述后回填转写内容。`

## 3. L3 `event` 页 `wiki/wiki/entities/events/<前缀>.md`

- `era` 现行取值：`楚汉篇` / `两汉篇` / `三国篇` / `魏晋篇`
- `event_type` 现行取值：`war` / `collapse` / `court` / `daily` / `dialogue` / `gathering` / `invention` / `march` / `medicine` / `cultural_exchange`

```yaml
---
type: event
id: event_<拼音>_<年份>_<bce|ce>
title: <故事名，同年多故事时须与时间线事件列逐字一致>
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - source_<拼音>_historical_digest
  - source_<拼音>_child_retelling
year: <整数，负数=公元前>
period: <如 东晋>
era: <如 魏晋篇>
event_type: <取上表一词>
factions: []
people:
  - person_<拼音>
places:
  - place_<拼音>
content_mode: 正史改写
child_ready: true
map_required: true
certainty: high
sources:
  - kids-narration/<前缀>-小星星讲述.md
  - historical-digests/<前缀>-史料提要.md
---
```

正文必备小节（`## 结果` 与 `## 为什么重要` 用纯文本，勿含 `**` 或反引号）：
`# <标题>`、`## 事件经过`、`## 历史意义`、`## 结果`、`## 为什么重要`、`## 亲子问题`（列表 ≥1）、`## 儿童讲述`。

## 4. L3 `map-layer` 页 `wiki/wiki/entities/map-layers/<前缀>-地图计划.md`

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
certainty: high
geojson_file: ""
map_bounds: [west, south, east, north]
related_factions: []
related_places:
  - place_<拼音>
---
```

正文 17 节完整骨架（`## 政权叠加` 仅需区分两方以上政权时填 `chuhan` 或 `sanguo`，单方或个人轶事省略该节；JSON `title` 单行禁换行）：

````markdown
## 地图目标
<一句话：孩子要在地图上看到什么>
## 页首导语
<一句话>
## 地图标题
<标题>
## 地图标题英文
<English Title>
## 焦点标签
<焦点短词>
## 先看地图
<一句话>
## 阅读抓手
- <抓手>｜<一句话>
## 地图阅读步骤
- <第一步>
- <第二步>
## 年度标签
- <朝代纪年>
- <典故或主题短签>
## 记忆锚点
- <一句可诵读的原典点睛短句>
- <核心成语或名句>
## 讲述脉络
- 困境开局｜<一句话>
- 形势展开｜<一句话>
- 转折出现｜<一句话>
- 高潮时刻｜<一句话>
- 收尾定格｜<一句话>
- 成语点题｜<一句话>
## 地图注脚
<一句话说明示意图坐标与出处>
## 图例
- capital｜<主落点说明>
- route｜<路线说明>
## 地图注记
- region｜<区域或风物注记>｜left: 56%; top: 26%
## 显示元素
- <说明>
## 不显示
- <说明>
## 儿童提示语
<一句话>
## 场景标记
- place_<拼音>｜<副标题>｜capital
## 场景几何
```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "properties": { "id": "story-route", "kind": "route", "title": "Scene Route" },
      "geometry": {
        "type": "LineString",
        "coordinates": [[112.435, 34.617], [112.45, 34.61], [112.465, 34.603]]
      }
    }
  ]
}
```
````

## 5. L3 `child-story` 页 `wiki/wiki/synthesis/child-stories/<前缀>-age7.md`

`tags` 闭集（故事禁填 `诗文` 与题材词，填错导出硬失败）：`人物`、`山河/都城`、`器物/发明`、`制度/战事`、`典故`。

```yaml
---
type: child_story
id: story_<拼音>_age7
title: <故事名>：<副题>
event: event_<拼音>_<年份>_<bce|ce>
age_level: 7
content_mode: 儿童改写
child_ready: true
tags: [人物, 典故]
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - source_<拼音>_historical_digest
  - source_<拼音>_child_retelling
---
```

正文：200–500 字儿童故事（`# <标题>` 开头）。

## 6. L3 `parent-note` 页 `wiki/wiki/synthesis/parent-notes/<前缀>-家长说明.md`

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

正文必备 6 小节：`## 本节学习目标`、`## 建议讲法`、`## 正史支点`、`## 正史与文学区分`（非空列表或段落，导出至前台「给家长展开」）、`## 地图提示`、`## 适合追问孩子的问题`（**至少 3 条列表**）。

## 7. 实体页（`place` / `person` / `faction`）

```yaml
---
type: place
id: place_<拼音>
title: <地名>
name: <地名>
review_status: draft
certainty: high
modern_location: <今省市县>
lat: <纬度 18-54>
lng: <经度 73-135>
map_label: <地图短名>
source_refs:
  - source_<拼音>_historical_digest
---
```

```yaml
---
type: person
id: person_<拼音>
title: <人名>
name: <人名>
review_status: draft
roles: [<首要身份>]
events:
  - event_<拼音>_<年份>_<bce|ce>
source_refs:
  - source_<拼音>_historical_digest
created: YYYY-MM-DD
updated: YYYY-MM-DD
---
```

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

## 8. 导出器注册片段 `wiki/scripts/export-history-data.ts`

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
