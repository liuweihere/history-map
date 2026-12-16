---
name: history-map-geodata
description: 历史故事地图场景数据考证与生成：地点坐标、display_type、map_bounds、场景标记、route 几何、政权叠加、图例与注记。
---

# 历史地图场景数据生成（地理学家角色）

前置必读：`AGENTS.md`（`lat`/`lng` 顺序与 `route-only` 硬约束 #2、#3）。地图页 17 节骨架见 `.cursor/skills/history-story-ingest/TEMPLATES.md`。

## 1. `display_type` 约定取值表

先问「地图要让孩子看到什么动作（走 / 退 / 渡 / 访 / 做 / 说）」，优先复用既有取值：

| 故事空间动作 | `display_type` | 典型例子 |
|---|---|---|
| 单点轶事、朝堂政变、城内雅集（无城际位移） | `place_story` | 管宁割席、谢道韫咏雪、司马懿装病 |
| 双方对坐交锋 | `dialogue_scene` | 曹操煮酒论英雄 |
| 行军进发、长途迁徙或北伐 | `march_corridor` | 望梅止渴、衣冠南渡 |
| 战败撤退、失守南退 | `retreat_corridor` | 项羽乌江自刎、马谡失街亭 |
| 个人跨区游历或归乡 | `person_journey` | 名医张仲景、莼鲈之思 |
| 文化求法与远途传播 | `cultural_route` | 汉明帝求法 |
| 器物与技艺诞生 | `invention_origin` | 蔡伦造纸 |
| 渡江击楫、江河对峙 | `river_crossing` | 祖逖闻鸡起舞 |
| 水路行舟访友或寻幽 | `waterway_journey` | 王徽之雪夜访戴、桃花源记 |

## 2. 坐标考证与 `map_bounds`

- **今地锚定**：历史地名 → 今省市县 → 公认坐标。具体点位不确切时取郡治/城市级坐标，标 `certainty: medium` 或 `low` 并在 `modern_location` 写清考据范围（如东晋江乘金城须明辨在南京东北而非甘肃兰州）。
- **坐标顺序**：place 页 frontmatter 为 `lat`（`18–54`）在前、`lng`（`73–135`）在后；`## 场景几何` GeoJSON 内为 **`[lng, lat]`**。
- **`map_bounds: [west, south, east, north]`**：包裹全部落点与 `route` 顶点后再向四面各外扩 `2–3°`，防打开故事时相机裁切边角标签。

## 3. 场景标记、路线几何与政权叠加

- **`## 场景标记`**：`- place_<拼音>｜<地图卡片副标题>｜<capital|uprising>`。
  - 每篇 1 个 `capital`（主落点）+ 0–2 个 `uprising`（起点或次落点；`uprising` 是当前唯一可用的次落点枚举，具体语义靠副标题与图例说明）。所有 `place_id` 必须列在 `event` 页 `places:` 中。
- **`## 场景几何`**：只放 `kind: "route"` 的 `LineString`（多段不相连行程才用 `MultiLineString`），3–6 个微弯顶点，首尾对齐落点坐标；虚构文学空间（如桃源洞天）只画真实郡治旁的短程溪行示意线，**绝不画 `Polygon`**。
  - **单点无位移故事**：以落点 `(lng, lat)` 为锚取微折线 `[[lng-0.015, lat+0.002], [lng, lat-0.005], [lng+0.015, lat-0.012]]`（3 顶点，落在 bounds 内）。
- **`## 政权叠加`（可选）**：判据是**地图上是否需要区分两方以上并立政权**。需要（楚汉、魏蜀吴、三国归晋）填 `chuhan` 或 `sanguo`；单一政权或个人轶事省略该节（导出 `overlay_boundary: null`，保持 8 大区纯净底色）。

## 4. 图例与地图注记（强格式校验）

- **`## 图例`**：`- <key>｜<中文说明>`。`key` 闭集：`capital`、`uprising`、`route`、`backdrop`、`river`（同一故事内 `key` 不重复）。
- **`## 地图注记`**：`- <kind>｜<文本>｜<CSS 定位>`。
  - `kind` 导出器只认 **`region`**（区域/风物氛围）与 **`disturbance`**（战事/局势压力），写其他词直接抛 `Unsupported annotation kind`。
  - 第三段是 CSS 定位（如 `left: 56%; top: 26%` 或 `right: 48px; top: 168px`），不是经纬度。

## 5. 完成判据

1. `npm --prefix wiki run verify:story -- <story_id> --strict` 地理相关项全部通过（坐标范围、几何线型、`map_bounds` 覆盖、`places` 闭合）。
2. 人工核对两项机检不覆盖的语义：① `route` 首尾与场景标记落点吻合；② 排序后第一个落点落在常驻 8 大区（`site/public/data/static/regions.geojson`）范围内，确保故事态大区底色正常高亮。
