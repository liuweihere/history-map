---
name: history-poet-ingest
description: >-
  诗人录入与诗作补录：建立诗人生平考订、诗目与系年、人物页、诗页与足迹，向已有诗人诗单
  追加诗作，核对 75+80 底本正文，执行足迹导出与 verify:footprint 验收排障。
---

# 诗人录入与诗作补录管线（poet & poem ingest）

前置必读：仓库根 `AGENTS.md`（常驻硬约束、编号命名口径与自动驾驶停机条件）。
规格依据：`docs/specs/0001-poet-footprint.md`（下文 `§N` 均指该规格）。
关联指针：地点坐标考证转 `.cursor/skills/history-map-geodata/SKILL.md`「坐标考证方法」；导出锁与沙箱环境排障转 `.cursor/skills/history-export-verify/SKILL.md`。

## 入口分流与自动驾驶（§10.1）

收到「录入诗人 X」「X 的足迹」或「给 X 录〈某诗〉」，**唯一分流判据**是检查 `wiki/wiki/entities/people/<姓名>.md` 是否存在：

| 实况 | 入口 | 动作范围 |
|---|---|---|
| `people/<姓名>.md` 不存在 | **入口 A · 诗人录入** | 建 2 份素材 + 2 份来源页（`生平考订` + `诗目与系年`）+ 人物页 + 诗页集 + 写作时地地点页 |
| `people/<姓名>.md` 已存在（含 `poem_ids` 或 `## 足迹`） | **入口 B · 诗作补录** | 只建新诗页、在既有 `诗目与系年` 追加行、在 `poem_ids` 追加 id；通过 Step 4 五步判据时按年份升序插入新站点（保持既有分层页与既有站点行不变） |

> 若 `people/<姓名>.md` 已存在但仅为无 `poem_ids` / 无 `## 足迹` 的故事人物页，按 `AGENTS.md` 停机条件 #1（查重命中且意图待定）停下确认，不擅自覆盖或建第二份人物页。

除 `AGENTS.md` 四类停机条件外，**一次跑完 Step 0→5，中途不请求确认**。默认值：

| 决策点 | 默认取值 |
|---|---|
| 选诗范围 | 未指定篇目时，取 75+80 底本中该诗人名下全部古诗（宋词暂不收：长调断句与一行一句契约冲突） |
| 底本核对 | 用 PyMuPDF 渲染底本对应页读图逐字核对；无法读图核对时标 `待逐字核对` |
| 站点形态 | 只建诗文站（骨架站与零站降级契约见 §2.2 / §4.4 / §10.5，默认不建） |
| 导出与时间线 | 目录自动扫描，不动 `export-history-data.ts`、不动时间线里程碑、不动 `site/` 代码 |

## Step 0 · 实况盘点与查重

开工前盘点实况（派生命令与文件命名约束见 `AGENTS.md`）：

```bash
ls wiki/wiki/entities/people/<姓名>.md 2>/dev/null               # 判入口 A / 入口 B
grep -rn "poem_<诗题拼音>" wiki/wiki/entities/poems/              # 查诗 id 是否已存在
ls wiki/wiki/entities/poems/ | grep "<诗题>"                     # 查跨作者同题文件
ls wiki/wiki/entities/places/                                    # 查可复用地点页
```

- 新诗页统一落 `wiki/wiki/entities/poems/`（`entities/` 根下旧 `垓下歌.md`、`夏日绝句.md` 为历史遗留 `type: entity`，不进导出）。

**完成判据**：入口（A 或 B）已定；每首待录诗的 `poem_<诗题拼音>_<作者拼音>` 与文件名无冲突；复用与待建的 `place_<拼音>` 清单已列齐。

## Step 1 · 底本核对与系年考订

### 1a · 底本逐字核对（ADR 0001）

底本为 `wiki/raw/sources/classical-texts/` 下的《小学生必背古诗词 75+80 首》扫描 PDF（纯图像无文字层，印刷页码须人工读图登记）。用 Python `fitz`（PyMuPDF）把目录页与目标诗页渲染到临时目录（如 `/tmp`，不写入仓库）后读图核对：

```bash
python3 -c 'import fitz, glob; doc = fitz.open(glob.glob("wiki/raw/sources/classical-texts/*75+80*.pdf")[0]); doc[<pdf_page_0based>].get_pixmap(dpi=150).save("/tmp/poem_page.png")'
```

- **只取诗文正文**，保留一行一句与句末全角标点。
- **课本优先**：底本用字与现行部编版小学语文课本不同时，诗页正文取部编版课本用字，异文记入 `诗目与系年` 的 `## 存疑`。
- **`base_text` 格式**（诚实原则见 `AGENTS.md` 硬约束 #5）：
  - 已读图核对：`75+80 汇编 p.<印刷页码>（部编版<X年级X册>），已逐字核对 YYYY-MM-DD`（非课本篇目括号内写 `75+80 拓展篇目`）。
  - 未核对：`75+80 汇编（底本已到位，待逐字核对）`。

### 1b · 生平、系年与写作时地考订（历史学家角色）

- 锚定正史列传、年谱、别集笺注与诗内自证（诗题、序跋、立足点句）。
- 严格区分**写作时地**（写诗时人实际所在地，足迹里唯一可连线的坐标）与**诗中地名**（遥望、追忆或送别去向，ADR 0004）。
- 底本「拓展」段编者之说仅作系年线索：写成事实性摘要并标印刷页码（如 `底本 p.34 记为 726 年扬州（编者据《秋夕旅怀》推定）`）。能与史传/年谱/诗内自证交叉印证 → `high`；仅底本旁证推定 → `medium`；学界主流异说并存无法裁断 → `low`。

**完成判据**：每首诗的正文逐字稿、`base_text`、整数系年（或 `—`）、`年份可信度`、写作时地 `place_id`（或 `写作地待考`）及考订依据均已定稿。

## Step 2 · 人物级分层落盘（§10.2–§10.3）

- **入口 A**：新建两份素材与两份来源页，结构照抄「附录 · 生平考订」与「附录 · 诗目与系年」：
  1. `wiki/raw/sources/historical-digests/<诗人>-生平考订.md` ↔ `wiki/wiki/sources/<诗人>-生平考订.md`（`source_<拼音>_life_chronology`）：考订生卒年、字号别名、仕历与人生分期，作为人物页身份行与人物检索别名的唯一上游。
  2. `wiki/raw/sources/historical-digests/<诗人>-诗目与系年.md` ↔ `wiki/wiki/sources/<诗人>-诗目与系年.md`（`source_<拼音>_poem_catalog`）：一位诗人只设一张 8 列诗目表，名下全部诗作同页维护。
- **入口 B**：在既有 `<诗人>-诗目与系年` 的素材与来源页追加新诗考订、表格行与底本核对记录，更新来源页 `updated`。

`## 诗目与系年` 8 列表语义规则（表头照抄附录）：

- 按年份升序排列，无年份行排末尾（`年份` 与 `年份可信度` 均填 `—`）；`年份` 只写整数（公元前为负数），不写区间或「约」。
- 空缺单元格统一写全角破折号 `—`；单元格内不含未转义 `|`。
- `足迹` 列取值仅 `进` / `不进` / `待考`：`进` 对应人物页一个站点；`不进` 为刻意只进诗单（同年次选、区间无单年、长诗节选、`写作地待考`）；`待考` 为尚未考订完（不入 `poem_ids`）。
- `依据与异说` 写出原句内证、年谱笺注与异说取舍。

**完成判据**：`wiki/wiki/sources/<诗人>-诗目与系年.md` 内有且仅有一张 8 列表，覆盖待写入 `poem_ids` 的全部诗作，无空单元格、无 `待考` 项混入 `poem_ids`。

## Step 3 · 诗页与写作时地地点页（§10.4、§10.6）

- **诗页** `wiki/wiki/entities/poems/<诗题>.md`：结构照抄「附录 · 诗页」。正文只设 `# <诗题>` 与 `## 原文` 一个二级小节；一行一句，每行末字带全角标点（`，。？！`），无空行、无序号。
- **地点页** `wiki/wiki/entities/places/<地名>.md`：
  - **一地名一页，复用优先**：先按古地名与 `modern_location` 核对 `entities/places/`，命中即复用；若既有故事地点页缺足迹所需字段，按附录地点页补齐 `id`、`lat`、`lng`、`map_label`、`modern_location`、`certainty`（缺 `id` 或坐标不会被地点索引收录）。保持无朝代后缀的单一地名（既有 `洛阳.md` / `洛阳-东汉.md` 为历史遗留，不迁移、不开新例）。
  - 新建时结构照抄「附录 · 地点页（诗作最小集）」，坐标考证按 `history-map-geodata`「坐标考证方法」执行（拿不准取城市级坐标 + `certainty: low` + `modern_location` 说明）。`写作地待考` 不建地点页。

**完成判据**：全部新诗页已落 `entities/poems/` 且句末全角标点齐全；`诗目与系年` 表中**全部非 `—` 的 `place_id`**（含 `足迹=进` 与已知作地的 `足迹=不进` 行）均在 `entities/places/` 存在且具备合法中国范围坐标（`18≤lat≤54`、`73≤lng≤135`）。

## Step 4 · 站点落位与人物页更新（§10.5）

每首诗按顺序过**六步准入判据**，全部通过才写入人物页 `## 足迹` 表格：

1. **作者可考**：诗页 `author_id` 与人物页 `id` 一致。
2. **年份可辩护**：有单一整数代表年。`年份可信度` 取 `high`/`medium` 时参与足迹连线（`connects=true`）；取 `low` 时 `connects=false` 不参与足迹连线（ADR 0002），在地图舞台以空心点呈现且不锁年（§4.7.2），跨过它的相邻可连线站之间自动画虚线。无单一代表年（`—`）只进诗单。
3. **写作时地可辩护**：能落到具体 `place_id`（非诗中地名）；`地点可信度` 为 `low` 的站仍参与连线，`写作地` 须标「大致」（ADR 0002）。`写作地待考` 只进诗单。
4. **年份未被占用**：`## 足迹` 要求**年份严格升序且不重复**（ADR 0011）。同一年已有站点时，只留最能代表该年的一首进 `## 足迹`，其余标 `不进` 只入 `poem_ids`（在抽屉「其他诗 · N 首」折叠区可达），取舍记入 `诗目与系年`。
5. **地点不得与相邻站相同**：新站的 `place_id` 若与**前后相邻**站相同，同一段停留只许一首进足迹，其余标 `不进` 只入 `poem_ids`（ADR 0014）。判据是操作化的——相邻两行 `place_id` 相同即违规；被别的站隔开的两次停留可以各立一站（如杜甫 751 与 757 的长安）。同城两站会叠成一点并产出零长度折线，本规则从数据侧拦掉。
6. **升序插行**：按年份严格升序写入人物页 `## 足迹` 8 列表（结构照抄「附录 · 人物页」），表头逐字不动；坐标唯一来源为地点页。

人物页维护要点：

- `poem_ids` 收录该诗人全部已上线诗页 id（含站点诗与「其他诗」）。
- `search_keys` 由导出器从 `name` ∪ `courtesy_name` ∪ `aliases` 自动合并去重（首项恒为 `name`）。

**完成判据**：人物页 `poem_ids` 与该诗人诗页集合逐一对应，`## 足迹` 年份严格升序无重复。

## Step 5 · 单轮导出、同步与验收（§10.8、§5.4）

诗不占时间线里程碑（ADR 0003），**单轮导出即终态**（连跑两次 `export:history` 可确认产物幂等零 diff）：

```bash
cd wiki && npm run export:history                                   # 1 导出（自动扫描 poems / people / places）
cd ../site && npm run sync:data                                     # 2 同步到 site/public/data/generated
cd ../wiki && npm run verify:footprint -- person_<拼音> --strict    # 3 九项数据完整性与诗目机检（必带 --strict）
cd ../wiki && npm test                                              # 4 导出与校验回归测试
cd ../site && npm test                                              # 5 站点测试（沙箱 Puppeteer 限制见 history-export-verify）
cd ../site && npm run build                                         # 6 Next.js 构建校验
```

`--strict` 会将非容忍提醒（如诗目表写了 `poem_id` 未进 `poem_ids`、人物有站点却缺 `诗目与系年` 页）升级为 `RESULT: FAIL`。出现报错或 `RESULT: FAIL` 时按下方故障对照表修复，重跑 1→2→3 直至退出码 0（`RESULT: PASS`）。若有浏览器环境，按 §5.4 在主页人物检索框输入姓名/别名做目视抽检（首站对焦、选站读诗、「其他诗 · N 首」展开与 Esc 退出恢复）。

**完成判据（交付报告必须包含 `AGENTS.md` 硬指标三行，缺一视为未上线）**：

```text
导出：Exported N history story bundle(s) successfully.  +  Exported M poem(s) and K footprint(s).
同步：Synced <总数> history export file(s)
完整性：verify:footprint person_<拼音> --strict → RESULT: PASS
```

---

## 附录 · 可复制骨架（唯一结构来源）

### 生平考订（入口 A）

L1 素材 `wiki/raw/sources/historical-digests/<诗人>-生平考订.md` 含 `# <诗人> · 生平考订（史料提要）` 及 `## 生卒`、`## 字号别名`、`## 仕历`、`## 分期与代表年` 四节。

L2 来源页 `wiki/wiki/sources/<诗人>-生平考订.md`：

```markdown
---
type: source
id: source_<拼音>_life_chronology
title: <诗人> 生平考订
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - <正史/年谱书名，如 宋史 / 王安石年谱长编>
content_mode: 正史考订
child_ready: false
sources:
  - historical-digests/<诗人>-生平考订.md
---

# <诗人> 生平考订

<一段说明：依据哪些史传年谱，支撑人物页哪些字段与足迹时序，不能直接支撑什么。>

## 生卒
- **生年**：...
- **卒年**：...
- **人物页取值**：`lifespan: <生年>-<卒年>`，`dynasty_label: <朝代>`。

## 字号别名
- **字**：...（`courtesy_name: <字>`）
- **号 / 世称**：...
- **人物页检索别名取值**：`aliases: [...]`

## 仕历
- **<年份>（<年号>）**：...

## 分期与代表年
- **<分期名>（<起止年>）**：...；代表年 **<年份>**。
```

### 诗目与系年（入口 A 新建 / 入口 B 追加行）

L1 素材 `wiki/raw/sources/historical-digests/<诗人>-诗目与系年.md` 含 `# <诗人> · 诗目与系年（史料提要）` 及 `## 底本与核对状态`、`## 系年线索`、`## 存疑` 三节。

L2 来源页 `wiki/wiki/sources/<诗人>-诗目与系年.md`（表头 8 列逐字固定）：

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
  - <别集笺注/年谱书名>
content_mode: 正史考订
child_ready: false
sources:
  - historical-digests/<诗人>-诗目与系年.md
---

# <诗人> 诗目与系年

<一段说明：名下诗目的系年与写作时地考订口径。>

## 诗目与系年

| 诗题 | poem_id | 年份 | 年份可信度 | 写作时地 | place_id | 足迹 | 依据与异说 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| <诗题> | poem_<诗题拼音>_<作者拼音> | <整数年> | high | <古地名> | place_<拼音> | 进 | <内证/年谱依据与异说取舍> |
| <无单年诗题> | poem_<诗题拼音>_<作者拼音> | — | — | 写作地待考 | — | 不进 | <无系年与作地内证外证说明> |

## 底本与核对状态

- 底本为《小学生必背古诗词 75+80 首》汇编（说词解字辞书研究中心编著，华语教学出版社 2014 年版，`raw/sources/classical-texts/` 扫描 PDF），只取诗文正文（ADR 0001）。
- 《<诗题>》：底本 p.<页码>（部编版<X年级X册>），已逐字核对 YYYY-MM-DD。

## 存疑

- <课本与底本异文记录，或系年多说并存的取舍说明；无则明写「无」>
```

### 诗页 `wiki/wiki/entities/poems/<诗题>.md`

```markdown
---
type: poem
id: poem_<诗题拼音>_<作者拼音>
title: <诗题>
author: <诗人>
author_id: person_<作者拼音>
base_text: 75+80 汇编 p.<页码>（部编版<X年级X册>），已逐字核对 YYYY-MM-DD
review_status: draft
child_ready: true
created: YYYY-MM-DD
updated: YYYY-MM-DD
# 星槎标签（ADR 0015 / 0016）：诗页必须含「诗文」（形式）；
# 主题标签（人物/山河/都城/器物/发明/制度/战事）与题材标签按内容可选，
# 题材闭集：山水/送别/思乡/边塞/咏物/田园/怀古/讽喻/羁旅/节日/哲理/爱国。
# 写闭集之外的词，导出会硬失败。
tags: [诗文, <主题标签?>, <题材标签?>]
source_refs: [source_<作者拼音>_poem_catalog]
---

# <诗题>

## 原文

<第一句，>
<第二句。>
<第三句，>
<第四句。>
```

### 人物页 `wiki/wiki/entities/people/<诗人>.md`

表头 8 列逐字固定（第 3 列为 `写作地`，与诗目表的 `写作时地` 不同；`地点可信度` 为 `low` 时 `写作地` 须加「大致」说明）：

```markdown
---
type: person
id: person_<拼音>
title: <诗人>
name: <诗人>
courtesy_name: <字>
lifespan: <生年>-<卒年>
dynasty_label: <朝代，如 唐 / 北宋>
aliases: [<字号/世称1>, <字号/世称2>]
poem_ids: [poem_<诗1>_<作者>, poem_<诗2>_<作者>]
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs: [source_<拼音>_life_chronology, source_<拼音>_poem_catalog]
period: <如 盛唐 / 北宋>
era: <如 唐诗篇 / 宋诗篇>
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

<面向 6-7 岁孩子的一句人物记忆锚点。>

## 足迹

| 年份 | 年份可信度 | 写作地 | place_id | 地点可信度 | 类型 | 诗 | 一句 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| <整数年> | high | <古地名（今地名）> | place_<拼音> | high | 诗文站 | poem_<诗题拼音>_<作者拼音> | <代表诗句，不带句末句号> |
```

### 地点页（诗作最小集）`wiki/wiki/entities/places/<地名>.md`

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
era: <如 唐诗篇 / 宋诗篇>
lat: <纬度数字，18-54>
lng: <经度数字，73-135>
map_label: <地图短名>
modern_location: <今省市县镇>
certainty: high
content_mode: 正史考订
tags: [地点, <朝代>]
---

# <地名>

## 说明

<古地名方位、今地对应、与该诗写作时地的关联及坐标取值依据。>
```

---

## 故障对照表（`export:history` 与 `verify:footprint` 抛错速查）

| 报错 / 失败项 | 根因 | 修复 |
|---|---|---|
| `正文之外只允许「## 原文」一个小节` / `出现禁止小节` | 诗页含有 `## 原文` 之外的二级小节 | 删除多余小节，诗页只留 `## 原文`（ADR 0001） |
| `缺少「## 原文」小节` / `「## 原文」正文为空` | 诗页标题级别或小节名不匹配 | 改为精确的 `## 原文` 并填入逐行诗句 |
| `id 必须以 poem_ 开头` / `id 只能包含小写字母/数字/下划线` / `诗 id 重复` | 诗 `id` 含大写、连字符或未带作者后缀撞车 | 改为 `poem_<诗题拼音>_<作者拼音>` |
| `lifespan / dynasty_label 不能为空` / `type 必须是 "person"` | 人物页含 `poem_ids` 或 `## 足迹` 但缺身份必填项 | 补齐 `type: person`、`lifespan`、`dynasty_label` |
| `poem_ids 引用了未导出的诗` / `作者是 X，与本页 Y 不一致` | 诗页未落 `entities/poems/`，或诗页 `author_id` 与人物页 `id` 失配 | 核对诗页路径、`id` 与 `author_id` |
| `「## 足迹」表头必须逐字为 [年份 \| 年份可信度 \| 写作地 \| ...]` | 人物页表头列名改动（常见把 `写作地` 误写成 `写作时地`） | 逐字对齐附录人物页 8 列表头 |
| `站点必须按年份严格升序且不重复` / `「年份」必须是整数` | 同年录了多站、插行乱序或年份写了「约」/区间 | 同年只留一首进 `## 足迹`，填纯整数年并按升序重排 |
| 地图上两点叠在一处、路线有退化段 | 相邻两站 `place_id` 相同（ADR 0014） | 同一段停留只留一首进 `## 足迹`，其余改 `不进`，取舍写进「依据与异说」 |
| `站点引用的诗 "..." 未出现在本页 poem_ids 里` | 站点引用了诗但漏加入 `poem_ids` | 将该 `poem_id` 加入人物页 `poem_ids` |
| `骨架站的「诗」列必须写「—」` | 骨架站填了 `poem_id` 或半角 `-` | 改为全角破折号 `—` |
| `place_id "..." 不在地点索引里` / `坐标越界` | 地点页缺失、缺 `id`/`lat`/`lng`，或经纬度写反 | 核对 `entities/places/<地名>.md` 的 `id`（非 `place_id`）及 `lat`（18–54）、`lng`（73–135） |
| `诗 "..." 被多个足迹站点引用` | 同一 `poem_id` 出现在两处站点行 | 每首诗最多绑定一个写作时地站点 |
| `#1 人物产物存在 / search_keys` FAIL | 未跑导出，或人物页 `name` 异常致 `search_keys[0] !== name` | 核对人物页 `name` 后重跑 `export:history` |
| `#2 站点坐标` / `#3 诗文站的诗页` FAIL | 产物坐标越界，或诗产物缺失 / `author_id` 不符 | 修地点页或诗页后重跑 `export:history` |
| `#4 诗正文` FAIL | 诗句行末缺全角标点（`，。？！`），或 `base_text` 缺「汇编/底本」与「核对」词 | 补全角标点，按 Step 1a 规范写明 `base_text` |
| `#5 低可信站不连线` / `#6 route 几何线型` / `#7 分段与站点对齐` FAIL | 手改了 `06_Exports/json/` 下的 `route` 几何 | 重跑 `npm run export:history` 重新生成导出 JSON |
| `#8 site 同步副本` FAIL | 未同步或两侧文件字节不一致 | 跑 `cd site && npm run sync:data` |
| `#9 诗目与系年`：缺少 `poem_ids` 中的诗 / 仍为 `待考` | 录了诗漏填诗目表，或未考订完的 `待考` 诗进了 `poem_ids` | 在 `wiki/sources/<诗人>-诗目与系年.md` 补齐该行并将 `足迹` 定为 `进` 或 `不进` |
| `#9 诗目与系年`：`有 N 首诗尚未录入 poem_ids`（`--strict` 下 FAIL） | 诗目表预填了尚未落诗页的 `poem_id` | 补齐诗页与 `poem_ids`，或先从诗目表移出未录篇目 |
| `#9 诗目与系年`：`有站点，但找不到诗目页`（`--strict` 下 FAIL） | 入口 A 漏建 `<诗人>-诗目与系年.md` 来源页 | 按 Step 2 补齐人物级分层页 |
| `#9 诗目与系年`：表头失配 / 列数不为 8 / 列为空 / 检测到多段表 | 表头把 `写作时地` 误写成 `写作地`、空缺未填 `—`、单元格含裸 `\|` 或拆了多张表 | 对齐附录诗目页 8 列表头，空缺统一写 `—`，合并为唯一一张表 |
