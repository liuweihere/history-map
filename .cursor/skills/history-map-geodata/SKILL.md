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
| 场景几何 | map-layer 页 `## 场景几何` 内嵌 ```json | 合法 GeoJSON FeatureCollection |
| 图例 | map-layer 页 `## 图例` | 非空列表 |
| 地图注记 | map-layer 页 `## 地图注记` | 可选，格式见下 |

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

## 场景几何（route-only，强约束）

**只生成 `route` 类 LineString。不生成 heartland / disturbance Polygon。**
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
- 单点故事（如管宁割席只有北海一个落点）：用极短线段表达"门口马车经过"意象（参考 story-009：3 顶点 0.06° 线段）
- 英文 `title` 用于图例/悬停

## map_bounds

`[west, south, east, north]`（frontmatter 一行数组）：全部落点外扩 2-3° 缓冲。
参考值：北方单点故事 `[100, 28, 126, 44]`；南方故事适当南移；全景缺省
`[78.0, 15.5, 132.0, 44.5]`。作用是故事打开时相机 fitBounds。

## 图例与注记

```markdown
## 图例

- route｜<中文标签，如 行军路线>

## 地图注记

- context｜<氛围注记文本>｜<lng, lat>
- route｜<路线注记>｜<lng, lat>
```

注记 kind 现行取值：`context`（气氛背景）、`route`（路线说明）、`label`（地名强调）、`place`（落点旁注）。文本经渲染挂在坐标处。

## 质量自查清单（生成后逐项过）

- [ ] 每个场景标记 place_id 在 event.places 且 place 页有合法坐标
- [ ] lat/lng 没写反（lat 18-54 / lng 73-135）；GeoJSON 坐标 [lng, lat] 顺序正确
- [ ] 场景几何只有 route LineString，无 Polygon
- [ ] route 端点 ≈ 场景标记落点；map_bounds 覆盖全部落点
- [ ] 图例/注记 kind 与现行取值一致
- [ ] 坐标拿不准处已标 `certainty: low` + 推定说明（不虚构精度）
