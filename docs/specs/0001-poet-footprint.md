# SPEC 0001 · 诗与人物足迹（Poet Footprint）

> 状态：**待实现**（2026-12-08）
> 决策来源：`CONTEXT.md`、`docs/adr/0001`–`0008`、以及 2026-12-08 的 12 条产品决议（见 §1）
> 范围：在**现有主页的同一个地图舞台**上，加「搜人名 → 画出其一生写作时地 → 点站读诗」。
> 首个样例：李白 3 站。**不做**任何独立页面、独立路由、独立地图实例。

---

## 1. 已定决议（实现时不得再议）

| # | 决议 | 落点 |
| --- | --- | --- |
| 1 | 足迹写在**人物页正文 `## 足迹` 小节**，站点为表格行 | §2.2 |
| 2 | 导出为 `poem_<诗题拼音>_<作者拼音>.json` + `person_<拼音>.json`，站点只存 `poem_id` | §3 |
| 3 | 检索只匹配**姓名/字/号/别名**（含子串），结果按人聚合 | §4.2 |
| 4 | 入口**只有搜索框**，不做人物 chip、不做人物列表 | §4.1 |
| 5 | 抽屉**一级**：首屏 = 顶部一行身份 + 诗单；选站换正文，可「← 诗单」返回 | §4.5 |
| 6 | **三态严格互斥**（探索/故事/足迹）；清空搜索框或 Esc 退出并恢复现场；故事态下搜索框置灰 | §4.1 |
| 7 | 进入足迹态**自动选中最早一站**（锁年 + flyTo + 展开抽屉） | §4.3 |
| 8 | 跨过被排除站的区间画**虚线**，其余实线 | §3.3 |
| 9 | 时间轴**只锁年**，不加站点刻度、不加上一站/下一站按钮 | §4.6 |
| 10 | 诗页只放**诗题 + 作者 + 正文**（一行一句，全角标点）；无拼音、无注解、无译文 | §2.1 |
| 11 | 有诗无足迹的诗人**可检索**，进零站降级态（不锁年、不画线、不动相机） | §4.4 |
| 12 | 「诗中之景」**本期不做**，记 backlog | §7 |

---

## 2. 内容契约（`wiki/`）

### 2.1 诗页 `wiki/wiki/entities/poems/<诗题>.md`

```markdown
---
type: poem
id: poem_emei_shan_yue_ge_li_bai
title: 峨眉山月歌
author: 李白
author_id: person_li_bai
base_text: 75+80 汇编（待 PDF 到位后逐字核对）
review_status: draft
child_ready: true
tags: [唐诗, 李白]
---

# 峨眉山月歌

## 原文

峨眉山月半轮秋，
影入平羌江水流。
夜发清溪向三峡，
思君不见下渝州。
```

规则（`fail-closed`，违反即导出失败）：

- `type` 必须是 `poem`；`## 原文` 必须存在，正文非空。
- 正文**一行一句**，保留全角标点（`，。？！`），不加序号、不加注释、不加译文。
- 正文之外**只允许** `## 原文` 一个小节；出现 `## 释义`、`## 赏析`、`## 译文` 直接失败（防止上游注释混入，ADR 0001）。
- `base_text` 必填，值写明底本与核对状态。PDF 未到位时写「待核对」。
- 诗不是故事：**禁止**出现 `event_id`、`map_layer`、`四件套` 任何字段，**禁止**在时间线 rail 里出现。

> 遗留：`wiki/wiki/entities/垓下歌.md`、`夏日绝句.md` 是旧 `type: entity` 写法，**不迁移、不进导出**（backlog）。新诗一律放 `entities/poems/`。

### 2.2 人物页 `wiki/wiki/entities/people/<姓名>.md`

frontmatter 新增四个字段（其余沿用现有 `person` 契约；**不得写行内 `#` 注释**，`parseScalar` 会把注释原样吃进值）：

```yaml
lifespan: 701-762
dynasty_label: 唐
aliases: [李太白, 青莲居士, 谪仙]
poem_ids: [poem_emei_shan_yue_ge_li_bai, poem_huang_he_lou_song_meng_haoran_li_bai, poem_zao_fa_baidicheng_li_bai]
```

- `lifespan`：生卒年，抽屉身份行与检索下拉次行都用它（§3.2、§4.2）。
- `dynasty_label`：朝代标签，同上。
- `aliases`：字号别名，只用于 `search_keys`，不参与任何地图数据。
- `poem_ids`：该人名下诗页，必须与诗页 `id` 逐一对应（骨架站不算）。

正文新增 `## 足迹` 小节，**表格列固定 8 列、顺序固定**：

```markdown
## 足迹

| 年份 | 年份可信度 | 写作地 | place_id | 地点可信度 | 类型 | 诗 | 一句 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 724 | high | 渝州（今重庆） | place_yuzhou | high | 诗文站 | poem_emei_shan_yue_ge_li_bai | 峨眉山月半轮秋，影入平羌江水流 |
| 727 | medium | 江夏（今武汉） | place_jiangxia | high | 诗文站 | poem_huang_he_lou_song_meng_haoran_li_bai | 孤帆远影碧空尽，唯见长江天际流 |
| 759 | high | 白帝城（今重庆奉节） | place_baidicheng | high | 诗文站 | poem_zao_fa_baidicheng_li_bai | 轻舟已过万重山 |
```

规则（`fail-closed`）：

- 表格行**按年份升序**，年份不可重复。
- `类型` 只能是 `诗文站` 或 `骨架站`；`诗文站` 的 `诗` 列必须是已存在的 `poem_id`；`骨架站` 的 `诗` 列写 `—`。
- `place_id` 必须在 `entities/places/` 存在，且该页有合法 `lat`（18–54）、`lng`（73–135）。**坐标只从地点页取，站点行不写坐标**（唯一来源，避免两处漂移）。
- `年份可信度` = `low` 的行 → `connects=false`，只进诗单，不进连线。
- 站点不得复用「诗中地名」充当写作地（ADR 0004）。`峨眉山月歌` 的写作地是**渝州**，不是峨眉山、平羌江、清溪、三峡。

### 2.3 三个地点页

| id | 文件 | name | map_label | modern_location | lng | lat | certainty |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `place_yuzhou` | `places/渝州.md` | 渝州 | 渝州 | 重庆市 | 106.55 | 29.56 | high |
| `place_jiangxia` | `places/江夏.md` | 江夏 | 江夏 | 湖北省武汉市 | 114.30 | 30.59 | high |
| `place_baidicheng` | `places/白帝城.md` | 白帝城 | 白帝城 | 重庆市奉节县 | 109.57 | 31.04 | high |

### 2.4 本期三个站点的考订结论

| 诗 | 年 | 写作时地 | 年份可信度 | 依据与备注 |
| --- | --- | --- | --- | --- |
| 峨眉山月歌 | 724 | 渝州 | high | 开元十二年出蜀，「夜发清溪向三峡，思君不见下渝州」，末句即写作地 |
| 黄鹤楼送孟浩然之广陵 | 727 | 江夏 | **medium** | 通行系年 727，另有 728 / 730 说；标记为 medium 而非 high（诚实优先） |
| 早发白帝城 | 759 | 白帝城 | high | 乾元二年遇赦东归，「朝辞白帝」即发地兼写作时地 |

---

## 3. 导出契约

### 3.1 `poem_<拼音>_<作者拼音>.json`

```json
{
  "poem_id": "poem_emei_shan_yue_ge_li_bai",
  "title": "峨眉山月歌",
  "author_id": "person_li_bai",
  "author_name": "李白",
  "base_text": "75+80 汇编（待 PDF 到位后逐字核对）",
  "lines": ["峨眉山月半轮秋，", "影入平羌江水流。", "夜发清溪向三峡，", "思君不见下渝州。"],
  "writing_year": 724,
  "year_certainty": "high",
  "writing_place": {
    "place_id": "place_yuzhou",
    "name": "渝州",
    "modern_location": "重庆市",
    "lng": 106.55,
    "lat": 29.56
  },
  "place_certainty": "high"
}
```

`writing_year` 统一用整数年（公元前为负数），由人物页站点行回填；**没有** `writing_year` 的诗不进足迹，但仍正常导出（供零站人物诗单使用）。

### 3.2 `person_<拼音>.json`

```json
{
  "person_id": "person_li_bai",
  "name": "李白",
  "aliases": ["李太白", "青莲居士", "谪仙"],
  "search_keys": ["李白", "太白", "李太白", "青莲居士", "谪仙"],
  "lifespan": "701-762",
  "dynasty_label": "唐",
  "has_footprint": true,
  "poem_ids": ["poem_emei_shan_yue_ge_li_bai", "poem_huang_he_lou_song_meng_haoran_li_bai", "poem_zao_fa_baidicheng_li_bai"],
  "stops": [
    {
      "order": 1,
      "year": 724,
      "year_certainty": "high",
      "kind": "poem",
      "poem_id": "poem_emei_shan_yue_ge_li_bai",
      "line": "峨眉山月半轮秋，影入平羌江水流",
      "place": { "place_id": "place_yuzhou", "name": "渝州", "lng": 106.55, "lat": 29.56 },
      "place_certainty": "high",
      "connects": true
    }
  ],
  "route": {
    "type": "FeatureCollection",
    "features": [
      { "type": "Feature", "properties": { "segment": "solid" }, "geometry": { "type": "MultiLineString", "coordinates": [[[106.55, 29.56], [114.30, 30.59], [109.57, 31.04]]] } }
    ]
  }
}
```

- `search_keys` = `name` ∪ `courtesy_name` ∪ `aliases`，去重保序，`name` 必须是首项。上例 5 项含 `courtesy_name`（`太白`）——**示例即产物形状，T3/T5/T6 以本节为准，不要按 4 项写死**。
- `stops[].connects === false` 的站（`year_certainty === "low"`）**不参与** `route` 几何，但保留在 `stops` 里（抽屉要列出它，标「年份不可考」）。
- `route` 的 geometry **只有** `MultiLineString`（即使只有一段也包一层数组）：分段算法天然产出多段，统一形状避免下游客端按 `LineString` 写死。**禁止 Polygon**（套娃色块事故根因）。

### 3.3 连线分段算法（唯一实现，写在导出器里）

```
connected = stops.filter(s => s.connects)          // 已按年升序
对 connected 的每一对相邻站 (a, b)：
  若 a 与 b 之间（按 stops 全年序列）没有 connects=false 的站  → segment = "solid"
  否则                                                      → segment = "dashed"
把同类 segment 各自合并为一条 MultiLineString（最多 2 个 feature）
```

- `connected.length < 2` → `route.features = []`（零站、单站都不画线）。
- 虚线含义 = 「这一段之间还有诗，但写作年份不可考」，**不是**「路不确定」。
- 抽屉诗单底部：`route` 含 dashed 段时显示一行小注「虚线：这一段之间还有一首诗，写作年份不可考」。没有 dashed 段则不显示。

### 3.4 导出器改动（`wiki/scripts/export-history-data.ts`）

- **不**往 `STORY_CONFIGS` 里加条目（诗不是故事包）。
- 新增目录扫描（按文件名排序，结果确定）：
  - `wiki/wiki/entities/poems/*.md` → 诗页
  - `wiki/wiki/entities/people/*.md` 中**含 `## 足迹` 小节或 `poem_ids` 字段**的页 → 人物足迹
  - `wiki/wiki/entities/places/*.md` 按 `place_id` 建立坐标索引
- 复用现有 `parseFrontmatter` / `parseMarkdownSections` / `parseMarkdownTable`（`export-history-data.ts:845`、`:887`、`:1076`），不扩 frontmatter 语法。
- 新产物写入同一个 staging 目录，走同一次 `acquireExportLock` → `publishOutputs` 事务；诗/足迹校验失败必须**整体回滚**，不得只发布一半。
- 结束时追加一行日志：`Exported N poem(s) and K footprint(s).`（`Exported N history story bundle(s) successfully.` 保持原样不动）。

### 3.5 同步白名单（`site/scripts/sync-history-data.mjs:14`）

```js
function isHistoryExport(fileName) {
  return (
    (fileName.startsWith("event_") ||
      fileName.startsWith("story-") ||
      fileName.startsWith("poem_") ||
      fileName.startsWith("person_") ||
      fileName === "timeline-rail.json") &&
    fileName.endsWith(".json")
  );
}
```

`clearSiteExports` / 拷贝共用同一判定，避免「清了不拷」或「拷了不清」。

---

## 4. 前端契约（`site/`）

### 4.1 状态机（`site/components/history-atlas-app.jsx`）

```js
{ mode: "explore" | "story" | "footprint", storyId: null, personId: null, savedExploreState: null }
```

- 三态**严格互斥**：进入任一态前，先按现有方式保存/恢复 `savedExploreState`（复用故事态那套 `restoreRequest` + `getCamera`/`restoreCamera`）。
- 进入足迹：`personId` 置位，`mode = "footprint"`，`storyId = null`。
- 逃逸口（两条都算退出）：**搜索框清空**（`×` 或退格删空）、**按 Esc**。退出即恢复进入前现场（年份/相机/抽屉开合与 tab/走廊开关/列表滚动）。
- 故事态下搜索框 `disabled`，placeholder 变为「阅读故事时不可切换人物」；不隐藏（隐藏会让布局跳动）。
- 页面标题：探索态保持「时空探索 · 自由漫游」；足迹态改为 `李白 · 足迹`（不进 `<h1>` 的第二个实例，沿用现有 `title` 槽位）。

### 4.2 搜索框（`site/components/exploration-stage.jsx` 内的地图浮层）

- 位置：地图左上浮层，胶囊形，与主页现有视觉一致；宽度 320–420px，不遮挡时间轴与阶段卡。
- placeholder：`搜诗人（如：李白、李太白）`。
- 匹配：`person.search_keys.some(k => k.includes(query))`，**不区分大小写、忽略首尾空白**；`query.length === 0` 不显示下拉。
- 下拉行：`李白` + 次行 `唐 · 701-762 · 3 站`；零站人物次行为 `唐 · 701-762 · 暂未收录足迹 · 5 首`（具体文案见 4.4）。
- 键盘：`↓/↑` 移动、`Enter` 选中、`Esc` 关闭下拉（若下拉已关则退出足迹态）。`role="combobox"` + `aria-activedescendant`。
- 命中后下拉立即关闭，输入框保留显示人物姓名。

### 4.3 进入足迹态的first-frame序列（有足迹时，顺序固定）

1. 保存探索现场（与 `enterStory` 同结构）。
2. `mode = "footprint"`，`personId` 置位。
3. **若 `stops[0].connects === true`**：`selectedYear = stops[0].year` → 现有快照 effect 自动切疆域。**若 `stops[0].connects === false`**：跳过本步并保持时间轴可拖（不锁年），因为锁到一个 `year_certainty=low` 的年份就是凭空造一个不可辩护的当下——与 ADR 0002「low 站不改年」同源。
4. 抽屉 `open = true`，内容切到「诗单」首屏。
5. `mapApiRef.current.focusPlaces([{ lng, lat }])` 移相机到该站（复用现有 `flyTo`，`zoom >= 5.5`，`duration 900`）。第 3 步被跳过时，本步照做（相机移动不等于锁年）。
6. 地图加足迹图层（§4.7）。

> 与故事态的区别必须写死：**故事态进入不动相机，足迹态进入必须动相机**。
> **锁年条件唯一**：当前选中站 `connects === true`。首站即 low 时，进入足迹态不锁年、时间轴可拖，直到孩子点到一个可辩护站。

### 4.4 零站降级（`person.has_footprint === false`）

- 跳过 §4.3 的第 3、5 步：**不改年、不动相机**。
- 不挂 `route` 图层、不挂站点 marker。
- 抽屉打开并直接列诗单（按 `writing_year` 升序，无年份的排末尾；每行只显示诗题，因为无「站」可显示年份与地名）。
- 顶部身份行不变；次级提示一行：`足迹待考订：这些诗暂不连成路线`。
- 时间轴**不锁**（`locked=false`），孩子可自由拖年看唐朝疆域。

### 4.5 抽屉（`site/components/exploration-drawer.jsx`）

足迹态下抽屉**只有一级可点**，不新增 tab，不改 `stories`/`events` 两 tab 的行为（故事在足迹态下不可达）。

**首屏（诗单）**：

```
李白 · 701-762 · 唐            ✕
────────────────────────────
724  渝州
     峨眉山月歌
727  江夏
     黄鹤楼送孟浩然之广陵
759  白帝城
     早发白帝城
[虚线：…（仅当有 dashed 段）]
```

- 行可点，`role="button"`；当前选中站 `is-active`。
- 骨架站行：年份 + 地名 + 一句（叙事句），无诗题，标记 `· 无诗`。
- `connects=false` 的站：行尾加 `年份不可考`，点击**不改年、不动相机**（避免锁到一个不可辩护的年份），只把该诗正文打开。

**诗页**：

```
← 诗单
李白 · 701-762 · 唐
峨眉山月歌
峨眉山月半轮秋，
影入平羌江水流。
夜发清溪向三峡，
思君不见下渝州。
```

- 顶部 `← 诗单` 是唯一返回控件；`Esc` 优先返回诗单，再按一次才退出足迹态。
- 正文用 `white-space: pre-line` 或逐行 `<p>`；字号不小于现有故事正文，行距加大（背诵场景）。
- 诗中任何地名**不加下划线、不可点**（本期不做诗中之景）。

### 4.6 时间轴（`site/components/dynasty-timeline.jsx`）

- **锁年条件唯一**：当前选中站 `connects === true`（与 §4.3 同一条规则，不得两处各写一套）。
- 足迹态（有站点且当前站可辩护）：`locked=true`，`lockNote = "这一站的时间：点站点会跳到那一年，退出足迹后可继续探索。"`
- 足迹态（零站，或当前站 `connects=false`）：`locked=false`，无 `lockNote`。
- **不加**站点刻度、**不加**上一站/下一站按钮、不隐藏朝代带。该组件本期只改 `lockNote` 文案来源。

### 4.7 地图图层（`site/lib/footprint-layers.js` 新文件 + `exploration-map-stage.jsx` 挂载）

| 项 | 值 |
| --- | --- |
| source | `footprint-route`（GeoJSON，来自 `person.route`） |
| 实线 layer | `footprint-route-solid`，`line-color #A33A2B`，`line-width 2.5`，`line-opacity 0.9`，`line-dasharray` 无 |
| 虚线 layer | `footprint-route-dashed`，同色，`line-width 2`，`line-opacity 0.65`，`line-dasharray [1.5, 2.5]` |
| filter | 按 `properties.segment` 过滤（`solid` / `dashed`） |
| 层级 | 与故事路线同层（走廊之上）；两态互斥，无需共存排序 |
| marker | `maplibregl.Marker`，复用 `createStoryMarkerNode` 的 DOM 契约，class 加 `map-marker--footprint`；label = `地名` + `年份` |
| marker 点击 | 触发选站（与抽屉诗单同一函数，单一入口） |
| 选中态 | 该 marker 加 `is-selected`（放大 + 实心），其余保持普通 |
| 清理 | 退出足迹态时移除 source/layer/全部 marker，不留残余（照 `clearStoryRoutes` 的写法） |

定点坐标只用 `place` 的 `lng/lat`；做一次 18–54 / 73–135 的兜底校验，越界则该站降级为「不画点」并 `console.warn`（不静默画到境外）。

#### 4.7.1 按时间线生长 + 沿线流光（T7 之后迭代，2026-12-10）

进入足迹态时路线按站点年代顺序逐段画出，画完沿路线循环一个流光点。实现在 `site/lib/footprint-anim.js`，纯视觉层，不改数据、不加可点击层、不移动相机。

| 项 | 值 |
| --- | --- |
| 时间顺序 | 由 `stops` 还原，**不按 route.features 顺序**（导出器按 `segment` 分组，solid 在前，照 feature 顺序会把虚线段画到最后） |
| 分段规则 | 与 `wiki/scripts/footprint-route.mjs` 逐条一致（只连 `connects === true`；相邻可考站之间夹着不可考站 → dashed）。site 不 import wiki 脚本，由 `footprint-anim.test.mjs` 拉平两边结果做跨包比对防漂移 |
| 生长方式 | 每帧对 GeoJSON 做**几何裁切**后 `source.setData`（MapLibre 5.24 无 `line-trim-offset`，也不支持 `line-dasharray` 偏移动画） |
| 时长 | 每段 900ms，封顶 3600ms；开头留 900ms（与相机 `flyTo` 同长）再开始画；帧率上限 30fps |
| 节奏 | **线性**生长，不用 ease-out。ease-out 前段极快，2 段线里前两站会在 391ms 内接连到达，观感就是「点一起来了」（2026-12-10 实测后改） |
| 收尾 | 最后一帧直接写导出器给的 `person.route`，保证与静态态逐字节一致 |
| 流光 | 画完后同一循环沿路线移动，周期 6000ms（不小于生长时长），两端 8% 相位淡入淡出，节点 opacity 驱动，`aria-hidden` 且 `pointer-events: none` |
| 降级 | 无 `setData` 的 fake map、`prefers-reduced-motion: reduce`、可连段 ≤ 1 → 直接静态整条（不静默不画） |
| 零长度段 | 动画端跳过退化段（同年同坐标的骨架站）；导出端仍会产出，见足迹外延 TODO |
| 标记尺寸 | 见 §4.7.2（2026-12-10 三方案合并裁定后改档） |
| 清理 | 退出时 `stop()` 取消 rAF、移除流光 marker，再清 source/layer（不留空转帧） |

#### 4.7.2 视觉规范：足迹态不做「三块白卡」（2026-12-10 定稿）

用户连续两轮反馈「字号感太大 / 还是不太好看」，于是并行跑了三个 UX 专家（制图语法 / 交互编舞 / 儿童信息设计），三份方案各自打分后合并。结论：问题不在字号，在**层级**——三个同权重的白卡把画面切成三个竞争焦点，那条线反而没人看。

| 项 | 旧（8 条 T7 定档） | 现（本规范） | 依据 |
| --- | --- | --- | --- |
| 标签容器 | 白卡 `rgba(255,251,245,.95)` + 边框 + 阴影 + 圆角 9px，单站 ≈ 57×36px ≈ 2050px² | 「地图注记」：无边框、无阴影、浅纸底 `rgba(247,240,228,.72)`、圆角 4px、内边距 1/5，单站 ≈ 36×17 ≈ 610px² | 三站从 6150px² 降到 2050px²（−67%），把画面还给连线和底图 |
| 字号 | 地名 12.48px / 年份 10.56px 两行 | 地名 **13px / 600**，单行；选中 700 | 单行注记在缩小时仍可读；两行卡片本身就是「小屏幕」 |
| 地图上的年份 | 显示 `724` | **不显示**（进 `aria-label` 与抽屉诗单） | 6-7 岁读不懂三位数；且 727 是三说并存的 medium 可信度，换成「26 岁」等于把争议包装成确定（违反 ADR 0002） |
| 不确定性 | 小字「年份不可考 / 无诗」 | **空心点**（`data-certainty="low"`，透明填充 + 半透明红边）；文字仅视觉隐藏保留给读屏 | 形状比一行 10px 小字更快被孩子读到 |
| 站点圆点 | 14px（选中 18px） | **10px**（选中 14px），白描边 2px | 点：线宽 ≥ 4:1；选中不靠放大 |
| 选中态 | 内层 `scale(1.12)` + 40px 同心红环 + 脉冲 2.8s | **红字 + 2px 下划线 + 其余站退到 `opacity .55`**，不放大、无光晕 | 放大在 3 站以上只会更挤；同心红环读起来像报警角标 |
| 呼吸光晕 | `.map-marker__halo` 22px | 足迹态 `display: none` | 同一屏多个呼吸点 = 视觉噪音 |
| 触控热区 | 依赖视觉尺寸 | `::before` 56×56px 独立热区（视觉点仍 10px） | 6-7 岁手指 15–18mm，视觉点做不了热区 |
| 标签避让 | 无 | 贴右边缘（`x > 画布宽 - 120`）时 `row-reverse` 翻到点左侧，`moveend` 重算 | 底图边缘标签会被裁掉 |
| 入场时序 | 线在长、点已全亮 | **点等线到才浮出**：`stopRevealDelays(stops)` 按线段长度累计比例 × 线性时长得到到达时刻，`is-pending`（内层 opacity 0）→ 到达后 180ms 淡入 | 否则孩子读到「一堆点 + 一条乱线」，不知道点和线是一回事 |
| 锚点对齐 | 圆点偏右 11px、偏下 11px（`anchor:"left"` 把 22px 锚点盒左边缘对齐坐标，圆点却在盒中心） | 圆点中心与坐标点偏差 **0 / 0**：CSS `translate: -11px 0`（水平补偿；垂直不要补，MapLibre 内联 `translate(0,-50%)` 已经居中，再减一次会把点顶到坐标点上方 11px，实测确认） | 线端点画在坐标点，11px 错位看起来就是「白帝城位置不对 / 线没接上点」（2026-12-10 用户报障） |
| 标签定位 | flex 流内的兄弟节点 | 绝对定位挂在 **22px 锚点盒内部**（`left: calc(100% + 6px)`），`is-flipped` 时改 `right` | 挂在外层会让标签位置随 marker 容器宽度漂移；曾因给 wrapper 加 `position: relative` 覆盖掉 MapLibre 的 `absolute`，容器变成整图宽 2036px、标签被推到屏幕外 |
| 减少动态效果 | 只停流光 | 同时关掉 `is-pending` 错峰（直接全亮）与所有 transition | `prefers-reduced-motion` 是整体承诺 |

三个实现陷阱（会静默失效，已写进代码注释）：

1. **MapLibre 会给 marker wrapper 写内联 `transform` 与 `opacity`**。因此选中放大、hover 缩放、变暗、隐藏一律落在内层元素（`.map-marker__anchor` / `.map-marker__label`）——写在外层会被内联样式直接盖掉（实测 `is-dimmed` 的 `opacity: .6` 完全无效）。位移补偿同理：外层只能用独立的 `translate` 属性，不能用 `transform`。
2. **不要给 marker wrapper 写 `position`**。`.maplibregl-marker` 是 `absolute`，一旦被覆盖成 `relative` 就回到文档流，宽度拉成整张地图宽（实测 2036px），绝对定位的标签随之飞出屏幕（实测被推到 `x = 3068`，视口只有 2074）。标签必须挂在 22px 锚点盒内部。
3. **旧样式块会覆盖新样式块**。本站「足迹态」样式曾分散在两处定义（含旧的选中放大 / 红环），改档时必须一并删除，否则同权重时后出现的规则胜出（实测选中阴影仍是旧的 `0 14px 28px`）。

未纳入本期（已记 backlog）：时间跨度大时沿线加「年份珠子」（如 727→759 三十二年空白目前无提示）、长旅程诗人的 `line-gradient` 优化、点按重播、故事站 marker 同源的锚点偏移（`createStoryMarkerNode` 仍是 flex 布局，疑似同样偏右）。

### 4.8 相机

- 选站：`focusPlaces([{ lng, lat }])`（单点 → `flyTo`，`zoom = max(当前, 5.5)`，`900ms`）。复用现有实现，不新增相机方法。
- 退出：`restoreCamera(savedExploreState.camera)`。
- 进入/退出**不得**触发地图重建（同一个 MapLibre 实例）。

---

## 5. 验收

### 5.1 脚本

新文件 `wiki/scripts/verify-footprint-export.mjs`，`wiki/package.json` 增加：

```json
"verify:footprint": "node scripts/verify-footprint-export.mjs"
```

用法：`cd wiki && npm run verify:footprint -- person_li_bai --strict`，退出码 0/1/2，末行输出 `RESULT: PASS` / `RESULT: FAIL`（与 `verify-story-export.mjs` 同风格）。

必须校验：

1. `person_li_bai.json` 存在，`search_keys` 非空且包含 `name`。
2. 每个 stop 的 `place` 坐标在 18–54 / 73–135 内。
3. 每个 `诗文站` 的 `poem_id` 能在 `06_Exports/json/` 找到同名 `poem_*.json`，且其 `author_id === person_id`。
4. 每个 poem 的 `lines` 非空、无空行、末字带全角标点（`，。？！`）。
5. `connects=false` 的站**不出现**在 `route` 任何坐标对里（逐坐标比对）。
6. `route` 全部 geometry 必须是 `MultiLineString`（按外层 `coordinates` 数组展开后逐段检查），**无 Polygon、无裸 `LineString`**。
7. 相邻 `solid` 段的两端站点在 `stops` 中确实相邻（无 `connects=false` 夹在中间）。
8. `site/public/data/generated/` 下同名文件与 `06_Exports/json/` **逐字节一致**。

### 5.2 命令序列（一次跑完，两轮导出）

```bash
cd wiki && npm run export:history      # 两轮中的第一轮
cd wiki && npm run verify:footprint -- person_li_bai --strict   # 允许此处先看结构
cd wiki && npm run export:history      # 第二轮（点亮后必须再跑）
cd ../site && npm run sync:data
cd ../wiki && npm run verify:footprint -- person_li_bai --strict
```

> 本期诗不点亮任何时间线里程碑，因此严格说第二轮导出不是「点亮」需要，而是保持既有 `export → sync` 契约不破；**不得**因为「没点亮」就跳过 `sync:data`。

### 5.3 交付硬指标（缺一视为没做完）

```text
导出：Exported N history story bundle(s) successfully.  +  Exported 3 poem(s) and 1 footprint(s).
同步：Synced (N+4) history export file(s)
完整性：verify:footprint person_li_bai → RESULT: PASS
```

### 5.4 浏览器手工验收（`npm run dev` 后逐条勾）

1. 主页加载后，地图左上出现搜索框；输入「白」出现下拉且命中李白。
2. 输入「青莲」同样命中李白（别名可用）。
3. 回车 → 年份跳到 724、疆域切到唐、相机移到渝州、抽屉展开为诗单、地图有一条实线。
4. 点 759 白帝城那行 → 年份跳 759、相机移白帝城、抽屉变《早发白帝城》正文。
5. 点「← 诗单」→ 回到诗单；按 Esc → 回到诗单；再按 Esc → 退出足迹态，年份/相机/抽屉恢复进入前。
6. 清空搜索框 → 同样退出并恢复；地图上不残留任何足迹图层或 marker。
7. 时间轴在足迹态拖动无效，`lockNote` 文案为「这一站的时间…」。
8. 零站人物（若已录入）：进得去、不锁年、不画线、抽屉列诗单。
9. 故事态下搜索框置灰；退出故事后恢复可用。

### 5.5 回归

```bash
cd site && npm test          # 现有 63 项必须全绿
```

新增测试：

- `wiki/test/footprint-route.test.mjs`（分段算法纯函数，`wiki/scripts/footprint-route.mjs`）：3 站 → `solid` 一条 MultiLineString；中间插一个 `connects=false` 站 → 拆成 `solid` + `dashed`；零站/单站 → `route.features.length === 0`。
- `site/test/footprint-search.test.mjs`（检索匹配纯函数，`site/lib/footprint-search.js`）：`白`、`青莲`、`李白` 均命中，`杜甫` 不命中。
- `site/test/footprint-layers.test.mjs`（fake map）：退出后 `getSource("footprint-route") === undefined` 且 marker 数为 0。

---

## 6. 已知缺口（本期接受，不修）

1. **3 站跨 35 年**（724 → 727 → 759）。ADR 0005 允许混入 1–3 个骨架站（如 742 入长安、744 洛阳遇杜甫），本期**不补**，先用 3 站验证链路。风险：地图上出现一条 727→759 的 32 年长直线，可能误导「他一直在赶路」。验收时肉眼确认线形态，若确实误导，下一期优先补骨架站而不是改线型。
2. **PDF 底本已到位，但是扫描图**（2026-12-10）。三首诗正文仍按教材通行本录入，`base_text` 标「待核对」。该 PDF 共 337 页、每页一张图、无文字层，逐字核对需 OCR 或人工读图；页码引用只能人工登记。核对后逐首改 `base_text`。
3. **`黄鹤楼送孟浩然之广陵` 年份有争议**（727 / 728 / 730），已按 medium 处理。若后续考订改为 low，则该站自动退出连线（§3.3 算法无需改动）。
4. **旧诗实体未迁移**：`entities/垓下歌.md`、`夏日绝句.md` 仍为 `type: entity`，不进导出。

---

## 7. 明确不做（backlog）

| 项 | 原因 |
| --- | --- |
| 诗中之景图层（诗中地名点/虚线） | 决议 12；假路线最大来源，本期只要一条线 |
| 拼音、注释、译文 | 决议 10；底本只取正文 |
| 人物 chip / 人物列表入口 | 决议 4；孩子靠家长打字 |
| 人物主页（生平简介、关系） | 决议 5；抽屉一级 |
| 多人同屏对比 | ADR 0006 |
| 时间轴站点刻度、上一站/下一站按钮 | 决议 9 |
| 诗页独立路由 `/poem/<id>` | ADR 0003；诗页只在抽屉内 |
| 155 首批量导入 | 本期只 3 首验链路；PDF 到位后按 §2.1 契约批量落页 |
| 旧诗实体迁移 | §6.4 |

---

## 8. 涉及文件清单

**新建**

- `wiki/wiki/entities/poems/{峨眉山月歌,黄鹤楼送孟浩然之广陵,早发白帝城}.md`
- `wiki/wiki/entities/people/李白.md`
- `wiki/wiki/entities/places/{渝州,江夏,白帝城}.md`
- `wiki/scripts/verify-footprint-export.mjs`
- `site/lib/footprint-layers.js`
- `site/components/person-search.jsx`（搜索框 + 下拉，纯输入组件）
- `wiki/scripts/footprint-route.mjs`、`wiki/test/footprint-route.test.mjs`
- `site/lib/footprint-search.js`、`site/test/footprint-search.test.mjs`、`site/test/footprint-layers.test.mjs`

**修改**

- `wiki/scripts/export-history-data.ts`（目录扫描 + 诗/足迹编译 + 日志）
- `wiki/package.json`（`verify:footprint`）
- `site/scripts/sync-history-data.mjs`（白名单 +2 前缀）
- `site/lib/history-data.js`（新增 `getFootprintData()` 读取 `poem_*` / `person_*`）
- `site/components/history-atlas-app.jsx`（第三态）
- `site/components/exploration-stage.jsx`（搜索浮层、足迹图层挂载、锁语文案）
- `site/components/exploration-map-stage.jsx`（`footprintRoute` 入参 + marker 点击回调）
- `site/components/exploration-drawer.jsx`（足迹态两个视图：诗单 / 诗页）
- `docs/adr/0007-footprint-locks-year.md`（已补「零站不锁年」例外）
- `CONTEXT.md`（已补「人物页」与足迹态零站例外）

---

## 9. Ticket 计划（串行执行，逐个提交）

状态标记：`TODO` / `DOING` / `DONE`。每个 ticket 由独立 subagent 执行，执行完必须更新本表状态并 commit。

### 执行偏差记录（实现与本文示例不符时以此为准）

- **T1**：`李白.md` 额外含 `## 一句` 小节（规格未定义，T2 只读 `## 足迹`，无副作用）；`source_refs` / `sources` 为空（唐诗尚无 L2 来源页，记 next-todo）；`period: 盛唐` 与地点页 `period: 唐` 不同粒度（无害）。
- **T2**：`search_keys` 实测 5 项（含 `courtesy_name`）；`route.geometry` 实测恒为 `MultiLineString`（单段也包一层）；两者已回写 §3.2 示例。地点索引对「有坐标缺 id」的地点页改为 warn 跳过（不拖垮故事导出）；被站点实际引用时仍严格抛错。诗页「正文之外只允许 `## 原文`」已按 §2.1 原意收紧（不再只挡 4 个禁止小节）。`诗文站` 的 `poem_id` 增加「必须在 `poem_ids` 里」的交叉校验。诗/人物 id 增加 `^[a-z0-9][a-z0-9_]*$` 字符集校验。
- **T4**：`site/lib/history-data.js` 除 `getFootprintData` / `buildSearchIndex` 外，另新增内部函数 `readFootprintJson`（JSON 损坏时抛带文件路径的错误，`getChronicleData` 的抛错行为逐字不变）。`buildSearchIndex` 额外输出 `poemCount`（取 `poem_ids.length`，供 §4.2 零站次行「暂未收录足迹 · N 首」直接使用），并在 `search_keys` 缺失时回退为 `[name]`、返回浅拷贝防下游误改。`isHistoryExport` 改为具名导出供测试 import，`main()` 加 `realpathSync` 守卫（仅直接运行时执行，避免 import 产生拷贝副作用）。4 个新生成物随本 ticket 一并入库，与既有 43 个 site 副本惯例一致。
- **T5**：`savedExploreState` 只在 `prev.mode === "explore"` 时写入，故事↔足迹互相穿越都不覆盖首次现场。首帧相机移动与锁年解耦（review 阻断项 B1 已修）：首站 `connects === false` 时不改年不锁年，但**仍** `focusPlaces` 到该站（§4.3 第 5 步），零站才不动相机。另采纳 review 建议：足迹态拖动不再写 `cameraRef`（`if (!inStory && !inFootprint)`）。新增 5 条真实组件 UI 回归（低信/高信/零站/退出恢复/故事态禁搜），`unified-map-stage.test.mjs` 40 项全绿，`site` 全套 320 项全绿。
- **T6**：`footprint-layers.js` 输出 `applyFootprintRoute` / `clearFootprintRoute` / `keepFootprintRouteOnTop` / `createFootprintMarkerNode` / `footprintPlace`；路线走实线（`segment=solid`）+ 虚线（`dashed`）两个 line layer，退出连 source 一起移除。站点 marker 复用 `map-marker` 契约并追加 `map-marker--footprint` + `data-footprint-order`，选中态只切 `is-selected`（不重建图层）；marker 点击经 ref 转发到与抽屉诗单同一个 `selectFootprintStop`。抽屉足迹态不显示故事/事件 tab，诗单逐站显示年份/地名/诗题（`narrative` 站标「无诗」、`connects=false` 站标「年份不可考」），零站直接列诗单（每行只显示诗题）并提示「足迹待考订」；诗页逐行 `<p>`、`← 诗单` 返回；舞台级 Esc 依次「诗页→诗单→退出足迹」。**review 阻断项已修**：B1 选站即换正文（点击诗单行/地图 marker 都走唯一入口，诗站打开诗页；`connects` 只决定是否改年+移相机），删除了绕过入口的独立「读这首诗」按钮；B2 虚线文案改回 §3.3 原义「这一段之间还有一首诗，写作年份不可考」（去掉「路线不确定」误读）；B3 图层 popover 的 Esc 加 `stopPropagation`，舞台级 handler 加 `defaultPrevented` 守卫，不再顺带退出足迹。另采纳建议：越界站 `console.warn`、选中放大移到内层（避开 MapLibre 内联 transform 覆盖）、marker 加 `aria-label`、`order` 缺失回退数组下标、坐标校验收敛为 `footprintPlace`。新增 `footprint-layers.test.mjs` 8 项 + 8 条真实组件 UI 回归，`site` 全套 336 项全绿。

- **T7**：验收按 §5.4 九条逐项跑通（浏览器 CDP + 像素采样）：Enter 进足迹、首帧锁年 724、3 个 marker、路线实线渲染（截图 `#A33A2B` 命中 6754 像素）、选站换正文+移相机（727 黄鹤楼）、Esc/清空退出恢复（220/抽屉/0 残留 marker）、时间轴全部按钮（4 个 `dynasty-timeline__btn`、跳转/上一年/下一年）与年份输入框 `disabled` + 锁语原文（`dynasty-timeline__lock-note`：🔒 这一站的时间：点站点会跳到那一年，退出足迹后可继续探索。）、故事态搜索框 `disabled` + 「阅读故事时不可切换人物」、退出故事恢复可搜。零站人物线上无真实数据（仅李白一人有足迹），降级路径由 T5/T6 组件测试覆盖。**视觉复核发现并修复**：390px 下搜索浮层（`z-index:21`）与覆盖式抽屉首行竖直重叠，tab 的 `elementFromPoint` 命中搜索框（`hit:false`）→ 点不到；实测抽屉左沿 = W−330、搜索右沿 = 463，交点 W≈793，故只加 `@media (max-width:800px) { .exploration-drawer.is-open { margin-top:60px } }`（12 + 高 40 + 8）。改后 390px 抽屉顶 152 > 搜索底 141、两个 tab `hit:true`、无横向溢出；801px 起抽屉左沿 471 > 463 本不相交、不受影响。`verify:footprint person_li_bai --strict` 18/0/0 PASS，`wiki test` 42 项、`site test` 337 项全绿，两轮导出幂等（生成物零 diff）。
- **T8（追加，用户提出「按时间线在坐标间动态连线」）**：`site/lib/footprint-anim.js` 用几何裁切实现逐段生长（MapLibre 5.24 无 `line-trim-offset`、dash 不支持偏移动画，实测确认），并按 `stops` 还原时间顺序而非 `route.features` 顺序（导出按 segment 分组、solid 在前）。新增 `footprint-comet` 流光 marker、`applyFootprintRoute` 的 `keepEmpty` 选项（空集合也要建 source 供逐帧 `setData`）。降级三档：无 `setData` 的 fake map / `prefers-reduced-motion` / 可连段 ≤1 → 静态整条。`footprint-anim.test.mjs` 8 项（含与 `wiki/scripts/footprint-route.mjs` 的跨包几何比对、帧序列、stop 清理），`site` 全套 345 项全绿；浏览器实测流光点沿路线移动（transform 每 250ms 变化 1018,462 → 1453,395 → 1225,353）。

| # | Ticket | 内容 | 依赖 | 状态 |
| --- | --- | --- | --- | --- |
| T1 | 内容层 | 李白人物页（含 `aliases`/`poem_ids`/`## 足迹`）+ 三个地点页 + 三个诗页（§2.1–§2.4） | — | DONE |
| T2 | 导出器 | 目录扫描 + 诗/足迹编译 + `footprint-route.mjs` 分段算法 + 日志（§3.1–§3.4） | T1 | DONE |
| T3 | 验收脚本 | `wiki/test/footprint-compile.test.mjs`（编译层 fail-closed 回归）+ `verify-footprint-export.mjs` + `wiki/package.json` 脚本（§5.1） | T2 | DONE |
| T4 | 同步与读取 | `sync-history-data.mjs` 白名单 + `site/lib/history-data.js` 的 `getFootprintData()`（§3.5） | T2 | DONE |
| T5 | 三态与检索 | `history-atlas-app.jsx` 第三态 + `person-search.jsx` + `footprint-search.js` + 舞台浮层挂载（§4.1–§4.4） | T4 | DONE |
| T6 | 图层与抽屉 | `footprint-layers.js` + 地图挂载/marker 点击 + 抽屉诗单/诗页 + 锁语文案（§4.5–§4.8） | T5 | DONE |
| T7 | 端到端验收 | 两轮导出 → sync → `verify:footprint person_li_bai --strict` → `npm test` → 浏览器手工验收 9 条（§5.2–§5.5） | T6 | DONE |
| T8 | 路线生长动画（追加） | `footprint-anim.js` 按时间线逐段生长 + 沿线流光 + 降级（§4.7.1） | T7 | DONE |
| T9 | 足迹视觉重设计（追加） | 去白卡 / 地图不显年份 / 空心点表不确定性 / 选中不放大 / 点等线到才亮（§4.7.2） | T8 | DONE |

### 每个 ticket 的完成定义（DoD）

1. 只改本 ticket 范围内的文件；越界需求记进 next-todo，不顺手改。
2. 涉及新逻辑的，先落测试再落实现（`/tdd` 在 §5.5 列出的接缝上）。
3. 跑过 `cd site && npm test`（或对应 wiki 测试）并全绿；导出相关 ticket 跑过 `npm run export:history`。
4. 自查后开 **deepseek-pro 模型**的 code review subagent，拿到报告并处理其中的阻断项。
5. `git add` + `git commit`（一个 ticket 一个 commit，message 用 `feat(footprint): T<n> ...` / `test:` / `docs:` 前缀）。
6. 更新本表状态列为 `DONE`，并把该 ticket 的偏差记进本 ticket 的执行说明（如有）。

### 足迹外延 TODO（T6/T7 遗留，未排期）

- [ ] **读屏锁语**：`dynasty-timeline.jsx` 的 `aria-valuetext` 仍写「（故事发生的时间，已锁定）」，足迹锁年时会误念。把该串参数化（随 `lockNote` 来源区分故事/足迹）。
- [ ] **首帧一帧未锁年**：`footprintStop` 在 effect 内 `setState`，首帧 `footprintLocked=false`；换人 A(锁)→B(零站/低信) 时会沿用一帧 A 的 stop。如需「渲染即锁」，可把初值派生为 `activePerson.stops[0]`。
- [ ] **进图早于地图就绪**：首帧 `focusPlaces` 在地图 API 未就绪时是 no-op 且不重试；极快手速下首个选中可能不飞。可在地图 ready 后补一次首站对焦。
- [x] **视觉复核**（T7 已完成）：1440 / 390 / 780 / 800 / 801 各实测。阶段卡在搜索行之下（390 实测 y=153 > 搜索底 141；2074 桌面 y=169 > 161），无重叠；选中 marker 内层放大生效（CDP 确认 `is-selected` 只有 1 个且不重建图层）；**窄屏叠放已修**：390px 下搜索浮层与抽屉首行重叠导致 tab 点不到，`@media (max-width:800px) .exploration-drawer.is-open { margin-top: 60px }` 解决（详见 T7 执行偏差）。进一步可做「窄屏改底部 sheet」的版式优化，非阻塞。
- [ ] **`verify:footprint` 支持无参跑全部**：无 `person_id` 时目前打印用法并 `exit 2`（已 fail-closed，实测确认）。但 §9 T7 行原来的命令写法漏了 `person_id`，容易被照抄成「跑了个寂寞」；建议无参改为遍历 `06_Exports/json/person_*.json` 中 `has_footprint=true` 的人物逐个验收，并已把 T7 行命令修正为 `verify:footprint person_li_bai --strict`。
- [ ] **同期同坐标相邻站画零长度线段**：`buildFootprintRoute` 不校验两站坐标是否相同（T2 review N12 实测确认），骨架站与诗站重合时会产出 `[x,y] → [x,y]` 的退化折线，视觉上等于无连线但不报错。动画端已在 `footprint-anim.js` 的 `drawableLegs` 里跳过退化段，**导出端仍会产出**。可在分段时跳过零长度相邻对并 `console.warn`。
- [ ] **`writing_place.modern_location` 允许空串**：产物 schema 是 `z.string()`（`export-history-data.ts:812`），§3.1 期望有值。可收紧为 `z.string().min(1)`；需先确认现有地点页全部有值，否则会打挂导出。
- [ ] **155 首批量诗导入的 fail-closed 复用**：`compilePoemPages` / `compileFootprintPages` 的约 600 行校验目前只有纯函数 6 例 + 12 组人工探针（T2 review N6），编译层回归由 T3 的 `footprint-compile.test.mjs` 接住；批量导入前应确认新增诗页都走同一套校验（禁小节、表头逐字、年份倒序、坐标越界、`poem_ids` 交叉校验）。
- [x] ~~**生长动画与站点标记不同步**~~（2026-12-10 已做：`stopRevealDelays` 按线段累计比例反解缓动，点等线到才淡入；`prefers-reduced-motion` 下直接全亮）
- [ ] **长途人物的年份珠子**：727→759 这类长跨度目前线上无任何时间提示（制图方案建议每 5 年一颗小珠），需在腿内插点，属新增几何，本期未做。
- [ ] **每帧重传整段 GeoJSON**：`setData(routeAtProgress(...))` 每次都会重建全部已走顶点，站点数量几十个时收益不明显但几何会变大；若将来批量导入长途人物（如苏轼、杜甫），可改为一次性 `line-gradient` + `lineMetrics`，或用 `line-dasharray` 逐段推进替代整段裁切。
- [ ] **换人/重播策略**：目前每次进入足迹态（含同一人再次进入）都会重播；点选站点不重播。是否需要「再次点击当前人物重播」或「按 `prefers-reduced-motion` 之外的开关」尚未定。
- [ ] **`phaseInfoOpen` 进/退不恢复**（pre-existing，进故事已有）；`exitStory`/`exitFootprint` 可抽公共 `backToExplore`。

---

## 10. 诗人录入与诗作补录管线（2026-12-10 定稿）

> 决策依据：`ADR 0009`（分层到人不到诗）、`ADR 0010`（诗 id 带作者）、`ADR 0011`（同年同地只进诗单）。
> 本节只补 T1–T9 未覆盖的「如何新增第二位及以后的诗人」与「如何向已有诗人追加诗」。

### 10.1 两个入口，深度不同

| | 入口 A · 诗人录入 | 入口 B · 诗作补录 |
| --- | --- | --- |
| 触发 | 「录入诗人 X」「诗人 X 的足迹」 | 「给 X 补几首诗」「X 还写过〈某诗〉」 |
| 前置 | 人物页不存在 | 人物页已存在且有 `poem_ids` |
| 分层 | **建** 2 raw + 2 source（§10.2） | **不建**；只追加诗页、诗目行、`poem_ids` |
| 产物 | 分层 2 页 + 人物页 + 诗页 N + 地点页 M + 足迹 | 诗页 N + 诗目行 N + `poem_ids` 追加 |
| 验收 | 导出 → sync → `verify:footprint --strict` | 同左（同一套判定，不另设） |

判定只有一条：`wiki/wiki/entities/people/<姓名>.md` 是否存在。存在即入口 B，不存在即入口 A。
**入口 B 不得新建分层页、不得改人物页 `## 足迹` 的既有行**（新增站点除外，见 §10.5）。

### 10.2 人物级分层（只在入口 A 建）

两份 raw 与两份 source 页，一一对应：

| 层 | 路径 | id |
| --- | --- | --- |
| L1 raw | `raw/sources/historical-digests/<诗人>-生平考订.md` | — |
| L1 raw | `raw/sources/historical-digests/<诗人>-诗目与系年.md` | — |
| L2 source | `wiki/sources/<诗人>-生平考订.md` | `source_<拼音>_life_chronology` |
| L2 source | `wiki/sources/<诗人>-诗目与系年.md` | `source_<拼音>_poem_catalog` |

两页 frontmatter 必须过既有 `sourceFrontmatterSchema`（与故事来源页同构，不新增字段）：

```yaml
---
type: source
id: source_<拼音>_life_chronology     # 或 _poem_catalog
title: <诗人> 生平考订                 # 或 <诗人> 诗目与系年
created: YYYY-MM-DD
updated: YYYY-MM-DD
review_status: draft
source_refs:
  - <书目，如 旧唐书 / 新唐书 / 宋史 / 苏轼年谱>
content_mode: 正史考订
child_ready: false
sources:
  - historical-digests/<诗人>-生平考订.md
---
```

正文结构（固定小节，缺失即内容不合格，但**不进机检**——机检范围只有 §10.9）：

- **生平考订**：`## 生卒`、`## 字号别名`、`## 仕历`、`## 分期与代表年`
- **诗目与系年**：`## 诗目与系年`（表格，见 §10.3）、`## 底本与核对状态`、`## 存疑`

### 10.3 诗目与系年表（列固定 8 列，顺序固定）

```markdown
## 诗目与系年

| 诗题 | poem_id | 年份 | 年份可信度 | 写作时地 | place_id | 足迹 | 依据与异说 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 峨眉山月歌 | poem_emei_shan_yue_ge_li_bai | 724 | high | 渝州 | place_yuzhou | 进 | 开元十二年出蜀，「思君不见下渝州」，末句即写作地 |
| 静夜思 | poem_jing_ye_si_li_bai | — | — | 写作地待考 | — | 不进 | 系年与作地均有异说，不作站点 |
```

规则：

- 行按年份升序，**无年份的行排末尾**；年份列留 `—`，可信度列留 `—`。
- `年份` 只写整数年（公元前为负数），不写区间、不写「约」。
- `写作时地` 是人读的地名；`place_id` 必须是 `entities/places/` 里存在的页（`待考` 行写作 `—`）。
- `足迹` 只能是 `进` / `不进` / `待考`：`进` 表示该诗在人物页有对应站点行；`不进` 是刻意决定（同年同地、长诗节选、无写作地）；`待考` 表示尚未考订完，**不得**出现在 `poem_ids` 里。
- `依据与异说` 必须写出「凭什么」（原句、年谱、异说与取舍），不接受空串、不接受「考订而得」这类无信息表述。
- 一位诗人只此一张表；几十首诗全部落在同一页，不按年份拆页。

#### 底本可作系年线索，但不是史料

底本（75+80 汇编）每首诗后的「拓展」段常给出编者之说，例如《静夜思》：「写作时间是开元十四年（726 年）……写作地点在当时的扬州旅舍……其《秋夕旅怀》诗当为《静夜思》的续篇」。这条可用，但按下列规则使用：

- **写成事实性引用**：「底本 p.34 记为 726 年扬州（编者据《秋夕旅怀》推定）」。**不得**整段抄录赏析文字——ADR 0001 只收正文，且赏析是编者加工层。
- **它是编者之说，不是史料**。若能与年谱、史传、诗中自述交叉印证 → `high`；仅底本一家之言、且从旁证推定 → `medium`；底本与学界主流异说并存且无法裁断 → `low`（low 站只进诗单，不连线，ADR 0002）。
- **正文用字仍以底本为准**（ADR 0001），核对完成即在 `base_text` 写「已逐字核对 p.N」。

### 10.4 诗页（入口 B 唯一新建的内容页）

frontmatter 沿用 §2.1，只增一行弱引用：

```yaml
source_refs: [source_<诗人拼音>_poem_catalog]
```

- **弱引用**：exporter 不解析、不校验这行（exporter 至今没有来源页索引，只有 `STORY_CONFIGS` 里硬列的文件名）。写错不报错，靠人读。ADR 0009 已接受这个代价。
- id 改为 `poem_<诗题拼音>_<作者拼音>`（ADR 0010）；**文件名仍是 `<诗题>.md`**，仅跨作者同题时改 `<诗题>（<作者>）.md`。文件名不是 id 的派生结果，同名文件会互相覆盖而 exporter 不会报错。
- 正文仍只允许 `## 原文`（§2.1 的 fail-closed 不变）。
- `base_text` 必须写**具体底本与核对状态**。底本已到位：`wiki/raw/sources/classical-texts/` 下的《小学生必背古诗词 75+80 首》PDF（ADR 0001 指定的汇编）。取值形如：
  - 已核对：「75+80 汇编 p.32（部编版二年级上册），已逐字核对 2026-12-10」
  - 未核对：「75+80 汇编（底本已到位，待逐字核对）」
  
  这是唯一能分辨「哪些诗被逐字校对过」的字段；**不得**在未核对时写「已核对」——`verify:footprint` 只检查含「汇编/底本」与「核对」两个词，判定不了真伪。
- ⚠️ **该 PDF 是扫描图，没有文字层**（337 页，每页一张图，0 字体、0 文本块，2026-12-10 PyMuPDF 实测）。因此「按页核对」只能用 OCR 或人工读图，无法用脚本抽取。这决定了两件事：① 页码引用必须人工登记，不能自动生成；② 批量导入时先核对正文，再落诗页，不要先落 155 个页面再回来校对。
- 底本 PDF 的文件名建议规范为 `raw/sources/classical-texts/小学生必背古诗词75+80首-底本.pdf`（现名带下载站后缀），不改内容。

### 10.5 站点落位（决定一首诗能否上地图）

按顺序判，全部通过才进足迹：

1. **作者可考**且 `author_id` 与人物页一致（ADR 0004）。
2. **年份可辩护**：能给出年份，`年份可信度` 取 high / medium（low 的站 `connects=false`，只进诗单，ADR 0002）。
3. **写作地可辩护**：能落到具体 `place_id`；写作地待考 → 只进诗单，诗页标「写作地待考」。
4. **`(年份, place_id)` 未被占用**：同年同地已有站 → 只进诗单，不新增行（ADR 0011）。
5. 站点行插在表格**年份升序**的正确位置，表格**表头逐字不动**。

骨架站是 **opt-in**：用户明确要求「补人生弧线/转折站」时才建，每人 ≤3 站，每站依据写进 §10.3 表的 `依据与异说`（没有诗也要留一行，`诗题` 写 `—`、`足迹` 写 `进`）。默认不建。

### 10.6 写作地地点页

- **一地名一页，复用优先**：先按 `name` / `modern_location` 查 `entities/places/`，能对上就复用，不新建。
- **禁止** `<地名>-<朝代>` 后缀页。仓库既有 `洛阳`（`place_luoyang`）与 `洛阳-东汉`（`place_luoyang_eastern_han`）两页同坐标，是历史遗留：**不迁移、不为它开先例、不再造第三页**。
- 坐标规则转 `history-map-geodata` skill 的「坐标考证方法」：`lat` 18–54、`lng` 73–135，拿不准用城市级精度 + `certainty: low` + `modern_location` 说明。诗的地点页**不需要** `场景标记`/`场景几何`/`map_bounds`（那些是故事地图页的字段）。
- 地点页只需 `type/place_id/name/lat/lng/map_label/modern_location/certainty/period/era`。

### 10.7 「其他诗」分区（site 改动，补录的可验收前提）

现状：抽屉在人物**有站点**时只渲染 `stops`，被 `poem_ids` 引用而未被任何站点引用的诗**没有任何入口**（只有零站人物才列出整个诗单）。不补这个分区，入口 B 的产出没人看得到。

- 位置：足迹态诗单（`exploration-drawer.jsx` 的 `footprint-panel`）底部，`stops` 列表之后。
- 触发条件：`poem_ids` 中存在未被任何 `stop.poem_id` 引用的诗。计数为 0 时**不渲染**（不留空壳标题）。
- 形态：折叠区标题「其他诗 · N 首」；展开后每行只显示诗题（年份可考时前缀年份），点击即打开诗页，走与站点行**同一个** `openPoem` 入口。
- 零站人物的现有整单视图保持不变——**不得**同时出现「诗单 + 其他诗」两个分区。
- 折叠状态不持久化，退出足迹态即复位。

### 10.8 验收（无时间线点亮）

```bash
cd wiki && npm run export:history            # 1 导出（诗不影响 timeline-rail，一轮即终态）
cd ../site && npm run sync:data              # 2 同步
cd ../wiki && npm run verify:footprint -- person_<拼音> --strict   # 3 数据完整性
cd ../site && npm test                       # 4 回归
cd ../site && npm run build                  # 5 构建
```

- **不存在「点亮」步骤**：诗不占时间线里程碑（ADR 0003），`story_status` 与 `story_id` 不为诗改动。spec §5.2 的两轮导出是故事点亮的产物，此处不适用。
- 建议连跑两次导出确认幂等（生成物零 diff），与 T7 的做法一致。
- `verify:footprint` 新增第 9 项（§10.9 的单向机检），它是本管线唯一的「诗目是否跟得上」判据。

交付硬指标：

```text
导出：Exported N history story bundle(s) successfully.  +  Exported M poem(s) and K footprint(s).
同步：Synced (N+M+K+1) history export file(s)
完整性：verify:footprint person_<拼音> → RESULT: PASS
```

### 10.9 诗目与系年单向机检（`verify-footprint-export.mjs` 新增第 9 项）

- 由 `person.name` 定位 `wiki/wiki/entities/people/<姓名>.md` 与 `wiki/wiki/sources/<姓名>-诗目与系年.md`（verify 现在只读产物，这项要读 wiki，属新增能力）。
- **fail**：`poem_ids` 中任一诗未出现在诗目表的 `poem_id` 列。
- **fail**：`poem_ids` 中任一诗在诗目表被标为 `待考`（未考订完不得进诗单）。
- **warn**：诗目表里有 `poem_id` 但不在 `poem_ids`（写了依据没录诗）。
- **warn**：人物页有站点但找不到对应的诗目页（入口 A 未完成分层的痕迹）。
- 表解析失败 / 表头不是 §10.3 那 8 列 → **fail**（防止用错表结构后静默通过）。

### 10.10 票据

票据清单、阻断关系与验收项**只存一处**：`docs/BACKLOG.md` §1（T10–T15）。本节不再维护副本（ADR 0012）。

依赖顺序速览（细节看 backlog）：

```text
T10 诗 id 带作者（预重构）
 └─ T11 补一首不上地图的诗 + 其他诗分区
     └─ T12 诗目与系年机检
         └─ T13 王安石（入口 A 全链路）
             └─ T14 skill 与索引
T15 底本逐字核对（并行，不阻塞代码）
```

> 需注意 T11 与本文件早期草稿（T11 曾写作「诗目与系年机检」、T12 曾写作「其他诗分区」）编号互换。以 `docs/BACKLOG.md` 为准。

### 10.11 本管线明确不做（backlog）

| 项 | 原因 |
| --- | --- |
| 同年多站 | 需放宽「年份严格升序」+ 改抽屉 + 改锁年语义（ADR 0011 已拒） |
| 一站多诗 | 破坏表头逐字匹配与单站单诗渲染 |
| 诗页独立路由 / 诗目索引页 | ADR 0003 已拒 |
| 词（宋词）的独立形制 | 长调断句与「一行一句」契约冲突，需另定正文契约 |
| 诗中之景图层 | 决议 12 |
| 骨架站自动化 | 纯手工考订，无法自动扩容（ADR 0005） |
| `洛阳` / `洛阳-东汉` 合并迁移 | 历史遗留，不在本管线范围内 |

> 全部开放项（含本管线之外的）统一登记在 `docs/BACKLOG.md`（ADR 0012）。本表只保留「本管线明确拒绝」的决策，不随进度维护。


