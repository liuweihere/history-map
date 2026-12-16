# 诗人与诗页可复制骨架（唯一结构来源）

> 所有 YAML frontmatter **严禁写 `#` 注释**（`AGENTS.md` 硬约束 #11）。`lat`、`lng` 与表格年份写裸数字。

## 1. 生平考订（入口 A）

- L1：`wiki/raw/sources/historical-digests/<诗人>-生平考订.md`（含 `# <诗人> · 生平考订（史料提要）` 及 `## 生卒`、`## 字号别名`、`## 仕历`、`## 分期与代表年` 四节）。
- L2：`wiki/wiki/sources/<诗人>-生平考订.md`：

```markdown
---
type: source
id: source_<拼音>_life_chronology
title: <诗人> 生平考订
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - <正史列传或年谱书名，如 旧唐书·王维传>
content_mode: 正史考订
child_ready: false
sources:
  - historical-digests/<诗人>-生平考订.md
---

# <诗人> 生平考订

<说明所据史传年谱、支撑人物页哪些字段与足迹分期。>

## 生卒
- **生年**：...
- **卒年**：...
- **人物页取值**：`lifespan: <生年>-<卒年>`，`dynasty_label: <朝代>`。

## 字号别名
- **字**：...（`courtesy_name: <字>`）
- **号 / 世称**：...（`aliases: [...]`）

## 仕历
- **<年份>（<年号>）**：...

## 分期与代表年
- **<分期名>（<起止年>）**：...；代表年 **<整数年>**。
```

## 2. 诗目与系年（表头 8 列逐字固定）

- L1：`wiki/raw/sources/historical-digests/<诗人>-诗目与系年.md`（含 `## 底本与核对状态`、`## 系年线索`、`## 存疑`）。
- L2：`wiki/wiki/sources/<诗人>-诗目与系年.md`（骨架站也可登记为 `诗题=—`、`poem_id=—`、`足迹=进`）：

```markdown
---
type: source
id: source_<拼音>_poem_catalog
title: <诗人> 诗目与系年
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - 75+80 汇编
  - <别集笺注或年谱书名>
content_mode: 正史考订
child_ready: false
sources:
  - historical-digests/<诗人>-诗目与系年.md
---

# <诗人> 诗目与系年

<说明名下诗目的系年、写作时地与题材考订口径。>

## 诗目与系年

| 诗题 | poem_id | 年份 | 年份可信度 | 写作时地 | place_id | 足迹 | 依据与异说 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| <诗题1> | poem_<诗题1>_<作者> | 717 | medium | 长安 | place_changan | 进 | <年谱/内证依据；题材：思乡、节日> |
| <诗题2> | poem_<诗题2>_<作者> | 748 | low | 写作地待考 | — | 不进 | 代表年 748（据晚年隐居期取中段），不主张确作于此年；无作地内证；题材：山水 |

## 底本与核对状态

- 底本为《小学生必背古诗词 75+80 首》汇编（华语教学出版社 2014 年版），只取诗文正文（ADR 0001）。
- 底本 #N《<诗题1>》：p.<印刷页>（部编版<X年级X册>），已逐字核对 YYYY-MM-DD。

## 存疑

- <课本与底本异文或系年多说取舍；无则写「无」>
```

## 3. 诗页 `wiki/wiki/entities/poems/<诗题>.md`

`tags` 必含 `诗文`；主题闭集（`人物` / `山河/都城` / `器物/发明` / `制度/战事`）与题材闭集（`山水` / `送别` / `思乡` / `边塞` / `咏物` / `田园` / `怀古` / `讽喻` / `羁旅` / `节日` / `哲理` / `爱国`）按实选填。正文**只允许 `## 原文` 一个二级小节**：

```markdown
---
type: poem
id: poem_<诗题拼音>_<作者拼音>
title: <诗题>
author: <诗人>
author_id: person_<作者拼音>
base_text: 75+80 汇编 p.<印刷页>（部编版<X年级X册>），已逐字核对 YYYY-MM-DD
review_status: draft
child_ready: true
created: YYYY-MM-DD
updated: YYYY-MM-DD
tags: [诗文, 山水]
source_refs: [source_<作者拼音>_poem_catalog]
---

# <诗题>

## 原文

<第一句，>
<第二句。>
<第三句，>
<第四句。>
```

## 4. 人物页 `wiki/wiki/entities/people/<诗人>.md`

B 档零站诗人省略 `## 足迹` 小节；A 档诗人 `## 足迹` 表头 8 列逐字固定（第 3 列为 `写作地`，`地点可信度` 为 `low` 时须写 `大致<地名>`）：

```markdown
---
type: person
id: person_<拼音>
title: <诗人>
name: <诗人>
courtesy_name: <字>
lifespan: <生年>-<卒年>
dynasty_label: <如 唐 / 北宋>
aliases: [<字号1>, <世称2>]
poem_ids: [poem_<诗1>_<作者>, poem_<诗2>_<作者>]
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs: [source_<拼音>_life_chronology, source_<拼音>_poem_catalog]
period: <如 盛唐>
era: <如 唐诗篇>
roles: [诗人]
keywords:
  - <代表诗题>
events: []
content_mode: 正史考订
child_ready: true
certainty: high
tags: [人物, <朝代>]
related: [<诗题1>, <诗题2>]
sources: [historical-digests/<诗人>-生平考订.md, historical-digests/<诗人>-诗目与系年.md]
---

# <诗人>

## 一句

<面向 6–7 岁孩子的一句人物记忆锚点。>

## 足迹

| 年份 | 年份可信度 | 写作地 | place_id | 地点可信度 | 类型 | 诗 | 一句 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 701 | high | 蒲州（今山西永济） | place_puzhou | medium | 骨架站 | — | 出生在黄河东岸的蒲州 |
| 717 | medium | 长安（今陕西西安） | place_changan | high | 诗文站 | poem_<诗1>_<作者> | <代表诗句，不带句末句号> |
```

## 5. 地点页（写作地最小集）`wiki/wiki/entities/places/<地名>.md`

```markdown
---
type: place
id: place_<拼音>
title: <地名>
name: <地名>
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs: [source_<作者拼音>_poem_catalog]
period: <朝代>
era: <如 唐诗篇>
lat: <纬度 18-54>
lng: <经度 73-135>
map_label: <地图短名>
modern_location: <今省市县>
certainty: high
content_mode: 正史考订
tags: [地点, <朝代>]
---

# <地名>

## 说明

<古地名方位、今地对应与坐标取值依据。>
```
