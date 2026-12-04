---
name: history-map-geodata
description: >-
  为 history-map 知识库的历史故事生成地图场景数据：地点坐标考证、
  place 页 lat/lng/map_label、map-layer 页的 map_bounds、场景标记、
  场景几何（route-only GeoJSON）、图例与地图注记。在录入新故事
  （history-story-ingest）过程中被调用，或用户直接要求考证某历史
  地点坐标/生成场景数据时独立使用。
---

# 历史地图场景数据生成（地理学家角色）

前置阅读：仓库根 `AGENTS.md`。本 skill 负责 L3 层的地理数据，产出全部
落在 wiki 页面里（site 不存任何故事数据）。

## 产出物清单（一个故事）

| 产出 | 落在哪 | 硬校验 |
|---|---|---|
| `lat`/`lng`/`map_label`/`certainty`/`modern_location` | 每个 place 页 frontmatter | zod 必填；中国范围 lat 18-54、lng 73-135 |
| `map_bounds: [west, south, east, north]` | map-layer 页 frontmatter | 长度 4 数字数组；缺省=中国全景 |
| 场景标记 | map-layer 页 `## 场景标记` 小节 | kind 枚举 capital/uprising；place_id ∈ event.places |
| 场景几何 | map-layer 页 `## 场景几何` 内嵌 json 代码块 | 合法 GeoJSON FeatureCollection |
| 图例 | map-layer 页 `## 图例` | 非空列表 |
| 地图注记 | map-layer 页 `## 地图注记` | 可选，格式见下 |

## display_type 选择表（现行取值，别造新词）

`display_type` 是 map-layer frontmatter 的自由字符串（exporter 只校验非空），
但站点叙事与既有数据已形成约定。**优先复用下表取值**，避免同一意象出现两个名字：

| 故事形态 | display_type | 既有例子 |
|---|---|---|
| 单点轶事 / 对话 / 一个人在某地发生的事 | `place_story` | 管宁割席、杨修绝妙好辞、谢道韫咏雪、兰亭雅集 |
| 宫廷政变 / 朝堂权谋 / 单点权力事件 | `place_story` | 司马懿装病、司马昭的野心（判据：地图上没有位移，只有城内一两个点） |
| 双方交谈、口舌交锋 | `dialogue_scene` | 曹操煮酒论英雄 |
| 行军赶路、找水找粮 | `march_corridor` | 望梅止渴 |
| 战败撤退、失守退却 | `retreat_corridor` | 项羽乌江自刎、**马谡失街亭** |
| 一个人长期行走救人的旅程 | `person_journey` | 名医张仲景 |
| 求法/传教/文化传播 | `cultural_route` | 汉明帝求法 |
| 一项技艺/器物的诞生 | `invention_origin` | 蔡伦造纸 |
| 渡江、过河立誓 | `river_crossing` | 祖逖闻鸡起舞 |
| 水路往返访友 | `waterway_journey` | 王徽之雪夜访戴 |

判断顺序：先问"地图要让孩子看到什么动作"——走、退、渡、访、做、说，再落表。

## 坐标考证方法（防"地图飞出去"）

1. 优先用今地考证：历史地名 → 今省市县 → 公认坐标。拿不准用城市级而非点级精度，标 `certainty: low` 并写 `modern_location`。
2. **自查铁则**：`lat` 纬度在前且 ∈ [18, 54]；`lng` 经度在后且 ∈ [73, 135]。`lat > 54` 必是写反。落点应落在故事时代该地名的地理区域（细柳在关中、垓下在皖北、乌江在皖苏交界长江边）。
3. 参考既有 place 页（如 `北海.md`：lat 36.70 / lng 119.10 / certainty low + modern_location 说明）。

## 场景标记（markers）

```markdown
## 场景标记

- place_<拼音>｜<主落点副标题>｜capital
- place_<拼音>｜<次落点副标题>｜uprising
```

- 每故事 1 个 `capital`（故事高潮/主落点）+ 0-2 个 `uprising`（起源/次要落点）
- 副标题是孩子在地图卡片上读到的短句（如「被围困之地」「最后选择点」）
- place_id 必须出现在 event 页 frontmatter `places:` 列表，否则导出报错
- ⚠️ `uprising` 是**唯一可用的次要落点 kind**，但它的字面意思是「起义」：标「主力等待之处」「退军大本营」这类落点时只是占位语义，图例里用文字把含义说清即可（真要加强语义需站点新增 kind，属 site 改动，另开任务）。三个落点以上时，克制的写法是只留 1 个 `uprising`，其余并入正文。

## 场景几何（route-only，强约束）

**只生成 `route` 类 LineString（多段行程可用 MultiLineString）。不生成 heartland / disturbance Polygon。**
依据：2026-10-07 渲染分工定稿——全部 6 个当时故事的 Polygon 已从 wiki
剥离（导出审计 6/6 route-only），后续魏晋 12 故事全部 route-only；Polygon
色块叠加是"套娃色块"问题的根因。大区域底色由常驻 Regions 层
（`site/public/data/static/regions.geojson` 8 大区）承担，不归故事数据管。

```markdown
## 场景几何

\`\`\`json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "properties": { "id": "story-route", "kind": "route", "title": "<英文标题，如 Gaixia To Wujiang Retreat>" },
      "geometry": {
        "type": "LineString",
        "coordinates": [[<lng, lat>, [<lng, lat>, ...]]
      }
    }
  ]
}
\`\`\`
```

- 顶点 3-6 个，可微弯（模拟路径感）；GeoJSON 坐标顺序 **[lng, lat]**（与 place 页 frontmatter 相反，注意别弄混）
- 端点应对齐场景标记的落点坐标
- **多段不相连的行程**才用 `MultiLineString`（如蔡伦造纸：洛阳 ⇄ 桂阳两段，现有 story_001 即此形态）；能连成一条就别拆
- **单点故事**（管宁割席、司马懿装病、司马昭的野心：地图上没有位移，只有城内一两个点）：以落点 `(lng, lat)` 为锚，直接套三点折线 `[[lng-0.015, lat+0.002], [lng, lat-0.005], [lng+0.015, lat-0.012]]`——保证 3 顶点、有方向感、落在 bounds 内。首尾不必是真实道路，表达"城门口一带发生的事"即可。
- **`## 政权叠加` 的判据是「地图上是否需要区分两方以上势力」**，不是"单点故事就要填"：需要（蜀魏、楚汉、司马氏 vs 曹爽/曹髦）→ 填 `sanguo`/`chuhan`；单一势力或个人轶事（曹操单军望梅、曹刘对话、一家人雅集）→ 不填。缺省则 `overlay_boundary: null`，只剩 8 大区底色。现有 21 个地图计划页中 6 页有 overlay，全部符合此判据。
- 英文 `title` 用于图例/悬停
- 生成后**用 `npm run verify:story -- <story_id>` 复查**：它会检查几何类型、坐标范围、bounds 覆盖，比肉眼可靠

## map_bounds

`[west, south, east, north]`（frontmatter 一行数组）：全部落点外扩 2-3° 缓冲。
参考值：北方单点故事 `[100, 28, 126, 44]`；南方故事适当南移；全景缺省
`[78.0, 15.5, 132.0, 44.5]`。作用是故事打开时相机 fitBounds。

## 图例与注记

```markdown
## 图例

- route｜<中文标签，如 行军路线>

## 地图注记

- region｜<区域 / 气氛注记>｜left: 56%; top: 26%
- disturbance｜<战事压力注记>｜right: 48px; top: 168px
```

- **图例 key 用闭合词表**（对齐 `场景标记` 与 `场景几何` 的 kind，别造新词）：`capital`、`uprising`、`route`、`backdrop`（政权/大区底色）、`river`（水系示意）。同一 story 内 key 不要重复——重复说明语义没想清（站点用 label 渲染，不会崩，但数据不干净）。
- **地图注记 kind 只有两个**：`region`（区域/气氛背景）、`disturbance`（战事/压力）。`extractAnnotationItems` 只认这两个，写 `context / route / label / place` 会直接抛 `Unsupported annotation kind` —— 旧版本本 skill 曾这么写，是错的，2026-12-04 修正。
- **位置是 CSS 定位，不是经纬度**：`left: 56%; top: 26%` 或 `right: 48px; top: 168px`（多个键用 `;` 分隔）。注记文本挂在坐标处的旧描述作废。

## 质量自查清单（生成后逐项过）

最可靠的方式是跑 `cd wiki && npm run verify:story -- <story_id>`，它会机检下列
大部分项目；下面是它的覆盖范围与仍需人工判断的部分：

- [ ] 每个场景标记 place_id 在 event.places 且 place 页有合法坐标（机检）
- [ ] lat/lng 没写反（lat 18-54 / lng 73-135）；GeoJSON 坐标 [lng, lat] 顺序正确（机检）
- [ ] 场景几何只有 route LineString/MultiLineString，无 Polygon（机检）
- [ ] map_bounds 覆盖全部落点（机检）
- [ ] 图例 key 在闭合词表内且不重复；地图注记只看 region/disturbance，位置写成 `left: 56%; top: 26%`（人工）
- [ ] route 端点 ≈ 场景标记落点（人工：机检只看范围不看语义）
- [ ] **大区高亮命中**（人工）：站点按「排序后第一个落点」做 PIP 判定大区（`regionIdForStory`），多落点故事若首个落点落在 8 大区之外会静默失去高亮；打开故事确认常驻大区确实亮着
- [ ] 坐标拿不准处已标 `certainty: low` + 推定说明（不虚构精度）（人工）
