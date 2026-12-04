# PLAN · 常驻"历史地理大区"静态底衬图层（Regions as Static Stage）

> 状态：**已在本仓库完整落地并浏览器验证通过**（2026-10-04）。
> 数据链路（wiki 导出 → sync → build）全绿；旧快照的"图层不渲染"问题未复现。

## 背景与设计原则

山川河流的地理格局几千年不变。把 `Region` 定义为"静态的地理文化大区"，
作为地图上永不卸妆的固定舞台，对 6-7 岁儿童建立中国地理"大局观"极其友好。

- **非侵入**：不改动单故事选中状态机，不新增"未选中"UI 状态。
- **解耦渲染**：8 大区 GeoJSON 独立加载，零依赖故事数据，常驻底层。
- **渐进增强**（三层适配）：
  1. 大区图层独立渲染（零依赖，即使所有故事无坐标，8 大区依然常驻）；
  2. 有坐标的故事 → 落点 Marker + PIP 判定高亮所在大区；
  3. 只有时间的 planned 里程碑 → 可选 `region_id` 字段，点击时间轨 flyTo
     到大区中心并高亮；连 `region_id` 也没有 → 仅时间轨置灰，地图不动不崩。

## 八大区定义（data/static/regions.geojson）

| id | name | subtitle | color | label_position |
|----|------|----------|-------|----------------|
| guanzhong | 关中 | 帝王基业 | #E8E0CF | [108.6, 34.9] |
| zhongyuan | 中原 | 兵家必争 | #EAD9B8 | [114.6, 34.3] |
| jiangnan | 江南 | 水乡与诗词 | #DFE9DC | [120.2, 30.4] |
| bashu | 巴蜀 | 天府盆地 | #E3E7D4 | [105.6, 30.6] |
| yanzhao | 燕赵 | 燕赵悲歌 | #EDE3DA | [116.8, 39.2] |
| jingchu | 荆楚 | 江湖云梦 | #E0E6E4 | [112.8, 29.6] |
| qilu | 齐鲁 | 孔孟泰山 | #F0E4D0 | [119.6, 36.4] |
| hexi | 河西走廊 | 丝路驼铃 | #EAE2D8 | [99.6, 39.3] |

GeoJSON Feature 层带数字 `id`（1..8，供 feature-state 用），properties 含
`{ id, name, subtitle, color, label_position, focus_zoom }`，多边形为 8-11 顶点
简易 Polygon。关键校验点：垓下(117.35, 33.0) ∈ 中原、乌江(118.50, 31.7) ∈ 江南。

## 渲染与交互（MapLibre）

- 图层 `regions-fill`（`fill-color: ["get","color"]`，opacity 0.2 → 高亮 0.45）
  与 `regions-outline`（#C5B59E 虚线 1.2px），插入故事图层之下（beforeId）。
- 大区名标签用 DOM Marker（`.region-label`，古风衬线 12px，#7A6855），
  因现有 style 未配置 glyphs，不能用 symbol 文本层。
- 高亮用 `map.setFeatureState({ source, id }, { highlight })`。
- 点击大区多边形：`flyTo(center, focus_zoom ?? 6)` + 高亮，不改选中状态。
- 故事加载后按 `regionIdForStory()` 高亮所在大区（显式覆盖表优先，PIP 回退）。
- planned 里程碑点击：仅 flyTo + 高亮（`focusRegion: { id, nonce }` prop）。

## 文件改动清单（在 llm-wiki 旧快照中已完成）

| 文件 | 动作 | 内容 |
|------|------|------|
| `site/public/data/static/regions.geojson` | 新增 | 8 大区 FeatureCollection |
| `site/lib/history-regions.js` | 新增 | pointInPolygon / findRegionFeature / regionIdForStory / milestoneRegionId + 种子表（16 条 planned 里程碑映射） |
| `site/components/history-map-stage.jsx` | 修改 | regions 图层垫底、DOM 标签、feature-state 高亮、大区点击 flyTo、focusRegion prop |
| `site/components/history-atlas-app.jsx` | 修改 | buildMilestones 增加 regionId、interactive 放宽、点击分支、focusRegion 状态（切故事时重置） |
| `site/app/globals.css` | 修改 | `.region-label` 系列 + `.timeline-stop--preview` 虚线样式 |
| `wiki/scripts/export-history-data.ts` | 修改 | timelineRailSchema 增加 `region_id: z.string().nullable().default(null)`，读表 `region_id` 列（表格暂不加列，字段缺省 null，站点种子表兜底） |

时间轨状态新增 `preview`：无 story_id 但有 region 的 planned 里程碑可点击
（虚线圆圈样式），点击后地图飞至对应大区。

## 遗留问题

- 【已解决】浏览器验证时发现：旧快照站点上地图 story marker 与大区图层均未渲染
  （DOM 0 marker，无控制台报错、fetch 均 200）——经确认为旧快照环境特有的问题，
  与 Regions 实现本身无关；移植到本仓库时不再视为阻塞项。
- 【已验证】本仓库浏览器实测：8 大区标签 DOM 全渲染、位置地理关系正确、
  点击江南标签 flyTo 生效（地图飞至聚焦、其余大区标签移出视野）、
  无控制台错误；PIP 全部校验点通过（垓下∈中原、乌江∈江南、曲阜∈齐鲁、
  白登∈域外等 29 项）。

## 移植到本仓库（history-map）的适配说明

本仓库已比旧快照演化很多：水彩底图、`dynasties.geojson`（疆域随朝代）、
story_005、地图场景数据迁入 wiki（site/lib 已无 story-map-geo.js）。
移植时注意：

1. regions 图层应插在 dynasties 图层之下/之上需按水彩新样式视觉调参
   （fill-opacity 0.2 起步，避免与朝代疆域叠加过重）。
2. `regionIdForStory` 的坐标来源从 `placeCoordinates`（story-map-geo.js）
   改为本仓库 wiki 导出的地图场景数据里的 place 坐标。
3. 里程碑 `region_id` 的 wiki 侧表格列与本仓库 schema 同步（可选列）。
4. 8 大区与 dynasties 疆域是互补关系：Region = 常驻地理骨架（不变），
   dynasties = 政治疆域（随时间轴变化），两者叠加正是"舞台 + 剧目"。

## 落地记录（本仓库实际改动）

| 文件 | 内容 |
|------|------|
| `site/public/data/static/regions.geojson` | 8 大区 FeatureCollection，Feature 数字 id 1..8（feature-state 主键），深化水彩色板（原 pastel 与纸面过近不可见） |
| `site/lib/history-regions.js` | pointInPolygon / findRegionFeature / regionIdForStory / milestoneRegionId + 6 条 story 覆盖表 + 16 条 planned 种子表 |
| `site/components/history-map-stage.jsx` | regions-fill/outline 位于 china-backdrop **之上**、dynasties 之下（fill 0.45→高亮 0.75）、DOM 标签、feature-state 高亮、点击 flyTo(center, focus_zoom)、focusRegion prop、故事加载高亮所在大区 |
| `site/components/history-atlas-app.jsx` | buildMilestones 增加 regionId、preview 状态（虚线圆圈可点）、focusRegion 状态（切故事重置） |
| `site/app/globals.css` | `.region-label` 系列（古风衬线 12px、#7A6855）+ `.timeline-stop--preview` |
| `wiki/scripts/export-history-data.ts` | timelineRailSchema 增加 `region_id` 可空列，缺省 null，站点种子表兜底 |

多边形边界修正记录：燕赵西南角与齐鲁北部重叠（济南误入燕赵）→ 燕赵边界
北收、齐鲁西南角下扩包裹曲阜、中原东北角收窄让出曲阜给齐鲁。

## 视觉调参记录（三轮迭代）

**R1 不可见问题**：regions 图层垫底被不透明 `china-backdrop-fill`（#F8F2E8）
盖住 + pastel 色板与纸面过近 → 图层移到 backdrop 之上、色板深化。

**R2 过重问题**：0.45 opacity 在水彩底图上抢戏 → 降至 0.15（高亮 0.45），
线框回归 #C5B59E。

**R3 坐标重制（2026-10-07 用户紧急修整）**：8 大区多边形按明确的经纬范围
重写（关中 106.5~110.5/33.5~35.5、中原 111~116.5/33~36、江南 118~122.5/
29.5~33、巴蜀 102~108/28~32.5、燕赵 114.5~119.5/37~41、荆楚 110~115.5/
28~32.5、齐鲁 116.5~122.5/35~38.5、河西 96~104/37~41），中心点同步更新；
荆楚南界下移至 27.6 保证长沙 (112.98,28.19) ∈ 荆楚。校验点：南阳∈中原、
乌江∈江南、长沙∈荆楚、各区中心∈本区、垓下/邺城/敦煌∈域外。

**story-003 旧多边形清理**：`医圣故乡/坐堂行医` 虚线框与东汉疆域色块来自
wiki 地图数据（story-heartland/story-disturbance Polygon），非组件写死——
在 `wiki/entities/map-layers/200-名医张仲景-地图计划.md` 删除两个 Polygon
与两条 region 注记及图例 backdrop 项，只保留南阳/长沙 marker + 路线
LineString + "乱世瘟疫的年代"气氛注记，重新导出生效。

## 渲染分工定稿（2026-10-07 终极修正）

**排查确认：代码中不存在任何"点线转多边形"算法**（buffer/convex/turf/hull
全文检索零命中）。"套娃色块"的真正来源是各故事 wiki 地图计划里手写的
`story-heartland`/`story-disturbance` Polygon 数据被通用图层如实渲染。

**三层分工定稿（强约束）**：
1. 底层 Regions：`regions.geojson` 8 大区 fill(0.15)+虚线边框+纯文字标签
   （透明背景、text-shadow halo，无卡片框）；
2. 中层 Route：故事 geometry 的 LineString/MultiLineString → `story-route-line`
   （#8B5A2B、2.5px、[2,2] 虚线、0.85）；**全部 6 个故事的
   heartland/disturbance Polygon 已从 wiki 地图计划批量剥离**（导出审计：
   6/6 route-only geometry）；
3. 顶层 Markers：故事 places 的 DOM Marker 卡片。

**严禁**：代码中将 LineString/Point 转换为 Polygon 的任何算法。

另：验证时若在同一浏览器标签页反复导航数十次，WebGL 上下文耗尽会
导致 map 初始化静默失败（load 事件不发、0 marker）——换新标签页即恢复，
非代码问题，勿重复排查。

## 朝代疆域层彻底移除（2026-10-07 套娃根因修复）

**用户复报"还是套娃呀 项羽故事"后的排查结论**：浏览器实况证实页面仍
加载 `dynasties.geojson` —— 残留的第四层"朝代疆域"才是套娃根源。
项羽故事（前 202）命中 `chu-han` 疆域多边形，几乎覆盖整个中国，
以 fill-opacity 0.3 叠在 8 大区（0.15）之上，加上不透明底图形成三层色块叠加。

**三层分工规范里根本没有"朝代疆域层"的位置**，处理方式 = 整层删除而非调参：

- `history-map-stage.jsx` 删除：
  - `dynasties.geojson` fetch、`dynasty-boundaries` source、
    `dynasties-fill`/`dynasties-line` 图层对、`buildDynastyFilter()`、
    `dynastyLayersReady` state 及其 setFilter effect；
  - 死图层 `han-heartland-fill/outline`、`yellow-turban-disturbance-fill/outline`
    （数据侧早已剥离，纯代码残留）；
  - `currentYear` prop 及 `history-atlas-app.jsx` 的传参（时间轴年份变化
    不再驱动地图图层，`selectedYear` 仅用于里程碑交互态）。
- `dynasties.geojson` 数据文件保留在 `data/static/` 备用，不再被引用。
- 重建后 bundle 审计：`dynasties-fill|han-heartland|yellow-turban|dynasty-boundaries|buildDynastyFilter`
  在 `.next/static/chunks/` 零命中；`regions-fill`/`story-route-line` 正常在列。
- 视觉复核（http://localhost:3457 项羽故事）：8 大区水彩 + 垓下/乌江 Marker +
  单条棕色虚线南退路线，无任何叠加疆域色块。

最终叠放序（三层定稿）：`parchment-base → china-backdrop → regions(0.15)
→ story-route-line → DOM markers/labels`。

## 水彩晕染版图视觉升级（2026-10-07 第二轮）

**需求**：8 大区从"生硬多边形"升级为"自然水彩晕染版图"。

1. **虚线边框彻底移除**：删除 `regions-outline` line 图层，大区交界
   全靠柔和填充色差呈现，不再有任何描边。
2. **`regions.geojson` 重建为自然水彩边界**：新增
   `site/scripts/build-watercolor-regions.mjs`（确定性种子 mulberry32，
   可重复构建）。每区 8 点地 形骨架 → 沿边插入垂直方向微曲折中点
   （模拟山脊/河曲，偏移 ≤ 段长 18% 防自交）+ 质心外扩 0.22°~0.3°
   （邻区自然贴合）→ **每区 24 顶点**（要求 15~25）。
   骨架依自然地理手调：中原北缘抬至 ~35.4 接燕赵；江南西北角覆盖南京；
   燕赵东南角内收让出济南；河西走廊西延至敦煌、东南覆盖武威。
   验证：22 城归属 PIP 全过、无双重叠压（九江/太原在体系外留白属正常）。
3. **标签质感**（DOM Marker，等效 MapLibre Symbol 参数）：
   `font-size 15px / letter-spacing 0.2em / #5C4A38 深褐 /
   #FAF6F0 三层 halo (2/4/6px)`，副标同色系。
4. **高亮透明度**：默认 0.15 不变，高亮 0.45 → **0.38**（柔和不刺眼）。

验证注意：截图/快照工具取不到 WebGL canvas 时，先关掉多余地图标签页
（每页占一个 WebGL 上下文，累计十几个即耗尽 GPU 配额，地图静默空白），
主标签页刷新即恢复。

## 底图架构修正：现成矢量底图替代手画地理（2026-10-07 第三轮）

**架构死穴**：原 style 是近乎空白的 JSON + 手画 china-base 陆地轮廓，
没有海岸线/水系/地形，逼着用 GeoJSON 手补地理 → 永远像"干瘪贴纸"。

**修正**（`history-map-stage.jsx`）：
1. `maplibregl.Map.style` 直接载入 **CartoDB Positron**
   (`https://basemaps.cartocdn.com/gl/positron-gl-style/style.json`)，
   海岸线/长江黄河水系/自然陆地自动呈现；
2. 彻底删除手画陆地：`china-base.geojson` fetch、`china-backdrop-fill/
   shadow/outline` 三图层、相关 `story001-overlay` 混装全部移除，
   source 只挂业务数据（路线 + 大区）；
3. `loadBasemapStyle()` 带离线退化：CDN 不可达时回退纯羊皮纸背景
   （`#EFE9DC`），并在容器挂 `map--basemap-off` class 去除滤镜，
   地图永不空白；
4. 古风滤镜：`.maplibregl-canvas { filter: sepia(0.15) contrast(0.95)
   brightness(1.02); }`（替换原 `filter: none` 两处残留）。

**叠放序（最终）**：CartoDB Positron 底图 → regions 水彩(0.15/0.38)
→ story-route-line → DOM markers/labels。

`china-base.geojson` 与 `scripts/build-china-base.mjs` 保留在仓库备用，
不再被前端引用。验证：bundle 中 `china-base` 零命中、CartoDB URL 在列；
浏览器复核 marker 渲染正常。

## 浅蓝海洋 + 马卡龙水彩版图（2026-10-07 第四轮视觉对齐）

**风格目标**：经典历史地图 —— 浅蓝海洋包裹米白陆地 + 低饱和马卡龙大区。

1. **底图调色**（`style.load` 后 `setPaintProperty`，Positron 图层 ID
   已实测核对）：
   - `water` → `#A2C9E6` 浅蓝海洋（`water_shadow` 同步 `#B4D2E9`）；
   - `background` → `#F6F3EB` 米白陆地；
   - `waterway` → `#77A3C7` 河流/海岸线加深；
   - `boundary_country_inner` → `#B8A98D` 国界柔褐。
2. **马卡龙大区色板**（regions.geojson color + 生成脚本
   `MACARON_PALETTE` 同步防回退）：
   关中 #EDE0C8 淡禾黄 / 中原 #F7D2C4 淡珊瑚橘 / 荆楚 #CBE3D5 淡水绿 /
   江南 #D9E2F3 淡浅蓝紫 / 巴蜀 #E2D8E8 淡丁香紫 / 燕赵 #D8E3D8 淡鼠尾草绿 /
   齐鲁 #FCE8D5 淡奶杏 / 河西 #E5E0CE 淡灰金。
3. **透明度**：regions-fill 未选中 **0.45**、高亮 **0.75**。
4. **标签**：`#3D352E` 深灰棕 + 白色半透明三段 halo，直接印在水彩块上，
   无卡片背景；canvas 滤镜去 sepia 改 `contrast(0.97) brightness(1.01)`
   （避免泛黄干扰马卡龙色）。

## 底图标签汉化：localIdeographFontFamily 本地字体方案（2026-10-07）

**问题**：底图（CartoDB Positron）标签全部英文（`{name_en}`）。

**排查**：瓦片自带 `name:zh` 字段（z7 青海湖一带实测存在），但公共字体
CDN 无任何 CJK pbf —— Carto/OpenFreeMap 仅拉丁（`Noto Sans SC` 等 404），
`fonts.openmaptiles.org` 返回假 200（HTML 404 页），demotiles 仅极简 Demo
拉丁切片。自托管完整 CJK 字体需数十兆，不值。

**方案（MapLibre 官方推荐路径）**：
1. Map 构造加 `localIdeographFontFamily: "'PingFang SC',
   'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif"`
   —— CJK 字形由客户端本地字体即时生成 SDF，拉丁字符照常走 CDN pbf；
2. `style.load` 后把所有 symbol 层 text-field 批量切为
   `['coalesce', ['get','name:zh'], ['get','name:zh-Hans'],
   ['get','name:latin'], ['get','name']]`；
3. 曾试过"隐藏全部底图标签 + 自制 DOM 中文地理标签"的绕路方案，
   已撤销（geo-labels.json 及挂载代码删除）——底图 name:zh 本身
   自带中文海洋/江河/城市名，DOM 标签全冗余。

验证：bundle 含 localIdeographFontFamily；浏览器渲染正常。

## 历史政权按需叠加层（2026-10-07 三国预备）

**方案**："8 大区宏观常驻 + 特殊故事按需叠加"——五层渲染堆叠：
`CartoDB 底图 → regions(8 大区) → historical(政权, 可选) →
story-route → DOM markers`。

**数据管线**：
1. wiki schema（`export-history-data.ts`）scene 加 `overlay_boundary`：
   `z.enum(["chuhan","sanguo"]).nullable().optional()`，来源为地图计划
   md 的「政权叠加」区块（未填 → null 纯净底座）；
   注意导出后必须跑 `sync-history-data.mjs` 才会进 site；
2. `scripts/build-historical-boundaries.mjs` 生成
   `public/data/historical/{sanguo,chuhan}.geojson`：
   - **确定性水彩环**（非随机）：共享边两国对同一对锚点算出相同曲率
     中点（canonicalPair + 方向无关正弦），边界逐点重合 → 政权互斥，
     零重叠零缝隙（这是与 8 大区随机水彩的关键差异）；
   - 魏蜀/魏吴共享锚点常量（W_SHU_NW/NE、W_WU_NW/NE）标注在骨架里；
   - 色板：魏 #E8D5A3 / 蜀 #BCD9C3 / 吴 #B8CFE0；汉 #D9C8A8 / 西楚 #E5C8B8
     （各承接对应大区色系）；properties 带 name/capital/kind:"faction"；
   - 验证 18 城 PIP 全过：魏(洛阳/许昌/襄阳/合肥/街亭)、
     蜀(成都/汉中)、吴(建业/赤壁/江陵/广州)、
     汉(南郑/长安/成都)、西楚(彭城/垓下/南阳)。

**组件**（`history-map-stage.jsx`）：story.scene.overlay_boundary 有值时
fetch `/data/historical/<id>.geojson` → `historical-fill` 图层
（0.42/0.62 透明度 + 900ms 淡入过渡）+ 政权名 DOM 标签（`.faction-label`
大字 + 都城小注，21px/10px）+ regions-fill 整体压暗让位
（0.45→0.12，高亮 0.75→0.2）。传记故事（overlay_boundary null）
不受影响，仍纯净 8 大区底座。

已为项羽故事（楚汉相争）声明 `chuhan` 叠加作为首个用例；
三国故事只需在地图计划 md 写「政权叠加: sanguo」即可。

### 叠加层视觉修正（2026-10-07 用户反馈：遮挡 8 大区 + 楚汉太小）

1. **透明度重配**：historical-fill 0.42→**0.30**（高亮 0.5），
   regions-fill 让位从 0.12 提回 **0.28**（高亮 0.45）——
   政权是"浮层"不是"遮挡层"，大区水彩与底图地理仍透出；
2. **楚汉疆域扩大**（骨架重锚）：
   - 西楚 = 梁楚九郡 + **江东**（都彭城；含会稽——乌江/吴中是项羽
     根据地，垓下→乌江退路线全程在楚境）；
   - 汉 = 关中 + 陇西 + 汉中 + 巴蜀（都标长安，前202 已迁都）；
   - 赵国（邯郸）/齐国（临淄）/洛阳刻意留白 → 给"当时不止两家"
     留教学空间；
   - 验证 13 地点 PIP 全过（含乌江/吴中/广陵属楚，
     邯郸/临淄/洛阳留白）。








## 2026-10-07 · 魏晋名士 12 故事批量录入（三站：中原北方 / 建康 / 山水江南）

### 录入清单（11 新故事 + 望梅止渴已有 = 12）

**第一站·中原北方**
- 220 曹植七步成诗（邺城/河北临漳）→ story_006，`overlay_boundary: sanguo`
- 245 王戎道边苦李（洛阳）→ story_007，纯净底座
- 280 嵇绍鹤立鸡群（洛阳）→ story_008，纯净底座
- 190 管宁割席（北海/山东潍坊青州）→ story_009，纯净底座
- 199 曹操望梅止渴（宛城）→ story_005（此前已录）

**第二站·建康（东晋都城）**
- 375 谢道韫咏雪 → story_010，纯净底座
- 330 王羲之坦腹东床 → story_011，纯净底座
- 380 顾恺之渐至佳境 → story_012，纯净底座
- 313 祖逖闻鸡起舞/击楫中流（京口/镇江）→ story_013，
  渡江 LineString（京口→长江北岸）

**第三站·山水江南（浙江）**
- 360 王徽之雪夜访戴（山阴→剡县）→ story_014，
  剡溪雪夜水路 6 点 LineString（全站最具留白意境的路线）
- 199 杨修绝妙好辞（上虞曹娥碑）→ story_015，纯净底座
- 353 王羲之兰亭雅集（绍兴兰亭）→ story_016，曲水流觞小溪线

### 每故事 5 件套 + entities
- events / child-stories(-age7) / parent-notes / map-layers /
  sources（史料提要 + **小星星讲述占位**——待孩子真讲后回填）；
- 新增 place 9：邺城、洛阳(通用)、北海、建康、京口、山阴、剡县、
  兰亭、上虞；新增 person 11：曹植、王戎、嵇绍、管宁、华歆、谢道韫、
  王羲之、顾恺之、祖逖、王徽之、杨修（frontmatter 按 schema：
  name/roles/source_refs/lat/lng/map_label/certainty）。

### 管线与站点
- `export-history-data.ts`：STORY_CONFIGS +11（story_006~016）、
  PERSON_FILE_BY_ID +11、PLACE_FILE_BY_ID +9；
- 时间线表：新增 7 行、升级 4 行 planned→recorded（管宁割席 190、
  坦腹东床 330、雪夜访戴 360、咏雪 375），97 节点 / 17 可唤醒；
- `history-atlas-app.jsx` 修复：同年双节点（如 220 三国鼎立 vs
  曹植七步成诗）dock 优先命中 interactive 节点，避免误显示
  "骨架节点，故事录制中"。

### 验证
- export 17 bundles ✅ / sync 35 files ✅ / next build ✅ /
  浏览器：目录 97 节点 17 已录制、11 个新故事可点击唤醒、
  曹植页 sanguo 叠加正常、七步导图 6 步完整展示 ✅

---

> **2026-11-09 设计更新：** 本文件末尾「V3 · 社区适配器与时空探索设计」是
> 适配器、时间轴和故事交互的当前权威方案。以下 V2 内容保留作为评审历史；
> 与 V3 冲突时，以 V3 为准。V3 是待实施设计，不代表已完成或已通过测试。

## 江山时序（jiangshan-map）数据资产嫁接 · 2026-11-09 立项 → 同日 V2 架构重写（评审后）

> 状态：**V2 规划冻结，本轮零代码改动**。初版方案经双评审
> （适配器工程 + 历史与学习设计）后重写为 Phase 0~5 路线；
> 评审全部关键事实主张已逐条本地核实（见"评审裁决"）。
> 问卷结论：范围 = **全部 18 朝** polity 层；发布预期 = **将来开源或
> 商业化**（许可合规 = 硬性发布门槛，非脚注）。

### 对上游项目的认识（2026-11-09 本地实测）

《江山时序》`~/Documents/GitHub/jiangshan-map-main`：纯静态 vanilla JS
站点（无框架、自绘渲染，**不是 MapLibre**），GPL-3.0，1.9K star。
可嫁接的是**数据资产与交互设计**，代码本身不可直接移植。

**数据资产（`data/atlas/` 为可编辑源，198 张快照；`scripts/export_geojson.js`
导出标准 RFC 7946 GeoJSON，本机实测跑通）**：

| 导出物 | 内容 | 实测体积 |
|--------|------|----------|
| `snapshots/<id>.geojson` ×196 | 每阶段疆域：`polity`（政权）+ `region`（一级政区）两层；feature 带 `bbox`，properties 含 `layer/title/title_en/category/kind/role(main·rival)/tint/anchor[经,纬]` | 全量 51.3MB；**仅 polity + 本部 bbox(73~135E/18~45N) 裁剪 = 26.8MB**，单张中位 128KB/最大 225KB |
| `index.json` | 朝代 → phases → 快照文件的 `from/to` 年份映射（边界年属后朝：-202 已属西汉 `s_xihan_a`；楚汉 -206~-203 = 秦朝内部 phase `s_qin_chuhan`，含 汉(刘邦)/西楚(项羽)/赵·代/齐/燕 复国诸侯——正好补上我们此前刻意留白的教学点） | 3.6KB |
| `corridors.geojson` | 长城/运河/丝绸之路，带 `from/to` 显示年份区间 | 10KB |
| `settlements.geojson` | 历代城池点位（古今名对照，是否都城） | 372KB |
| `milestones.geojson` | 编年大事点位（496 条，带年份+site） | 183KB |
| `modern/` | 河流/湖泊/水系注记，`appear/vanish` 表示古河道古湖起止年份（黄河改道、云梦泽消长） | 84KB |
| `geojson/jiangshan-locate.js` | 零依赖按需加载库：只载 index.json + 命中的那一张快照，bbox 预筛 + PIP | 可直接借鉴思路 |

**许可红线**：polity/region/settlements/milestones/corridors = GPL-3.0
（复用须署名「江山时序 Jiangshan Atlas」+ 上游来源；
本项目私有家庭用途无碍，若将来开源需随数据附署名）；
**`prefecture` 郡州府层源自 CHGIS，学术非商业且禁止再分发——严禁引入**
（默认导出即不含，保持默认即可）；1949 后年份与现代省界不导出。

### 评审裁决（2026-11-09 双评审，事实主张已本地核实）

| # | 评审主张 | 核实 | 裁决 |
|---|---------|------|------|
| 1 | 故事年份 ≠ 地图参考：项羽(-202)自动解析到 `s_xihan_a`（汉已统一的**结局**），而非叙事中的楚汉**局势** | 实测属实（边界年规则：-202 属西汉） | **采纳**：schema 三字段拆分 story date / map_ref(审定) / rationale；年份查找仅作默认建议，审定可覆盖 |
| 2 | selectedYear 被当故事身份，同年多故事串线 | 实测：199 CE 三故事（煮酒论英雄/望梅止渴/绝妙好辞）`find()` 永远命中第一条 | **采纳**：Phase 0 改 story_id 选中，milestone 用独立 ID；年份是日期不是身份 |
| 3 | 漫游模式数据面自相矛盾（声称零 wiki 依赖，又要金点跳故事；milestone 导出无 story_id，按年匹配不安全） | 属实（导出物无 story_id） | **采纳**：显式**审定桥接表** milestone→0..n story_id；未匹配不硬连 |
| 4 | 地图会教出虚假确定性（示意边界被当精确国界） | 属实（上游自述 schematic approximations） | **采纳**：四类知识标签 + 年份/快照解耦声明 + 覆盖缺口提示 |
| 5 | "可打开"≠"已讲述"（讲述文件可能是占位） | 实测属实：曹植讲述原文即占位；导出 JSON 的 child_story 无任何状态字段 | **采纳**：导出 narration_status(placeholder/recorded)；UI 区分 可用/已讲述/已探索 三态 |
| 6 | 逐年显示单一在位君主 → 暗示天下一统 | 上游备有分区年表(REGIONAL_ERA_TRACKS)佐证风险真实 | **采纳，缓 UI 不缓数据**：monarchs.json(351 条/13KB) 随管线产出；UI 待能绑定具体政权后再上 |
| 7 | crossfade 暗示领土渐变 = 发明史料 | — | **采纳**：默认相位硬切换；动画仅可选、标注"视觉过渡非复原"、respect prefers-reduced-motion |
| 8 | 本部 bbox 裁剪会剪掉必要语境 | 本仓库前科："白登∈域外"曾是 PIP 校验点；236 骨架含张骞西域 | **采纳，撤回裁剪**：全量几何入库（polity 未裁剪体积 Phase 1 实测，量级 ~30MB）；先测量后优化 |
| 9 | attributionControl:false 使底图署名悬空 | 实测 `history-map-stage.jsx:148` | **采纳**：Phase 0 修复（恢复 attribution 或自绘 credit 组件） |
| 10 | 河流/湖泊来源待查（README 称公有领域 vs 导出器统一 GPL 标） | 属实（两处文本矛盾） | **采纳**：Phase 1 查证后定该层许可标签，存疑则不入 |

**保留的既有原则**：薄适配器/确定性输出/底色板板不可侵犯/图层取舍，
连同三层分工定稿与"严禁点线转多边形"禁令，全部沿用。

### 治理原则（V2 新增；开源/商业化预期下）

1. **许可是发布门槛不是脚注**：GPL-3.0 数据经浏览器分发即构成
   再分发；LICENSE/NOTICE 与上游署名（江山时序 +
   aourednik/historical-basemaps + CartoDB Positron）随数据目录保留；
   CHGIS 层做**缺失性断言**（导入后校验 prefecture 零命中）；
   Phase 5 按最终部署形态做一次合规复查。
2. **诚实呈现**：近似边界永远带"示意"声明；年份与快照解耦显示
   （"公元 220 年 · 地图参考：某阶段概略复原"）；数据集没覆盖 ≠
   没人居住；1949+ 不显示历史疆域（上游不导出，不自行补）。
3. **审定优先于自动**：故事↔地图、故事↔大事、君主↔政权，一切
   跨数据集连接走人工审定表；自动规则只生成建议，不落库。

### 适配器工程原则（2026-11-09 用户评审补充，与社区同步演进）

1. **薄适配器，零数据分叉**：只做"读取→变换→输出"，绝不 fork
   上游数据文件。输入 = 上游 `scripts/export_geojson.js` 的标准
   导出物（GPL-3.0，稳定契约）；上游演进（边界手工校订）=
   `git pull` 后重跑两条脚本即可吸收，无合并冲突面。
2. **确定性输出**：同上游 commit 必产同 bytes（transform 内禁随机），
   产线 manifest 记录 `{ 上游 commit hash, 导出日期, 文件清单 + md5 }`，
   数据更新 = 一个 diff-able 的 PR。
3. **底色板板不可侵犯**（用户原则 2）：本站水彩底座
   （海洋 #A2C9E6 / 陆地 #F6F3EB / 马卡龙 8 大区，历经
   R1-R4 四轮迭代）是视觉基准。上游 `tint` 为高对比学术风
   （实测 魏 #4a6fa5 / 蜀 #c98a2b / 吴 #3f8f6a），**导入时确定性
   粉彩化**（HSL 提亮去饱和至马卡龙域），变换发生在管线而非
   运行时，站点运行时代码零样式分支。
4. **图层取舍已定**（用户原则）：**取** polity 疆域 + corridors
   关河丝路（10KB，带 from/to 区间）+ milestones 大事（496 条）；
   **弃** 山川水系（Positron 底图 waterway/water 层已覆盖现代
   水系；黄河改道 appear/vanish 留作可选增强）；region 政区层、
   settlements 城池层、prefecture（CHGIS 红线）均不入本轮。

### 落地路线（V2：Phase 0~5，取代旧"落地四步"与 PLAN-1/2 分期）

| 阶段 | 交付物 | 验收测试 |
|------|--------|----------|
| **0 地基** | story_id/milestone_id 稳定身份；199 撞车修复；narration_status 导出；attribution 修复 | 199 CE 三故事独立打开互不串线；曹植显示"讲述待录制"而非伪已讲；地图角落署名可见 |
| **1 适配器** | `import-jiangshan.mjs`：全量几何（不裁剪）、显示模型转换（title/tint/anchor→本站字段）、确定性 manifest、CHGIS 缺失断言、corridors/milestones/monarchs 提取、河流来源查证 | 同上游 commit 重跑输出 byte-identical；索引内所有文件可解析；prefecture 零命中；多边形/洞/缺 tint 缺 anchor 均不崩 |
| **2 故事集成** | 地图计划 md 新增「地图参考」审定字段（snapshot_id + rationale），年份查找仅默认建议；组件按审定加载 | 项羽显示**审定的楚汉局势快照**（`s_qin_chuhan`）+ 选择理由，而非自动 `s_xihan_a`；管宁等纯底座故事不受影响 |
| **3 时空漫游** | 独立年份选择（≠快照）、前后 phase 按钮 + 滑块、审定桥接表、模式往返状态保持、相位硬切换 | BCE/CE 无 0 年边界正确；快速拖动不显示过期年份（stale 请求取消）；漫游往返后故事现场还原 |
| **4 地理层** | 关河丝路按 from/to 过滤 + 分组开关；河流/湖泊数据就绪但 UI 默认关 | 同屏无重复冲突水系；走廊年份过滤正确（明长城不出现在唐代） |
| **5 教育与发布** | 四类知识标签、家长说明联动、可达性/键盘、iPad Safari 指定设备实测、许可发布复查 | 孩子能区分 故事/参考地图/不确定；部署形态过权利复查 |

性能目标 = **指定设备实测**（拒绝"零内存增长"式空话）；测试覆盖
缺数据/离线/1948↔1949/多边形含洞/stale 请求/键盘导航。

### 可选增强（不阻塞主线）

- **录入期史料校勘**：jiangshan 自带 stdio MCP
  （`node scripts/mcp_server.js`，`inspect_place{year,place}`），
  wiki 录入故事包时可用它核对地名归属/在位君主/州郡政区，
  与我们的 data contract 互补；
- 黄河改道/云梦泽消长（modern/ 层 appear/vanish 字段）：
  山川水系本轮弃用后，此为该家族里唯一值得回流的增强，
  待漫游模式验证后再议；
- settlements/milestones 可反哺 236 集骨架的 `region_id` 种子表
  与坐标校准（372KB/183KB，成本极低）；
- ~~"疆域连续演变模式"作为独立实验分支~~ → 已收编为 V2 路线
  **Phase 3（时空漫游）**，见下节。

---

## V2 · Phase 3 · 自由时空漫游模式（Time-Travel Mode）· 2026-11-09 规划（未实施）

> 状态：V2 规划稿，并入 Phase 0~5 路线（依赖 Phase 1 适配器 +
> Phase 0 稳定 ID）。原"PLAN-2"标题保留于此，内容已按评审重写。
> 动机：现行"按学习进度点亮"使未学朝代的地图完全熄灭——通关锁死
> 会杀死地理与历史最迷人的空间连续性；历史是长河不是断代跳跃。

### 提议的批判性评估（结论：方向正确，四处修正）

1. **教学洞察成立**：8 大区常驻已提供"不变的舞台"，但"剧目随时间
   流动"缺失。双模共存（故事剧场 + 自由漫游）架构干净，非侵入。
2. **修正一：无引擎可剥**——上游是 vanilla JS 自绘渲染（10450 行
   `app.js`，非 MapLibre），不存在 `src/data/timeline.json`。
   可嫁接的只有数据与交互设计；数据管线已由 Phase 1 覆盖，
   漫游**复用同一份导入产物**，零新管线。
3. **修正二：视觉皮肤是无操作**——海洋 #A2C9E6 / 陆地 #F6F3EB
   即本站现行 Positron 调色（2026-10-07 第四轮），我们从未采用
   上游视觉。漫游仅需 polity 层配色（tint 导入时确定性粉彩化），
   底图零改动。
4. **修正三（最关键）："套娃"教训**——2026-10-07 我们亲手删除过
   "时间轴驱动疆域"层（三层色块叠加根因）。漫游 ≠ 恢复旧
   dynasties 层，三条强护栏：
   a. **模式级隔离**：漫游是全屏独立状态，绝不作为故事模式内的
      图层开关；
   b. **替代而非叠加**：漫游模式下 jiangshan polity 层**顶替** 8 大区
      层（regions 隐藏或压至极低），任何时刻不出现双层色块；
   c. **相位硬切换**（V2 修订，替代原 crossfade 方案）：切换 =
      硬切 + 300ms 内瞬时 opacity 过渡；不做 900ms 交叉淡入——
      慢过渡会被误读为"领土渐变的证据"（发明史料，评审#7）；
      若未来提供动画，标注"仅为视觉过渡非历史复原"并 respect
      prefers-reduced-motion。
5. **修正四：性能现实**——196 张快照中位 128KB 不能全载。索引
   （3.6KB）常驻内存，滑块值 = **年份（连续）**，渲染 = **快照
   （离散相位）**，两者解耦显示（"公元 220 年 · 地图参考：某阶段
   概略复原"）；phase 变化才 fetch，预取相邻 phase，LRU 上限 3~5 张；
   快速拖动时取消/忽略 stale 请求（评审补充），绝不显示过期年份。

### 双模定义

- **故事剧场模式（现有，Phase 0 修复身份后基本零改动）**：学习主线
  + 点亮机制是特性不是缺陷，锁与引导服务于 6-7 岁节奏。
  故事按钮："在这个年代探索地图"（进入漫游并定位故事年份）。
- **自由时空漫游模式（Phase 3 新增）**：
  - 时间范围 **前 403 ~ 1948**（上游导出截止；1949+ 不显示历史疆域，
    不自行补；前 403 之前显示"这个时期还没有可用的历史地图，
    但仍可以阅读故事"——不静默吸附、不暗示更早历史不存在）；
  - 底部大热区时间轴（iPad 触控 ≥44pt）：朝代段主刻度 +
    里程碑锚点（按地理聚类分组，防 496 个小点糊屏）+
    前后 phase 按钮（`‹ ›`）+ 年份滑块三合一；
  - **审定桥接表**（`wiki/wiki/synthesis/milestone-bridge.md` 或
    同级数据文件）：jiangshan milestone ID → 0..n 个本站 story_id，
    人工审定；命中的打金色"已点亮"标记 + "去讲这个故事"跳回故事
    模式（**双模桥梁：点亮机制反向露出**）；未匹配的 milestone
    保持中性可用，不硬造关联；
  - 漫游数据面 = 纯静态 jiangshan 导入物 + 审定桥接表，
    不直接消费 wiki 故事正文（两模式数据面经审定表单向连接）。

### 实施清单（= Phase 3 交付物，Phase 1 验收后启动）

1. `site/components/time-travel-scrubber.jsx`：朝代刻度 + 年份滑块 +
   phase 按钮 + milestone 锚点（金点 = 审定桥接命中已录故事）；
2. 漫游舞台（`time-travel-stage.jsx` 或 history-map-stage 派生）：
   隐藏 regions 层、polity 相位硬切换管理、预取队列（LRU 3~5 张）、
   stale 请求取消、图层开关（关河丝路分组，默认关）；
3. `history-atlas-app.jsx` 增加模式切换状态（顶部轻量按钮）+
   往返状态保持（漫游回来还原故事现场：story_id + 视角）；
4. 数据：monarchs.json/milestones.geojson 随 Phase 1 产出；
   桥接表在 wiki 侧审定维护；
5. 验证：BCE/CE 无 0 年边界（-1→1）、快速拖拽 50 phase 不显示
   过期快照、无套娃叠加、金点跳转往返状态保持、iPad Safari
   指定设备实测（拒空话，出实测记录）。

### 教学护栏（设计共识）

- 漫游入口不向 6-7 岁主动推送（未学先晕风险）；可先以"朝代翻页"
  粗粒度呈现，自由滑块留给大孩子与家长；
- "回到小星星的进度"常驻按钮，一键回故事模式当前集；
- 单一君主年表不在首版 UI 出现（多政权并立会被误读为天下一统，
  评审#6）；数据已就绪，待绑定具体政权的分区年表方案再上。

---

## V3 · 社区适配器与时空探索设计（2026-11-09，待实施）

> 本节取代上文 V2 中与之冲突的实现决定，保留 V2 作为历史记录。
> 用户已确认：保留本站水彩视觉、社区可持续同步、任意年份与前后切换、
> 底部朝代时间轴、左下阶段卡、右侧双标签，默认显示当前朝代的本站故事。
> 以下为设计，不表示代码、数据导入、历史核验或发布合规已经完成。

### 1. 目标与范围

- 为儿童和家长提供「探索时代 → 观察空间变化 → 进入故事」的连续体验；
  既不把故事是否可打开等同于学习进度，也不把示意地图当作精确历史事实。
- 本轮复用上游标准导出中的 **polity、corridors、milestones**：政权、
  长城/道路/运河/海路和重大事件；河流与湖泊历史数据留待后续专项，
  `region`、`settlements`、`prefecture` 不进入本轮数据包。
- 不接入上游完整应用：保留 Next.js、React、MapLibre、本站故事和样式。
  时间轴参考上游交互；是否复用具体源代码须先评估耦合和许可，不预设复制。
- 默认导出覆盖 **前403—公元1948年**，以导出 index 为实际依据；1949 年后
  不假装有历史政权数据。早于前403年的故事仍可阅读，显示地图暂无数据。
  日期、事件数量和朝代分段以版本化数据清单为准，不将数量写死在运行逻辑。

### 2. 用户界面：一个地图舞台，两种状态

**探索状态**：地图是主画面。底部时间轴借鉴江山时序的朝代分段；左下
阶段卡展示所选年份、地图参考阶段及图例；右侧抽屉默认收起，入口清晰可见。
抽屉展开后有两个标签，默认「我们的故事」，另一个为「重大事件」。

- 「我们的故事」**仅列当前导航朝代**的本站可打开故事，按年份及稳定 ID
  排序；同年多个故事独立显示。空列表显示「这个朝代的故事还在准备中」。
- 「重大事件」仅列当前导航朝代的社区事件，突出所选年份；点击一条选择
  对应年份，有可信坐标时可聚焦，有审定关联时才提供「查看相关故事」。
  没有坐标或关联时仍显示事件文字，不捏造地点或关系。
- 右侧标签不等于学习状态：有故事内容称「可打开」；真实口述是否记录由
  内容状态明确标示；个人是否完成学习不在首版自动推断或持久化。
- 本轮按上游 index 中的导航朝代区间确定**所选年份的当前朝代**；这是 UI
  分类而不是排他性的历史主权判断。本站故事通过事件年份按同一规则归类；
  如日期不确定、跨越边界或不在覆盖范围，使用 wiki 经审定的朝代映射，
  没有可靠映射时不猜测，并在可访问的内容目录保留入口。遇到边界年与
  上游规则不符的教学叙事，可以在 wiki 显式审定覆盖并解释原因。
- 左下阶段卡仅说明当前地图参考和图例，不强制修改选中年份；可含简短
  经审定或注明来源的阶段介绍。底图是现代地理参考，河道等可能与古代不同。

**故事学习状态**：点击故事后打开既有学习体验，显示故事路线、标记和
经过审定的历史地图参考。故事年份、所选参考快照、选择理由分别显示；
「返回地图探索」恢复进入前的探索年份、地图视角、右侧标签与开合状态。
从故事选择「在这个年代探索地图」则进入其故事年份；超出地图覆盖时，
清楚显示暂无地图，不静默跳到其他年份。探索与故事可共用地图容器，也可
受控地重建；无论实现如何都必须保留状态、取消未完成请求并释放 WebGL。
同一会话恢复为首版要求；刷新后的持久化不作承诺。

### 3. 时间轴与历史语义

- 底部朝代段用于定位与显示，时间选择为**任意有效整数年份**，不是只能
  吸附阶段边界。提供「上一年 / 下一年」和「上一阶段 / 下一阶段」；
  触屏、键盘和可输入年份的替代操作均可使用。前1年之后是公元1年，无0年。
- 时间轴采用按真实年数比例的连续刻度；公元前后转换使用无零年的连续
  序号，标签仍展示历史年份。短朝代可聚合标签或通过列表选择，不通过
  人为扩宽而暗示真实时长；不强迫把所有事件挤进轴上。
- `selectedYear` 与 `resolvedPhaseId` 独立：同一阶段内换年只更新年份和
  事件/走廊过滤，不重新获取快照；跨阶段才请求快照。展示「选择年份」及
  「参考阶段的起止年份」，不暗示地图在阶段内每天均完全相同。
- 使用上游导出的 phase 区间，边界年归属依上游 index 规则；先按上游契约
  解析，再在本系统统一规范年份。走廊 `from/to` 两端包含；未来水系的
  `appear` 包含、`vanish` 排除，不能套用同一比较规则。覆盖外不静默截断。
- 故事年份不保证能唯一确定事件时序。前202项羽故事的通用年份解析会落
  入上游西汉快照；故事应使用经审核的楚汉局势参考快照，并说明这是近似的
  较早阶段。验证通用解析与故事地图覆盖是两项独立测试。
- 历史边界、路线、地点与时间都可能有不确定性；明确显示「示意／近似」、
  「史料记载」「传说／后世故事」或「尚不确定」，并可展开来源和家长说明。
  数据空白代表未表示，不代表无人居住。首版不展示暗示全地图统一的单一
  年度君主；未来要基于政权和来源分别审定。

### 4. 适配器与上游同步契约

```text
固定上游版本 / 输入哈希
  → 上游 GeoJSON 导出（独立暂存，不修改上游）
  → 校验与确定性转换 → 版本化数据包 + manifest + 差异报告
  → 历史/教育及许可审核 → 人工批准 → 部署已验证版本，可回退
                                  ↑
                  wiki 审定的故事地图参考与事件关联
```

- 适配器只读取上游标准导出，输出本站约定的数据包；不手改上游数据，不把
  本站教学覆盖写回上游。标准导出是优先依赖的接口，但不假定它永远稳定：
  升级须校验 schema、范围、字段、几何、许可证与来源。若复用上游代码，
  需单独核查 GPL 及其与目标发布方式的适用条件。
- 上游 checkout 若有 Git，固定 commit；当前本地解压目录无 Git 元数据时，
  记录实际输入与导出脚本的 SHA-256、工具版本和适配器版本。导出器读取
  预构建 JS bundle，而非直接读取 atlas 源：须检查同版本 bundle 与源的
  一致性，且不声称仅 `git pull` 就一定完成安全同步。
  （2026-11-09 复核注记：以上三项均已实测确认——本地目录无 `.git`；
  `export_geojson.js` 经 `vm.runInContext` 载入 `js/*.js` bundle，
  `data/atlas/` 为经 `build_atlas.js` 编译的 editable source。
  同步策略（用户 2026-11-09 决定）：**暂不做 git clone，锚定当前
  版本**——manifest 记录输入文件 SHA-256 即为版本身份；后续人工
  关注上游 release tag，有新版本时手动重跑管线并走差异报告 +
  人工批准，不自动追新。）
- 固定输入、工具、配置和规则时输出可逐字节复现：规范排序、序列化、配色
  转换，manifest 记录 schema、来源版本、配置、文件清单及 SHA-256；导出
  日期放入独立同步报告，不影响确定性输出。导出到暂存目录，验证后原子
  替换已审核数据包；失败不覆盖当前可用版本，保留回退能力。
- 输出包含 index、polity snapshots、corridors、milestones 和 manifest；
  不因上文 V2 提议而隐式导出 monarchs。保留全量源几何，先测量性能再
  考虑优化；bbox 筛选不是裁剪，任何未来裁剪须保留原始依据并明确标注。
- 每个更新生成按文件、阶段、事件、走廊和字段的变化报告；自动检查后由
  人工确认，不自动上线。任何已审定快照/事件失效或含义发生变化时，标为
  待复核，不静默映射或自动改写；保留原版本或显示参考不可用。
- 故事、本站 milestone 用独立稳定 ID；上游事件当前导出没有 ID，适配器
  应建立可追溯的版本内来源键，并维护经审核的跨版本映射；不可仅用年份、
  数组位置或标题猜测身份。缺失、冲突、拆分、合并需进入人工复核。桥接表
  在 wiki 维护，记录来源版本、上游事件引用、0..n 个 story_id、审定状态
  与依据；无法匹配的社区事件正常显示但不显示相关故事链接。
  （2026-11-09 复核注记：milestone 导出 properties 实测仅含
  `dynasty/year/headline/headline_en/site/site_en`，确认无任何 ID 字段。）
- 保留海洋 `#A2C9E6`、陆地 `#F6F3EB` 和本站水彩视觉。政权展示色可在
  导入时确定性粉彩化，保留上游原始 tint；对缺色有安全回退，验证邻区辨识、
  文字对比与色觉差异，不能仅靠颜色。漫游时淡化或隐藏八大区色块，故事
  路线和标记置于历史填色之上；使用明确图层顺序而非依赖异步完成顺序。

### 5. 许可、可靠性与验收门槛

- 上游将代码及项目创建的数据声明为 GPL-3.0；政权源自 historical-basemaps；
  `prefecture` 的 CHGIS/Hartwell 权利独立且受限，本轮不得导入。默认导出
  缺少 `prefecture` 标签不是完整来源审计，须对拟发布数据及来源单独核查。
  保留适用的许可证、版权、修改和上游署名；核对数据、前端代码与具体
  发布/分发组合的义务，不能以「私用」或「JSON 有署名」直接判定合规。
  公开或商业发布前完成相应权利评估；Carto 底图署名和使用条款单独核对。
- 导入验收：固定输入重复生成哈希一致；清单文件全部可读取；几何有效、
  多边形含洞和 MultiPolygon 可处理；禁用图层未出现；无有效许可依据的
  图层不发布；缺失数据包或索引失败时报告明确原因。
- 时间与内容验收：逐年选择和阶段切换均正确；-1↔1 不出现0；-203/-202、
  219/220、1948/1949 及所有阶段边界按 index 验证；项羽参考图单独审核；
  199 年三个故事分别可点击、键盘选择并往返；重复课程条目需人工清理或
  赋予真实独立身份，不能直接按相同年份合并。
  （2026-11-09 复核注记：时间线实测存在两个 (year,label) 重复条目
  ——(150, 江南可采莲)、(220, 三国鼎立)——地基阶段清理时以此为
  具体目标；另 199 CE 三故事撞车已实测确认。）
- 地图与状态验收：所选年份/阶段/图例一致，加载失败不展示过期地图；
  快速切换的旧请求不覆盖新选择；同阶段不重复加载；缺 tint/anchor、离线、
  未匹配关联和超出范围有明确退化；往返恢复视角和面板；重复切换后缓存、
  图层、标记及 WebGL 资源保持有界。
- 交互与教育验收：当前朝代双标签过滤正确、默认故事标签、空态明确；
  使用真实设备检查触屏、键盘、屏幕阅读器和窄屏，重要触控目标硬性
  ≥ 44×44 CSS px（项目自定目标，对应 WCAG 2.5.5 AAA 增强标准；
  WCAG 2.5.8 AA 最低为 24×24 CSS px，另有例外）；阶段切换默认不模拟历史连续
  变化，遵循减少动态效果。
  在指定 iPad/Safari、网络和样本上记录加载/交互性能及内存趋势；实际
  用户与家长测试地图解释是否清楚，不假定现有设计已经通过。

### 6. 落地顺序

1. **地基**：修复 story/milestone 身份、时间线重复与同年选择；明确内容
   可用与真实讲述状态，核对底图署名。
2. **社区适配器**：固定版本、导出、生成可复现数据包和差异报告；先完成
   政权与 index，再纳入 corridors、milestones 并各自通过来源与许可检查。
3. **故事地图参考**：在 wiki 增加审定快照、理由与版本检查；保留当前手绘
   回退并验证项羽案例。
4. **时空探索**：朝代轴、任意年份、阶段卡、当前朝代双标签、审核桥接与
   状态往返；相关资产以适配器契约读取。图层控制可与此分阶段交付。
5. **教学及发布**：来源与不确定性、儿童/家长体验、可访问性、设备性能、
   完整许可证和发布形态审核。历史水系及君主数据作为后续独立需求。

### 7. 多 Agent 验证协议（2026-11-09 定稿：coding → test → deploy → product verify → 人工确认）

> 目标：用有限轮次的 agent 协作证明"落地符合 V3 设计"，同时以硬预算
> 防止无限循环。锚点 = §5 验收门槛，逐条可追溯。

#### 循环模型（每 Phase 执行一次，RED → GREEN → VERIFY → GATE）

```text
取 §5 中首条未 PASS 验收项（RED）
  → 实现者：最小修复 + commit + 自测
  → 独立验证者（全新上下文子代理）：全量重跑验收清单，逐项 PASS/FAIL + 证据
  → 全 FAIL 清空？
      是 → browser-use 产品验证（UI 级，localhost）
      否 → 次轮（见预算）
  → 人工关卡：许可/审定/实机项确认 → git tag phase-N-verified → 下一 Phase
```

#### 角色矩阵

| 角色 | 执行者 | 硬约束 |
|------|--------|--------|
| 实现者 | 主 agent / generalPurpose | 写码+自测；**不得自行宣布验收通过** |
| 独立验证者 | 全新上下文 generalPurpose 子代理 | 只读 PLAN §5 + 代码 + 测试产物；输出逐项 PASS/FAIL 附证据（命令输出/文件哈希/截图引用）；**不得顺手修码**；与实现者上下文隔离 |
| 产品验证者 | browser-use 子代理 | localhost UI 验收 + 截图归档；**每轮换新标签页**（WebGL 上下文耗尽教训，见上文"验证注意"）；连续 4 次交互失败即停止上报 |
| 代码评审（可选） | bugbot | Phase 全绿后对 diff 审一轮；用户显式要求时启用 |
| 人工关卡 | 用户 | 见"人工专属项" |

#### 防无限循环硬预算（缺一即停）

1. 单条验收项修复 **≤3 轮**；同一 FAIL 连续 2 轮无新诊断 → 强制停止，
   输出失败报告（已试路径/剩余假设/决策点）升级人工；
2. **空 diff 禁止入轮**：每轮必须含 ≥1 个红→绿翻转或新诊断证据；
3. **角色不互换**：验证者不修码，实现者不自证；
4. **Phase 不叠加**：上一 Phase 未打 tag 不得实现下一 Phase；
5. 全局预算：每 Phase ≤2 次完整循环；单会话默认 ≤15 agent 轮次
   （触发即总结现状收尾，不硬撑）。

#### 验收分工

- **Agent 可验**（独立验证者执行）：确定性重建哈希一致；prefecture
  零命中断言；阶段边界年（-203/-202、219/220、1948/1949、-1↔1 无 0 年）
  按 index 全量核对；199 三故事独立点击/键盘选择/往返；stale 请求
  取消；时间线重复条目检测（150 江南可采莲、220 三国鼎立）；
  narration_status 导出与 UI 呈现；同 phase 换年不重新 fetch；漫游
  往返状态还原；`next build` 成功 + bundle 审计（无 china-base 回流、
  新旧数据路径共存）。
- **人工专属**（不委托 agent）：许可与发布形态评估；项羽参考快照的
  审定理由与桥接表内容审定；重复条目清理的教学裁决；iPad Safari
  实机性能记录；儿童可理解性观察。

#### 部署阶梯（T0 → T2，逐级人工解锁）

- **T0 本地**：`next build` + 本地 serve；agent 全量验收在此层完成；
- **T1 家庭 LAN**：iPad 实机（Phase 5 性能记录在此层）；agent 仅做
  curl 冒烟（首页 200、数据文件可取）；
- **T2 公开**：Phase 5 许可关卡通过 + 人工明示批准后才进入；agent
  无权触发公开部署。

#### 触发方式（给主 agent 的操作指令模板）

每个 Phase 开始时，用户对主 agent 下达：
「执行 Phase N 验证协议：先以独立验证者视角列出 §5 相关验收项当前
状态，再按 RED→GREEN→VERIFY 循环推进，遵守硬预算，结束时给
PASS/FAIL 总表与 tag 建议。」——主 agent 据此调度子代理并汇报，
不得跳过独立验证者环节。

#### 夜间无人值守变体（2026-11-09 定稿，同日修订为全量模式）

适用于隔夜自主运行，特点是自包含（新会话无历史上下文也可执行）。
在标准触发语之上追加约束：
- 范围 = **全部 Phase 0~5**（用户 2026-11-09 决定全量开搞）：
  - Phase 0/1/4：验收项全为确定性项，正常 RED→GREEN→VERIFY；
  - Phase 2/3：**实现 + 待批标记**——审定内容（map_ref 理由、桥接
    条目）以 proposed 状态写入并照常实现渲染逻辑，但在 §8 决策清单
    列出待批项；桥接表未批准前按空表运行（无金点，功能完整且诚实），
    批准后无需改码即激活；
  - Phase 5：标签/可达性/键盘等 Agent 可验项正常做；许可复查、
    iPad 实机、儿童体验、T1/T2 部署 = 硬停点，只出准备清单；
- 分支 `overnight/phase-0-5` 工作，禁动 main，每轮独立 commit；
- **跨会话续跑**：若会话中断（上下文/超时），新会话读 §8 执行记录
  从断点续跑，预算按会话独立计（每会话 ≤15 轮不变，全局以执行
  记录累计审计）；
- 除 PLAN.md 外禁新建 markdown：执行记录、PASS/FAIL 总表、
  决策清单全部追加至 PLAN.md「执行记录」章节（在下方 §8 维护）；
- 结束条件 = 全部 Phase 达到"可达成状态"（全绿或待批就绪）或触发
  硬预算停止，两者都必须留下 morning report（含 PASS/FAIL 总表、
  commit/tag 清单、给人类的决策包、晨间 10 分钟审批操作指引）。

### 7A. 统一地图舞台：产品与实施计划（2026-11-12，待实施）

> **状态**：设计与实施计划，非实施或验收记录。2026-11-12 用户确认的
> 产品交互优先于 V3 中冲突的交互描述；地图来源、审定与许可约束不变。
> **执行入口**：实施者须先读本节及 V3 §3–§7，执行时按本节逐项测试与复核。

**目标**：为儿童和家长提供一个连续的历史地图舞台：自由探索时代，
或在右侧阅读故事；故事的空间信息可查看，但不强迫孩子跟着地图阅读。

**架构**：以现有 `ExplorationMapStage` 为起点演进唯一长驻 MapLibre
实例；探索与故事是同一舞台的两种状态。数据加载、审定解析、地图图层
生命周期和侧栏分别负责单一职责；切换故事只替换数据与图层，不因切换
故事而卸载地图。使用 Next.js、React、MapLibre 和既有 wiki 导出链。

#### 产品契约（已确认）

1. 探索：地图为主，底部可拖动时间轴；右侧「故事与事件」默认收起，
   展开为「历史故事 / 历史事件」，默认故事标签，按当前导航朝代列出。
   朝代无内容时提供明确空态；年份不确定或范围外的故事保留目录入口。
2. 阶段信息默认一行，如「东汉 · 公元108年 ⓘ」。点击 ⓘ 展示参考阶段
   起止、近似说明与来源；不向孩子展示 `s_donghan` 等内部 key，也不让
   长期不变的括号说明占主界面。地图范围外显示「这个年代暂无参考地图」。
3. 时间轴保留江山时序色带与无零年、任意整数年、上一/下一年、上一/下一
   阶段和输入年份；以 OldMapsOnline 红色白心圆点为手柄参考，不复制其
   品牌。圆点可拖动，触控命中区至少 44×44 CSS px；同步保留键盘等价操作。
4. 打开故事：右侧由列表切换为正文；故事年份显示在时间轴，时间轴及所有
   改年入口锁定并说明「故事发生的时间」。一次性显示已有可信地点和路线，
   不随正文自动切换或移动地图；**进入故事时不改变视角、中心、缩放**，
   用户仍可自由拖动和缩放。无路线不虚构；无可靠地点不生成标记。
5. 侧栏仅在有可信且有效的地点时提供「📍 在地图上看故事地点」。点击后
   才调整视角：单点定位、多个地点以适当留白一起显示；不得在打开故事时
   隐式定位。孩子可再次自由拖动地图，正文始终不自动驱动视角。
6. 退出故事：移除该故事独有地点、路线和提示，恢复进入前的探索年份、
   地图中心/缩放/朝向/俯仰、右侧标签/开合、列表滚动位置和走廊开关；
   返回按钮文字「退出故事，继续探索」。只保证当前会话，不承诺刷新持久化。
7. 事件：点击条目选择事件年份、显示简短说明，但**不自动移动视角**；
   仅有可信坐标时显示独立的「在地图上看地点」按钮。仅有人工审定关联时
   显示「查看故事」；无坐标、无关联仍可读，不猜测地点或关联。
8. 地图参考优先级：有效 `approved` 故事参考 → 经版本与字节校验后使用；
   **无故事参考** → 默认按故事年份解析；有参考但 proposed、理由/版本
   无效、快照缺失或请求失败 → 明示待审/不可用并保留既有手绘回退，不
   静默按年份替换审定参考。项羽前202年继续使用已审定 `s_qin_chuhan`，
   ⓘ 中说明早于故事年份的近似参考；通用前202仍解析 `s_xihan_a`。
   超覆盖、未知或不确定年份不钳制、不猜测，故事仍可读并明确提示。
9. 保留 `recorded`/`placeholder`/`unknown` 真实讲述状态、同年故事稳定 ID、
   亲子提问、经典语句、原始故事正文、署名/来源/不确定性；不把「可打开」
   当作孩子已学完。历史水系和新的桥接审定不在此计划中。

#### 依赖与全局约束

- **Phase 4 前置关卡**：当前 `14072da` 后尚有未提交的走廊命中层和失败
  提示修复；独立测试 251/251，但产品浏览器验证仍未完成，尚无
  `phase-4-verified`。先保全并独立验收这些工作，再依据 §7 人工关卡处理
  标签；不得因本计划而覆盖其未提交改动或提前宣称通过。
- 未经明确授权不修改 `main`、不推送、不公开部署、不自行打标签；不停止
  已运行的 3457 服务或覆盖其 `.next`、生成数据。除 `PLAN.md` 外禁新建
  Markdown。历史说明与桥接审定为人工专属，不由实现者代写。
- 测试入口固定为 `cd site && node --import tsx --test test/*.test.mjs`。
  每个行为先写测试并观察预期 RED，再最小实现、GREEN；独立验证者不修码，
  实现者不宣布验收通过；遵守 §7 的轮数、空 diff 与停止条件。
- 用真实组件 + jsdom/fake MapLibre 验证逻辑和资源生命周期；产品关卡另用
  隔离构建的真实浏览器确认地图与交互，不能把 fake map 当 WebGL 验收。

#### 文件责任与接口约定

- `site/components/history-atlas-app.jsx`：保持舞台常驻，持有当前故事 ID、
  进入前探索快照与退出动作；不再以互斥分支重建两套地图。
- `site/components/exploration-stage.jsx`：管理数据、展示年份与右侧内容；
  接收 `activeStory`、`onExitStory`，保持选年、快照解析和版本护栏独立。
- `site/components/exploration-map-stage.jsx`：唯一地图生命周期；接收故事
  图层和显式定位命令，复用 Phase 4 走廊渲染/筛选/交互与错误提示。
- `site/components/exploration-drawer.jsx`：收起入口、故事/事件标签、事件
  选择与可选定位；故事阅读复用现有正文与亲子内容，避免丢字段。
- `site/components/dynasty-timeline.jsx`：增加 `locked` 与真实故事年份展示；
  锁定时所有拖动、点击、键盘、年份输入和阶段切换均不能提交年份。
- `site/components/history-map-stage.jsx`：作为迁移来源；保留审定校验、
  既有手绘回退、故事点线、标记及清理语义，完成并验证后再移除重复入口。
- `site/lib/jiangshan-data.js`：复用 `resolveDynasty(index, year)`、
  `resolvePhase(dynasty, year)`、`resolveStorySnapshotRef(index, manifest, story)`、
  `verifyBytesAgainstManifest` 与 `verifySnapshotBytes`；禁止绕过哈希校验。
- `site/lib/exploration-map-layers.js`：复用 polity 与走廊层；新增故事图层
  的添加/移除 helper 或独立 JS 模块，统一销毁 markers、图层与监听。
- 测试落在现有 `site/test/*.test.mjs` 或新建同目录 `.test.mjs`；无需新增
  Markdown。样例用现有项羽与同年三故事；人工批准理由只读取现有内容。

#### 实施任务与验收（每项独立 RED → GREEN，结束后独立验证）

**任务 0｜冻结基线和数据契约**
- [ ] 查看 `git status --short --branch`、`git log -5 --oneline`、Phase 4
  标签及 §8；列出并保护所有未提交文件。遇并行写入即暂停，不重置或覆盖。
- [ ] 完成 Phase 4 剩余隔离浏览器/人工关卡，再确定本计划实现基线；若
  用户未批准或 Phase 4 未达成，停止执行，不以规划授权代替发布授权。
- [ ] 使用现有 `story-map-ref.test.mjs`、`story-selection.test.mjs`、
  `exploration-map-layers.test.mjs` 做基线；独立执行完整指定测试并记录
  测试数、失败和 HEAD。不得以旧运行的 251/251 推断当前工作树全绿。

**任务 1｜单地图常驻与状态往返**
- [ ] 在 `history-atlas-app.jsx` 和 `exploration-stage.jsx` 先写真实 React
  行为测试：探索→故事→探索，地图构造次数为 1；保存并恢复年份、center、
  zoom、bearing、pitch、抽屉 open/tab、列表滚动、走廊 enabledKinds；验证
  故事中拖地图不污染保存的探索现场，同年三故事按 `story_id` 分开。
- [ ] 运行新增测试确认当前双分支在地图构造次数或状态恢复上 RED；将
  地图容器提升为常驻，使用显式 `{mode, storyId, savedExploreState}` 状态，
  返回时调用同一地图的相机恢复 API；不要将 `initialCamera` 当作运行时
  恢复 API。再运行同一测试 GREEN。
- [ ] 连续进入、退出、切故事 10 次，验证构造一次、退出故事不 `remove()`、
  应用卸载恰好释放一次 WebGL；无重复 listeners、markers、popup 或层。

**任务 2｜故事快照与图层安全迁移**
- [ ] 为 `history-map-stage.test.mjs` / `story-map-ref.test.mjs` 写真实行为
  测试：-202 的通用解析为 `s_xihan_a`，项羽 approved 参考为
  `s_qin_chuhan`；无 `map_ref` 按故事年份，失效/未批准引用走手绘并明确
  提示，不静默采用通用快照；范围外和缺数据仍可阅读、不显示过期疆域。
- [ ] 提取复用 `history-map-stage.jsx` 的 manifest/index/快照字节验证、
  手绘 fallback、故事 GeoJSON/地点标记与销毁逻辑，接入单地图的 story
  effect；迁移只复用现有审定依据，禁止替人工改动 wiki、理由或桥接表。
- [ ] 用可控延迟分别暂停 index digest、快照 fetch、手绘 fetch，在期间
  切故事或退出；断言旧请求不写入地图/徽章、不覆盖新故事，Abort 与
  版本检查均生效。记录 RED→GREEN；检查图层顺序为底图→大区→政权→
  走廊→故事路线/地点，旧路线/marker/监听被清理。

**任务 3｜右侧故事、事件与显式定位**
- [ ] 在 `exploration-drawer.jsx` 的真实交互测试中断言默认入口为「故事与
  事件」，展开含「历史故事 / 历史事件」；选择故事显示完整可读正文、
  亲子问题、经典语句与讲述状态，关闭还原探索列表。无数据不出现空白页。
- [ ] 写相机行为测试：打开故事前后不调用 `fitBounds`/`flyTo`；点击「在
  地图上看故事地点」才移动，单点/多点均可用，缺失或无效坐标不显示按钮。
  实现仅显示已有可信 `story.places` 和已有路线；明确未知与近似地点。
- [ ] 写事件测试：点击事件只改年/显示说明，调用 `onFocusSite` 次数为 0；
  只有独立定位按钮被点击且坐标有效才调用；只有 approved 桥接提供查看
  故事，无关联/坐标仍可读。禁止旧实现的条目点击同时聚焦。

**任务 4｜紧凑阶段信息与可锁定时间轴**
- [ ] 在 `dynasty-timeline.jsx`/`exploration-ui.test.mjs` 先测：拖动手柄、
  点击色带、键盘箭头/Enter/Space、年份输入及阶段/年份按钮在故事态均不
  触发改年；锁定说明可被读屏；退出后原交互恢复。范围外故事年份直接
  显示真实年份与「暂无参考地图」，不能经 `clampYear` 伪装为边界年份。
- [ ] 实现 `locked`、圆形红色白心手柄与 ≥44×44px 命中区，保留键盘和
  无零年行为；`selectedYear`（探索）与 `story.timeline.year`（故事）分离。
- [ ] 将阶段卡折叠为一行与 ⓘ；断言画面不显示原始 snapshot key、不常驻
  长括号，展开后仍能看到阶段起止、近似与来源，关闭可键盘操作。

**任务 5｜产品与回归验收**
- [ ] 独立验证者重跑上述全部行为及指定全量测试，逐项 PASS/FAIL 附输出；
  验证 199 三故事、-1↔1、-203/-202、219/220、1948/1949、同 phase 换年
  不重复请求、过期请求不覆盖、手绘回退、来源署名及 Phase 4 线/标签/hit
  年份分组一致。实现者不自证、验证者不修码。
- [ ] 在不覆盖现有 `.next`、生成数据或 3457 服务的隔离构建中，真实浏览器
  新标签逐场景验收：进入故事视角不动、主动定位、锁定时间轴、退出恢复、
  事件不自动定位、项羽审定地图、失败退化、连续切换无错误；保存截图和
  控制台/网络证据。若无法安全构建，标记未验，不将 fake map 当浏览器。
- [ ] 记录屏幕宽度、键盘/屏幕阅读器检查；iPad Safari 性能、儿童/家长
  理解性、许可和发布方式由人工执行，不预称通过。更新 §8 PASS/FAIL、
  提交与待决项；只有用户决定才打验收 tag 或发布。

### 8. 执行记录（夜间运行与各 Phase 验证的报告沉淀区）

> 本节由验证协议产出物按时间倒序追加；每条记录含：日期、Phase、
> PASS/FAIL 总表、commit/tag 清单、给人类的决策清单。

#### 2026-11-13 · 时间轴拖拽疆域冻结修复（预取 + stale-while-revalidate）

用户实测报告：拖拽时间轴小红点时河流等走廊虚线实时更新，但疆域填充
不变化，直到释放鼠标（pointerup）才加载。诊断结论：**非地图引擎缺陷**，
是两条更新通道的时序差异——

1. **走廊线**：数据常驻，`map.setFilter` 同步表达式过滤，0 网络开销，
   拖拽即时生效。
2. **疆域**：按 phase 快照 fetch。主 effect 每次切 phase 调
   `cancelOthers` abort 所有其它在途请求；连续拖拽穿过多个 phase 时
   每个新 phase 都掐掉上一个未完成的 fetch，没有任何快照能落地 →
   冻结到 pointerup；且跨 phase 瞬间主动清空旧疆域（§5 旧转场语义），
   在途窗口整屏空白。

修复（两项，均在 §修正四「预取相邻 phase」原计划内或其直接延伸）：

- **相邻 phase 预取**（`neighborPhases` + 预取 effect）：把时间轴上/下一
  个 phase（同朝代相邻 + 跨朝代首尾）提前塞进 LRU 缓存。拖到时
  `cache.load` 命中缓存（不走网络、不可被 abort），一次 React 提交内
  `applyPolityToMap` 即时上屏。cache 新增 `peek` 只读方法。
- **stale-while-revalidate**（`exploreSnapshot`/`exploreSnapshotKey`
  同源配对）：跨 phase 在途时保留上一帧疆域（数据与其自身 key 成对
  下传，地图端按 key 幂等），新快照到达即替换；预取已命中则立即用
  缓存值。替代旧「跨 phase 立即清空」语义（旧语义测试锁定面仅覆盖
  故事态失败/无快照场景，探索在途行为未被锁定，语义变更安全）。

验证（真实 Chrome/CDP + SwiftShader + 生产构建 `127.0.0.1:3457`，
真实指针事件按住拖拽不释放，采样 `.polity-label__name` DOM Marker）：

| 场景 | 修复前 | 修复后 |
|---|---|---|
| 慢速拖跨朝代边界（五代→北宋） | 20/23 采样点空窗，释放前疆域为空 | **0 空窗**，释放前已切北宋（43→41→33→25 标签连续过渡） |
| 快速拖（100ms/步）跨边界 | 19/23 空窗 | **0 空窗**，释放前已切换 |
| 长距离穿越唐宋元明清 | 冻结，释放才加载 | 拖拽中连续切换（唐→北宋→南宋→明→清），在途段保留上一稳定帧，无整屏空白 |

测试：新增 4 项（`neighborPhases` 纯函数 2 项、预取集成 1 项、
stale-while-revalidate gate 回归 1 项），全量 **297/297** 通过、0 fail。
未提交；构建后已按环境备忘重启 launchd。

**剩余边界（已知，非缺陷）**：长距离大跳（拖拽跨越多个未缓存 phase，
如三国直接甩到唐）时在途段保留起点帧直到追上——符合「概略复原 +
绝不显示过期年份」的 PLAN 语义（年份气泡始终真实）；释放后收敛到
目标朝代。

#### 2026-11-13 · 统一地图舞台实施、两轮复验 + 独立复核浏览器实测（本机）

用户决定暂不排查既有 Phase 4 隔离构建与测试时序问题，继续 §7A。
基线 `e8e28cd`，实现者按 §7A 实施单地图常驻、两态切换、故事侧栏、
锁定时间轴、显式定位与退出恢复；独立验证者只读验收，第一轮指出
原故事地图说明与大区高亮信息缺失、审核退化测试不足，实现者补齐后
第二轮独立复验。两轮完整验证及一轮修复后，不再扩展本轮。
2026-11-13 主会话独立复核：代码 review + 全量复跑 + 真实浏览器实测。

| 项 | 状态 / 证据 |
|---|---|
| 单地图与现场恢复 | PASS（真实组件 + fake MapLibre）：十轮切换只构造一次，退出恢复年份、相机、侧栏与分组；应用卸载释放。浏览器实测：进/出故事 canvas 存活不重建 |
| 故事自由阅读 | PASS（组件测试）：打开不移动相机；故事地点主动定位；正文不驱动地图；事件点击只选年份。浏览器实测：进项羽故事相机不动、📍 按钮定位生效 |
| 审定参考、降级和竞态 | PASS（行为测试）：项羽使用 `s_qin_chuhan`；index/快照篡改、审核无效、404 等走提示与手绘回退。浏览器实测：显示「审定参考地图：秦（前206—前203）· 早于故事年份的近似参考」 |
| 旧故事内容 | PASS（组件测试）：地图说明、亲子内容与大区高亮恢复。浏览器实测：故事面板含脉络/经典语句/亲子提问/讲述状态/来源。旧手绘政权文字标签未迁移（剩余决策） |
| 时间轴 / 阶段信息 | PASS：故事锁年（浏览器实测：年份输入/按钮/滑杆全 disabled + 🔒 提示）；阶段信息一行「西汉 · 公元前202年 ⓘ」；退出恢复「西汉 · 前202」。红白手柄触控仍仅 CSS 断言 |
| 指定全量测试 | PASS：主会话独立复跑 `npm test`，**285/285**、0 fail（时序 flake 未复现，但按用户要求不表述为已解决） |
| 真实浏览器 / WebGL | **本机 PASS**（Chrome/CDP + 截图像素分析）：首次访问曾报 client-side exception，根因是 launchd 旧 `next start` 进程内存缓存返回旧 HTML（引用已被新构建替换的 chunk hash `page-bc0ba471` → 磁盘实际 `page-b19d0b9`，脚本 404/400）。重启 launchd 服务后加载新构建即恢复——**非本轮代码缺陷**，是「重构建后未重启 next start」的环境问题；此前记录的隔离构建 `id undefined` 失败在本机未复现（构建 ✓ 5.6s）。触屏 / 窄屏 / iPad 实机仍未验 |
| 发布 / tag | 复核后待用户决定：提交本轮工作树；旧 `HistoryMapStage` 保留为迁移参照，未确认前不删除 |

**剩余决策**：① 提交并打 tag（建议 `phase-5-unified-map` 之类，用户确认）；
② 是否补回旧手绘政权名称标签、旧大区文字标签；③ iPad / 触屏 / 读屏 /
许可仍为人工关卡。用户明确要求不排查现有 Phase 4 构建与测试时序问题，
不将其表述为已解决。

**环境备忘**：`npm run build` 后必须重启 launchd 服务（`launchctl bootout`
+ `bootstrap`），否则旧进程返回旧 HTML 导致 chunk hash 失配的白屏异常。

#### 2026-11-12 · Phase 4 追加独立核查（隔离浏览器验收受阻）

用户请求调用子代理继续 Phase 4；启动时并行会话提交 `e8e28cd`，并已将
`phase-4-verified` 指向该提交。本次未移动标签、未修改或覆盖其代码。
独立核查者起止均在 `e8e28cd`、工作树干净；不将下条其他会话的实测
直接算作本次实测。

| 项 | 本次结果 |
|---|---|
| 走廊分组、年份、线/标签/hit 联合过滤 | PASS：代码与真实 MapLibre style-spec 测试；700 年不命中明长城，全关无命中，区间两端包含 |
| 走廊失败 / 成功 / Abort 提示 | PASS（真实 React 组件 + fetch mock）；地图仍可用。真实浏览器未由本次验证 |
| 固定全量测试 | **FAIL：249/251**；两个抽屉 jsdom 测试未渲染出元素；单文件 `exploration-ui.test.mjs` 26/26、`exploration-map-layers.test.mjs` 52/52。30ms 固定等待有计时不稳定风险；隔离通过不足以证明根因或将全量记为 PASS |
| 隔离生产构建 | **FAIL**：受信仓库副本中 Next 编译完成后，类型检查 worker 报 `The "id" argument must be of type string. Received undefined`，进程 exit 1；未证明具体根因 |
| 本次浏览器 / iPad 实测 | 未完成：隔离生产构建失败，未启动浏览器；其他会话的浏览器报告见下条，不视为本次复现 |

**状态**：`phase-4-verified` 由并行会话创建，指向 `e8e28cd`；本次不移动
或删除。需独立排查全量测试时序失败及隔离 build 失败，然后复跑产品验收；
iPad、许可等仍为人工关卡。当前未开启统一地图舞台实现。

#### 2026-11-12 · Phase 4 用户授权后续修复 + 独立复核（浏览器实测通过，用户授权打 tag）

用户授权修复下条中的两个 FAIL。实现者在 `14072da` 工作树上保留既有
未提交变更，补充 hit 层与线层的联合过滤、走廊加载失败提示及测试。
随后独立复核者完成代码 review + 真实浏览器实测 + 两处补充修复。

| 项 | 状态与证据 |
|---|---|
| 命中层幽灵点击 | PASS：style-spec 探针测试（唐年、全关、单组、类型隔离、端点）+ 真实浏览器实测（1382 年点明长城弹窗正常；关长城组后点击原位置**无**弹窗） |
| 切年 / 关组自动关弹窗 | PASS：真实浏览器实测（1400 年打开明长城弹窗 → 点「上一阶段」切 1382 年弹窗自动关闭） |
| 走廊请求失败降级提示 | PASS（组件级）：jsdom 测试覆盖失败 / 成功 / Abort 三路径；复核者补充 `.exploration-corridor-error` CSS（实现者漏配，原为无样式裸文本）。真实浏览器注入验证因本机后台端口进程持续被系统回收未完成，留 iPad 实机一并抽验 |
| 全量测试 | PASS：复核者独立 5 次运行（npm test × 3 全绿 251/251；直跑 glob × 1 偶发 3 fail——**基线 `14072da` 同样偶发**（3 跑 1 次 1 fail），为高负载下 jsdom 计时 flake，非本轮引入；负载回落后复跑全绿） |
| 复核者补充修复 | ① `.exploration-corridor-error` CSS（顶部居中警示条，不遮图层面板/阶段卡）；② `formatDynastyYear` 游离 JSDoc 归位 + 多余空行清理 |
| 四类线型图例 / 触屏 | 代码 + 测试 PASS；桌面浏览器线型/图例/弹窗实测 PASS；iPad 实机 14px hit 层效果留人工关卡 |
| 真实产品验收 / tag | **用户人工授权跳过剩余卡点直接打 tag**（2026-11-12 18:45）：`phase-4-verified` |

**提交 / 决策**：本轮代码、测试与本记录随 tag 一并提交；历史河湖、
许可与 iPad 实机按 V3 后续人工关卡处理。降级提示的真实浏览器注入
验证受本机环境限制（后台服务进程反复被回收），已由组件测试 + CSS
补全 + 用户授权覆盖。

#### 2026-11-12 · Phase 4 两轮独立验收后停止（FAIL，不打 tag）

**范围与预算**：用户确认接管已有走廊分组改动，参考江山时序按长城、
运河、陆路、海路区分颜色和虚线，并展示图例及路线信息。基线 `a52181a`；
并行会话将部分工作提交为 `14072da`，余下变更保留在工作树。第一轮
独立验收发现标签不按年份过滤；实现者修复后，第二轮发现新的 hit 层
过滤缺陷。两次完整独立验收预算已用尽，停止修复并转人工决策。

| 验收项 | 结果及证据 |
|---|---|
| 四类颜色、线型与图例 | PASS（代码及 jsdom 测试）；实际浏览器视觉未验 |
| 走廊与标签年份 / 分组过滤 | PASS：真实数据 + MapLibre style-spec；700 年线和标签各 7 条、均无明长城；全关均为 0，边界包含 |
| 扩大命中层的年份 / 分组过滤 | **FAIL**：hit 层未设置 filter；700 年或全关仍可命中不应出现的线路，多组 hit 层也可能同时命中同一要素 |
| 走廊数据获取失败提示 | **FAIL**：获取失败被转为 null，界面无明确降级提示 |
| 弹窗负年份 / idle 清理 | PASS（负年份探针；idle 清理代码检查），真实触屏及 idle 时序未验 |
| 全量测试 | PASS：独立验证者运行 `cd site && node --import tsx --test test/*.test.mjs`，241/241、0 fail；测试尚未覆盖 hit 层过滤缺陷 |
| 浏览器产品验收 | 未完成：现有 3457 生产构建不含未提交接线；独立构建会覆盖共享 `.next`，安全脚本写入被拦截，未运行浏览器场景 |
| 历史河湖、iPad / 许可 | 河湖依 V3 留后续专项；iPad 和许可属人工关卡 |

**提交与 tag**：`14072da` 已由并行会话提交；本轮后续修复和组件接线
留在工作树，未提交。`phase-4-verified` 未打，当前不建议打 tag。不得因
全量测试通过而忽略 hit 幽灵点击或缺失降级提示。

**决策包**：① 人工授权新一轮修复与独立复验预算；② hit 层与可见线层
按同一 kind / 年份 / 分组表达式过滤，并用真实 style-spec 测全关、唐年和
各类隔离；③ 走廊获取失败给出明确提示；④ 在不覆盖现有服务的隔离构建
验证图例、点击、弹窗与切年；⑤ 独立全绿后再决定标签及人工关卡。

#### 2026-11-11 · Phase 2 终验通过（人工审定后）→ `phase-2-verified`

**人工关卡完成**：用户在 wiki frontmatter 填写项羽 `s_qin_chuhan` 审定理由
并将 `map_ref_status` 置 `approved`（含 index/快照 sha256 与 adapter 版本，
控制端核验与入库数据逐字符一致）。

| 环节 | commit | 证据 |
|---|---|---|
| wiki 导出 + site 同步 | `6b7aa1c`/`89819f8` | `export:history` 17 bundle 成功；`sync:data` 35 文件；site generated 项羽 map_ref=approved+理由+版本哈希 |
| 断言随真数据更新 | `89819f8` | story-map-ref 两断言 proposed→approved 翻转（proposed 行为覆盖保留于 fixture §13）；**201/201** 全绿 |
| 浏览器终验（prod build @ 3457，控制端） | — | **场景 A**：项羽故事 approved 徽章全文案（含人工理由）+ `s_qin_chuhan.geojson` fetch + 字节校验通过后上图 + 汉（刘邦）/西楚（项羽）政权标签；**场景 B**：管宁↔项羽往返，approved 徽章/政权标签稳定重现、无交叉污染 |
| 版本失配浏览器级注入 | — | **不可行（如实记录）**：CDP 自动化运行于 isolated world，改写主世界 fetch 不生效（两次尝试 intercepted=false）；篡改检测覆盖 = 字节级单测（verifyBytesAgainstManifest/verifySnapshotBytes 篡改拒绝）+ 独立验证者第一轮探针 PASS |
| 竞态修复链完整性 | `e44dd9a` | 并发会话复验发现 F3 digest 窗口残留竞态并补修 + 契约测试升级为真实组件挂载测试（esbuild+jsdom+假 maplibre）3/3；独立复验表见下条 §8 |

**Tag**：`phase-2-verified` @ `89819f8`。
**遗留（不阻塞，入 Phase 5 清单）**：局域网非安全上下文（http://LAN IP）
下 approved 降级文案实测；iPad 实机；许可与儿童体验人工项。
**协议备注**：Phase 2 共三轮（两轮预算用尽→人工授权第三轮→F3 补修由并发
会话独立复验），全程未伪造验收、每次停止均留痕；人工审定只做了一次
决策（本条开头），符合 §7 人工关卡设计。

#### 2026-11-11 · Phase 2 两缺陷独立复验与竞态补修

用户明确授权接管现有改动，范围限故事切换竞态与大区缺失时故事现场。
接管期间并行会话提交 `b811f36`（修复）和 `de75f6b`（留痕）；独立复验
确认 `b811f36` 的大区缺失场景已修复，但 index 字节校验 await 之后的
竞态仍可复现，纠正下方第三轮记录中“两 FAIL 均翻绿”的表述。

| 项 | 结果与证据 |
|---|---|
| 大区 404 故事现场 | PASS：独立运行真实组件 + jsdom + 假 MapLibre，approved 下路线、2 个故事标记、政权标签及徽章存在；proposed 下手绘回退存在 |
| index 校验中切故事 | PASS：独立对比修复前旧地图写入 14 次、项羽徽章串到管宁；修复后旧地图写入 0 次、旧徽章不显示 |
| 行为回归测试 | PASS：替换源码正则为真实组件挂载测试；三个场景通过，独立两进程并发各 3/3 通过 |
| 全量测试 | PASS：`cd site && node --import tsx --test test/*.test.mjs`；实现者在最终补强后实跑 201/201；独立验证者在此前生产代码相同版本实跑 200/200，补强后仅复验单文件 |
| 真实 WebGL / 浏览器 | 未在本次独立复验；jsdom 使用假 MapLibre，不等同浏览器产品验收 |
| 审定与 tag | 项羽理由及桥接内容仍属人工；本次不打 `phase-2-verified` |

**提交状态**：基线 `de75f6b`；本次竞态补修、行为测试和本条记录留在
工作树，尚未提交。测试包以唯一文件名生成，正常退出时清理；被强制杀死
时临时文件可能残留。局域网非安全上下文的候选文案仍待核查。

#### 2026-11-11 · Phase 2 第三轮（用户明示授权）：两 FAIL 修复 + 浏览器五场景验证

**授权与范围**：用户 14:39 明示授权第三轮预算（超两轮上限，人工关卡解锁）。
控制端亲自实现（实现者角色），范围限两缺陷最小修复，不动其他代码。

| 项 | commit | 证据 |
|---|---|---|
| 缺陷① regions 404 场景坍塌 | `b811f36` | 两处 `if(!map.getLayer("regions-fill")) return` 提前终止主续体 → 改为 `hasRegionsLayer` 记录 + 让位 setPaintProperty 自守卫；政权层/手绘 overlay 不依赖大区层，路线/标记/回退/徽章照常装配 |
| 缺陷② 切故事竞态 | `b811f36` | 新增 `storyIdentityRef` 身份锚（effect 进入写 story_id、卸载清空）；`storyStillCurrent()` 贯穿全部 async 续体守卫（主续体/approved fetch/解析后/overlay 回调/失败 catch）；旧故事续体不得写新故事图层或徽章 |
| 契约测试 | `b811f36` | 新增 `test/history-map-stage.test.mjs` 3 项（修复前结构断言必 RED：提前 return 禁令、身份锚存在性、裸 cancelled 守卫清零） |
| 全量测试 | — | `node --import tsx --test test/*.test.mjs`：**201/201**（--test-repeat 2 + 3 连跑均绿；首轮曾现 1 次 timing flake 不可复现，如实记录） |
| 浏览器五场景（控制端，prod build @ 3457） | — | ① 项羽 proposed 徽章「待审候选·s_qin_chuhan」+ 手绘回退 PASS；② 项羽→管宁旧徽章不残留（缺陷②复现路径）PASS；③ 5 故事快速切换现场纯净（无徽章/政权标签泄漏）PASS；④ 返回探索回归（西汉 s_xihan_a + 17 色带 + 疆域描边）PASS；⑤ 重进项羽徽章稳定 PASS |

**服务器备注**：`next start` 需 `-H 127.0.0.1`（沙箱禁 `uv_interface_addresses`，
Next 枚举网卡崩溃）；`nohup` 后台不存活，须前台占位进程。访问 http://localhost:3457/。

**状态**：两 FAIL 的复现路径（验证者 jsdom+假 MapLibre 手法 + 本轮真实浏览器）
均翻绿。**仍未打 tag**——剩两类遗留：① approved 合成场景（版本失配/字节篡改/
快照 404 的浏览器级验证）未做，因当前无任何 approved 真数据可验；② 项羽
`proposed→approved` 审定（理由填写）为人工专属。建议：用户完成 ③ 后重跑
独立验证者终验（approved 真路径 + 五场景复验）再打 `phase-2-verified`。

#### 2026-11-11 · Phase 2 两轮独立验收后停止（未通过，不打 tag）

**范围与预算**：在 `overnight/phase-0-5` 的 `b08a713` 基线上实现故事地图
参考绑定；独立基线 RED → 实现 → 第一轮独立验收 → 一次修复 → 第二轮
独立验收。两次完整验收预算已用尽，尚有 FAIL，停止代码修复并转人工；
没有进入其他 Phase。验证者只读，实现者未自行宣布验收通过。

| §5 / Phase 2 验收项 | 结果与证据 |
|---|---|
| wiki 绑定、导出链及候选 | PASS：项羽 `s_qin_chuhan` 为 `proposed`，理由空，两份导出一致；未生成获批桥接 |
| 版本核验 | PASS：独立探针对真实 index 和快照字节通过、篡改 index 失败；不支持字节校验时批准态回退 |
| 测试套件 | PASS：独立验证者运行 `cd site && node --import tsx --test test/*.test.mjs`，198/198、0 fail；不代表组件路径通过 |
| 加载失败提示、政权标签、叠层顺序、数据缺失提示 | 第一轮 FAIL；第二轮独立运行真实组件、使用 jsdom 与假 MapLibre 确认标记及图层顺序；真实浏览器仍待验 |
| 故事切换竞态 | FAIL：真实组件 + jsdom / 假 MapLibre 已复现：index 校验期间切换后旧地图仍添加图层，项羽候选徽章覆盖管宁故事 |
| 大区数据缺失时故事现场 | FAIL：真实组件 + jsdom / 假 MapLibre 已复现：approved 且大区 404 时提前 return，路线、地点标记、手绘回退和徽章均缺失 |
| 真实组件测试 | FAIL：测试未挂载 `HistoryMapStage`，新增 fake marker 测试复写了逻辑而非执行组件路径 |
| 家庭 LAN 候选文案 | 待验证：非安全上下文可能将 proposed 显示为数据加载失败；地图仍回退 |
| 产品浏览器验收 | 未完成：首轮仅启动本地服务；第二轮中断后断言输出丢失，approved 与失配截图相同、临时夹具是否生效不明，无法据此判 PASS/FAIL；其余场景未执行 |
| 项羽参考理由与桥接内容 | 待人工：不得由 agent 审定；实际 approved 项羽案例因此未验收 |

**提交 / tag**：原始基线 `b08a713`；Phase 2 未验收实现与本条记录留在
工作树，提交步骤因权限安全检查暂不可用而未执行。本阶段不建议
`phase-2-verified`，未自行打 tag。既有 Phase 0 标签指向 `6cf0644`，Phase 1/3
标签指向 `f63befc`，均未移动。

**决策包（10 分钟）**：① 检查上述三个 FAIL，决定是否在新会话授权新的
修复与独立验证预算；② 审阅 `wiki/wiki/entities/map-layers/前202-项羽乌江自刎-地图计划.md`
中的待审候选，人工决定是否采用 `s_qin_chuhan` 并自行填写理由、批准状态；
③ 桥接表仅在人工审定后填写；④ 复测 proposed、合成 approved、版本失配、
缺大区和切换竞态，补真实组件/浏览器证据；⑤ 独立全绿及人工关卡满足后
再考虑 tag；许可、iPad 实机及儿童体验按后续人工关卡执行。

#### 2026-11-11 · 实现会话留痕：朝代色带时间轴重做 + 疆域可读性（验收锚点后提交，本会话自验回归）

> 背景：上条 Phase 1/3 验收记录的过程备注指明「`74127f2` 朝代色带、
> `e752388` 疆域描边晚于验证锚点 `f63befc`，回归验证由实现会话自行负责」。
> 本条即该实现会话的留痕与自验证据，不构成新的 Phase 验收，不移动既有 tag。

**用户指令（当轮简报）**：① 时间轴布局须在页面底部、颜色完全参考
jiangshan-map 上游原样（此前自拟的右栏浅棕设计被驳回：「位置不符合预期，
颜色没有参考 jiangshan-map」）；② 补 `.js` 扩展名（已在 `9546f5e` 完成，
见上条控制端核实记录）；③ 重建后真浏览器实测：220 → 三国疆域显示？
-204/-206 → 楚汉并立？；④ §8 留痕 + 核查数据包 commit 状态。

| 项 | commit | 证据 |
|----|--------|------|
| 时间轴按上游原样重做 | `74127f2` | 新增纯函数 `lib/dynasty-bands.js` 移植上游 `_initTimelineBands`（minSpan=60 权重地板）与分段线性 year↔progress 映射；组件重写为全宽底栏 + 各朝 tint 色带 + 深色气泡 + 4px 手柄 + 阶段刻线 + 事件点（钳位 3..97% 去重）；TDD：dynasty-bands 8 项 + exploration-ui 5 项时间轴测试均先 RED 后 GREEN；含「朝代右缘归后一朝代」（无零年）边界测试 |
| 疆域可读性修复 | `e752388` | 浏览器截图实测 pastel display_color × 0.32 叠大区水彩几乎不可见 → fill-opacity 提至 0.5 + 新增独立 `polity-outline` 线图层按每政权饱和 tint 描边（fill-outline-color 不支持数据驱动表达式）；2 项新测试先 RED 后 GREEN |
| 真浏览器回归（HEAD `e752388`） | `site/scripts/verify-exploration.mjs`（随 e752388 入库） | **14/14 PASS**（本条写入前重跑）：220 → 气泡「220 · 三国」、三国带 is-active、魏/蜀汉/吴标签上图、17 色带 17 色各异、时间轴与舞台同宽（1404px）位于地图下方；拖至 -204 →「前204 · 秦」+ 汉（刘邦）/西楚（项羽）标签 + s_qin_chuhan 阶段；-206 同阶段不换快照（快照请求序列仅 2 次：s_sanguo_a → s_qin_chuhan，LRU 不重取）；全程零 JS 异常 |
| 全量测试 | — | `node --import tsx --test test/*.test.mjs` 实跑 **163/163**（本条写入前） |

**数据包状态核查（更正简报中的过时信息）**：「数据包还没提交」不成立——
数据包已于 `94888bf` 入库（203 文件，LICENSE/NOTICE 随包），manifest 经
`144d346`/`f63befc` 补齐哈希与末尾换行；核查时工作树干净，无需重复提交。

**决策与遗留（不阻塞，移交清单）**：
- `phase-1-verified` / `phase-3-verified` 锚定 `f63befc` 不动；本条两个
  commit 为锚点后增强，自验证据如上，如需 tag 覆盖须人工决定。
- 数据质量：`s_qin_chuhan` 阶段缺 `overview` 字段，阶段卡标题回退显示
  原始 key（见截图），待数据侧补文案。
- 小事两项：`story-bridge.json` 缺失时控制台 404（可选文件，可静默化）；
  点击故事未同步 `document.title`。

#### 2026-11-11 · Phase 1 + Phase 3 验收通过 → `phase-1-verified` / `phase-3-verified`

**协议执行**（控制端主导，§7 RED→GREEN→VERIFY→GATE 一轮完成）：

- **独立验证者第一轮**（全新上下文，只读，[报告 b4c55c1f]）：10 项中 7 PASS、
  3 FAIL——① 入库 manifest 少记 LICENSE/NOTICE 哈希（数据 199/199 逐字节
  一致，属溯源缺陷）；② cancelOthers/LRU 测试断言缺失；③ 往返还原测试
  断言缺失。实现均经行为探针证实正确（13/13）。
- **最小修复**（`144d346`）：重跑管线原子替换 manifest（201 条，含
  LICENSE/NOTICE sha256；数据文件零改动）+ 补 4 个测试用例（cancelOthers
  在途取消、LRU 逐出、restoredState 还原、默认态对照）。全量 161/161。
- **独立验证者复审**（同 agent resume，只核修复项）：4/4 PASS，附 1 字节
  末尾换行备注 → `f63befc` 顺手补齐。tag 建议：两 tag 均可打。
- **产品验证**（控制端真浏览器，新标签页，localhost:3457）：
  | 项 | 结果 |
  |----|------|
  | 默认 220 → 三国 s_sanguo_a，仅 4 个网络请求（LRU 生效） | PASS |
  | canvas 2896×1686 渲染、示意/来源署名浮层 | PASS |
  | 前202 输入 → 西汉 s_xihan_a（-202 边界） | PASS |
  | **前1 → 下一年 → 1**（无零年，真浏览器 UI 级） | PASS |
  | 17 朝代快跳按钮组全渲染 | PASS |
  | 抽屉双标签 + 三国故事过滤（220/245） | PASS |
  | 进入故事（曹植七步成诗）→ 返回 → 220/三国/抽屉开/故事标签 全还原 | PASS |

**Tag**：`phase-1-verified`、`phase-3-verified` @ `f63befc`。
**人工关卡遗留（进入 Phase 5 清单，不阻塞 P2/P4）**：iPad 实机性能、
许可与发布形态评估、儿童可理解性观察。刘邦/项羽等审定桥接表内容审定
属 Phase 2 人工项。
**过程备注**：验收期间并发实现会话持续推进（`74127f2` 朝代色带、
`e752388` 疆域描边），均晚于验证锚点 `f63befc`，其回归验证由该会话
自行负责；tag 锚定验证过的提交而非移动的 HEAD。

#### 2026-11-11 · 控制端补记 Phase 1/3 实施留痕 + 数据入库 + 验收启动

> 背景：2026-11-10 深夜至 11-11 晨，实现 agent 完成了 Phase 1/3 的
> 实现与多轮修复并 commit，但未按协议留痕 §8（§8 曾一度断档于
> 「11-10 用户授权继续实施」）。本条由控制端（主 agent）事后依据
> git 历史逐 commit 核实补记，非实现者自报。协议教训记入本条末尾。

**Phase 1 + Phase 3 实施四轮提交（控制端核实后的留痕）**：

| 轮次 | commit | 内容摘要 |
|------|--------|----------|
| 1 | `5a934a4` | Phase 3 探索模式 UI：`jiangshan-time.js`（无零年序号）、`jiangshan-data.js`（index/快照/走廊/里程碑解析 + 有界 LRU + AbortController 取 stale）、exploration-* 组件（舞台/朝代比例时间轴/双标签抽屉/双状态往返）、`history-atlas-app.jsx` 双模切换。自报 122/122 测试 |
| 2 | `83612ce` | Phase 1 适配器管线：`scripts/import-jiangshan.mjs`（上游导出脚本复制至 temp 执行，绝不污染上游目录）+ `scripts/lib/jiangshan-transform.mjs`（pastelize/确定性序列化/断言族）+ fixture 测试 42 项 |
| 3 | `f6dba93` | 独立审查 5 缺陷修复：空态 CTA、视角往返持久（initialCamera/onCameraChange + exploreCameraRef）、idle 回调 revision 守卫、走廊 always-show 过滤修正、phase 缺失文案、数据来源署名浮层。自报 125/125 |
| 4 | `35820f2` | Phase 1 加固：prefecture 断言移至过滤前（原先后置无效）、阶段连续性含 BCE/CE 无零年例外、必需文件严格化、`--publish` 禁用（拒绝覆盖任何既有目录）。42/42 |
| 5 | `084ffa2` | 探索地图致命渲染缺陷修复：map 异步 init 竞态（mapReady 纳入 deps）、snapshot=null 清旧层、polity insert before corridor（走廊永在上层）、phaseKey 显式身份替代 JSON.length 推断；图层逻辑抽为 `lib/exploration-map-layers.js` 纯函数（该文件内 import 已带 `.js`，控制端复核严格 ESM 下 10/10） |
| 6 | `9546f5e` | 测试基建（11-11 09:02 外部 agent  interleaved 提交，控制端核实）：drawer/stage/layers 三处 `jiangshan-data` import 补 `.js` 扩展名（此前 plain `node --test` 假失败、tsx 容忍造成红绿假象）；npm test 固化 `--import tsx`；键盘集成 flake 根因（分离 DOM 节点派发丢失）改 act() 冲刷 + 重新查询。自报全量 145/145 三轮绿 |

**控制端晨间独立核查（2026-11-11 08:47，真浏览器 + 测试）**：
- 真实浏览器（localhost:3457，HEAD `084ffa2`）：探索模式默认进入年份 220 →
  正确解析阶段 `三国 · s_sanguo_a (220—237)`；网络仅请求 index/corridors/
  milestones + 1 个快照（LRU 生效）；MapLibre canvas 2896×1910 正常渲染、
  21 个事件 marker 上图；抽屉双标签实测可切换（我们的故事：220 曹植七步
  成诗 / 245 王戎道边苦李；重大事件：220—280 完整列表含聚焦标注）；
  「江山时序 / historical-basemaps / 示意·近似复原」署名浮层实测可见。
- 测试（标准命令 `node --import tsx --test test/*.test.mjs`）：**145/145**。
- 发现并决策：28MB 数据包 untracked → 依 §4 评审#8 预决策（全量几何入库
  ~30MB 量级）**提交入库**（`94888bf`，203 文件，LICENSE/NOTICE 随包，
  不引入 LFS）。

**协议偏差记录（如实）**：① Phase 3 实现先于 Phase 1 tag（违反「Phase
不叠加」字面序，但 Phase 3 组件在数据缺失时有友好退化、不阻塞 Phase 1
验收，属并行实现、串行验收）；② 四轮实现无 §8 留痕（本条补记）；
③ 实现者自报测试数未经独立复验（145/145 为控制端实跑，非实现者口径）。
下一步：独立验证者全量重跑 §5 P1/P3 验收项 + browser 产品验证 →
PASS 后补打 `phase-1-verified` / `phase-3-verified`。

#### 2026-11-10 · Phase 0 产品验证完成（主 agent 亲自执行）→ `phase-0-verified`

浏览器（cursor-ide-browser，localhost:3457）逐项实测：

| 验收项 | 结果 | 证据 |
|--------|------|------|
| 199 三故事独立选择 | PASS | 三次点击标题分别为 曹操煮酒论英雄/望梅止渴/杨修绝妙好辞，导图正确 |
| 键盘导航（夜间遗留 FAIL） | PASS | ArrowRight：绝妙好辞→曹植七步成诗；ArrowLeft 三连：曹植→绝妙好辞→张仲景→管宁割席；游标经 planned 节点不卡死（`26eaea8` 修复在真实浏览器生效） |
| 地图渲染（夜间遗留存疑） | PASS | canvas 2896×1476、12 marker、水彩底图正常——夜间 headless `--disable-gpu` 的 WebGL 失败确认为环境问题，非产品缺陷 |
| 底图署名 | PASS | 右下角实测「© CARTO © OpenStreetMap contributors」 |
| narration_status | PASS | 目录头「95 个节点 · 17 个可打开 · 真实口述 0 · 口述占位 16」 |
| 重复条目 | PASS | 150 江南可采莲 / 220 三国鼎立 各一条（源清理 `399f2ab`，用户已批准删除副本+持久 ID 方案） |
| 持久 milestone_id | PASS | timeline-id-stability 13/13；milestone-identity 13/13 |
| 知识限定语（超出预期） | PASS | 煮酒论英雄/望梅止渴/绝妙好辞 均显示史料出处限定（世说新语=笔记小说、演义增饰等） |
| 数据层测试 | 61/64 | 3 失败均为 keyboard-navigation.test.mjs 的 React 集成项，根因 `ERR_UNKNOWN_FILE_EXTENSION: .jsx`——测试基建缺 loader，非产品缺陷（行为已在真浏览器实证） |

**Tag**：`phase-0-verified` @ `6cf0644`。
**遗留（不阻塞 Phase 1，记入 Phase 5 清单）**：① 故事面板内缺逐故事口述
状态徽章（目录级统计已有，面板级未做）；② 3 个 React 集成测试需补
jsx loader（建议改用 next/jest 或 tsx --loader，Phase 1 顺手修）。
**协议复盘**：夜间卡点 100% 是验证环境（CDP 驱动崩溃/安全分类器
超时），产品本身已就绪——印证 §7 角色分工正确但缺"控制端亲自兜底
产品验证"的兜底条款，已在本轮由主 agent 补位执行。

#### 2026-11-10 · 锁异常独立复核结果

- 独立验证者在 `f78425e` 运行锁测试，报告 10/10 通过：写入/关闭
  故障后的常规清理、open 竞争屏障、有界重试均有证据。
- 限制：若人为删除仍被持有的锁，随后另一进程创建空锁，原进程读后删
  锁不具原子性，可能误删新锁；禁止手动清理活锁。部分写入后异常路径
  未做故障注入，代码会保守保留未知锁，需人工排查。
- 验证者观察到工作树曾有 exporter 回退的临时变更；复核时
  `git status --porcelain`、未暂存及暂存 diff 均为空，当前 HEAD
  `7099a24` 包含 `f78425e`。未覆盖或重置任何文件。
- 浏览器真实界面测试仍未通过验收；适配器及后续阶段未实施。

#### 2026-11-10 · 锁异常修复进行独立复核

- `f78425e` 实施锁写入/关闭失败、EEXIST 重试和并发测试修正；实现者
  尚未返回完整报告，独立复核仍在运行，不能预测是否通过。
- Phase 0 的真实浏览器验证仍缺。之前 CDP 驱动器自身抛错，不应把它
  当作站点通过或失败；社区适配器和后续阶段仍未开始。

#### 2026-11-10 · 原子锁异常路径独立验收

- 独立验证确认 `open('wx')` 的创建具有原子排他性；但故障注入实际复现：
  创建后写入或关闭失败，空锁可能残留，后续导出被阻塞。实现和注释不一致。
- 并发测试屏障仍绑定旧 `writeFile`，不能保证修复后两次 `open` 同时竞争；
  `EEXIST→ENOENT` 的递归也没有上限。已委托限定范围的修复和真实并发、
  写入/关闭故障测试，结果未返回；不宣称 Phase 0 全绿。
- 锁释放中人工删除活锁可能引发竞争；操作规范不应允许删除活锁，且不能
  在没有证明时宣称 read/unlink 对其他进程完全原子。崩溃恢复仍需人工。

#### 2026-11-10 · 原子锁与独立验收

- `c37bbcf` 以 `open('wx')` 替代先检查再写入；增加同目标并发、不同
  目标互不阻塞、失败不删除他人锁的测试。控制端实跑
  `node --import tsx --test test/*.test.mjs`：60 项通过、0 失败。
- 独立验收 agent 正在检查锁写入/关闭失败、残留锁和实际测试边界；结果
  未返回。进程被杀时仍须核查备份和残留锁，不宣称全自动恢复。
- 用户希望完成全部工作；Phase 0 的真实浏览器验证尚缺，浏览器测试
  驱动器先前失败不等于产品失败。未打 verified tag、未实施 Phase 1。

#### 2026-11-10 · 导出发布回滚与锁复核

- `95c0573` 对发布阶段增加旧产物备份、串行替换、失败回滚和锁；
  实现者报告 57 项测试通过，含故障注入和已有锁测试。该数字尚待本轮
  独立复验，不代表浏览器或人工验收通过。
- 锁目前为先读再写（check-then-write），并发实例可能同时认为锁不存在；
  这一已知竞态不符合 fail-closed 目标，已委托更正为原子排他创建并添加
  并发测试；相关 agent 尚在运行。进程中断后的备份恢复也不可称作全自动
  原子操作。完整回滚、并发行为及剩余风险仍需独立验收。
- 浏览器验收尝试中，测试脚本的 CDP 响应处理崩溃，没有完成真实交互；
  已完成的构建成功及 HTTP 200 不等于 UI PASS。无 verified tag、无部署。

#### 2026-11-10 · 导出修复与最终测试进展

- `162ebea` 将故事和时间线的编译输出先写入暂存目录；无效 ID 或故事
  编译失败时，回归测试确认原有输出未被提前清除。当前全量测试实跑
  `node --import tsx --test test/*.test.mjs`：50 项通过、0 失败。
- 但「暂存编译通过」不等于真正事务：发布代码目前仍先删旧文件、再逐个
  rename；若删除或 rename 阶段失败、进程中断，旧输出可能仍损坏。独立
  审查正在确认，不能称此为原子发布或全失败场景安全。
- 真实浏览器复验因测试驱动器自身的 CDP 响应处理异常未完成；此前构建
  与 HTTP 200 不构成 UI 验证。键盘真实父组件、地图渲染仍未测。
- 当前 Phase 0 尚未通过、不打 verified tag；没有开始社区适配器或部署。

#### 2026-11-10 · Phase 0 独立数据验收与修复

- 独立核验确认源表 95 条、ID 唯一；两组重复各余一条；改名/改年/重排
  时生产解析函数保留 ID；两份生成时间线一致，46 项测试通过。
- **FAIL：导出失败可丢失旧文件。** 主流程先删除旧 timeline/story/event，
  再编译并校验 milestone_id；ID 失效时旧 timeline-rail.json 会丢失。
  已发起修复：使用临时隔离的真实导出测试失败不破坏旧产物，并验证成功
  发布，结果未返回。真实父组件键盘和浏览器检查也仍在运行。
- 该问题是独立验收发现的新诊断，不能仅靠纯函数测试通过而视作验收。
  状态仍为 Phase 0 未完成；无 verified tag，无部署。

#### 2026-11-10 · Phase 0 续跑：实现与验收

- 键盘与源 ID 两项代码已提交：`26eaea8`、`399f2ab`。源表 95 条，
  两组重复各保留一条，新增持久 milestone_id；自动测试当前实跑
  `node --import tsx --test test/*.test.mjs`：46 项通过、0 失败。
- 原因已定位：旧键盘逻辑选中相邻 planned 时父组件忽略输入，游标不动；
  新逻辑分离故事选择与预览游标。组件级测试通过，但完整页面真实键盘
  交互仍等待独立浏览器验证；先前键盘独立核查指出测试使用了模拟父组件，
  不能据此声称真实 HistoryAtlasApp 已验证。
- 实现后独立检查和真实浏览器验收进行中；代码检查发现 exporter 目前先
  清理已有导出再校验 ID，遇无效数据可能删掉旧时间线，此风险尚未解决。
  按流程未打 verified tag，不能进入下阶段；未执行公开部署。

#### 2026-11-10 · 用户授权继续实施

- 用户明确授权继续完成全部功能；新会话从 Phase 0 未通过项恢复，保留
  独立验证、真实失败不伪报、禁止未审定内容生效及 T1/T2 不部署的约束。
  原会话 Phase 0 已用两轮；本次按用户新授权追加修复并留痕，不把此前
  未通过结果改写为 PASS。许可、iPad 与儿童体验仍须用户实际确认。
- 根据用户对上一轮建议的授权：课程源维护持久 `milestone_id`；两组完全
  相同的 150「江南可采莲」和 220「三国鼎立」各保留一条。实现者正在
  独立修复键盘与身份，报告未返回，尚无新增验收结果。

#### 2026-11-09 · Morning report（第二轮后）

| 项目 | 结果与证据 |
|------|-----------|
| 199 同年故事 | 三次真实浏览器目录点击 PASS；数据层 8 项测试 PASS，见 `7f469f1`。 |
| 重复课程 | 检出 150「江南可采莲」和 220「三国鼎立」各两条；保留原文待人工裁决，见 `a724aa8`。 |
| 里程碑身份 | 候选 ID 随年份或名称纠正而变化；重复行共享 ID，不能当跨修订的稳定唯一 ID，**FAIL**，待改为源头持久 ID 并处理冲突。 |
| 真实口述 | 曹植占位、未知不冒称已录；数据层通过。是否确有录音须人工核查。 |
| 底图署名 | 署名逻辑测试通过（`e88226e`），实际显示和许可合规需浏览器与人工复核。 |
| 键盘时间轴 | 首轮浏览器方向键无响应；原因候选为相邻 planned 不可 dock，**未修复**。 |
| 地图渲染 | 首轮 headless WebGL painter 失败；有头设备尚未对照，原因未确认。 |
| 自动测试/构建 | 独立 `node --test test/*.test.mjs`：22/22 通过；第二轮串行 `npm run build` 退出 0。测试通过不代表完整验收。 |
| 其他阶段 | Phase 1–5 未实施，未打任何 verified tag；未执行 T1/T2 部署。 |

**停止原因**：Phase 0 已用完用户设定的两次完整修复循环，键盘与长期
稳定身份仍未通过；依 §7 停止，不开启 Phase 1，不以 pending 模拟人工许可。
第二轮浏览器复验未完成：验证者尝试启动 Chrome 的命令因安全分类服务
反复超时，未执行浏览器操作、未生成截图；控制端重试也超时。此前首次
浏览器测试使用 `--disable-gpu`，故其 WebGL 失败不能证明产品地图有缺陷；
建议在环境恢复后用隔离 profile 和 SwiftShader 重测。分支
`overnight/phase-0-5`；相关代码提交 `7f469f1`、`a724aa8`、`e88226e`。

**人工决策包（约 10 分钟）**：① 两组完全重复的课程条目分别删除副本
还是赋予独立身份；② 允许在课程源维护持久 `milestone_id`（推荐）以便
改名/改年不丢失引用；③ 后续审定项羽参考及关联表；④ 决定哪些口述确有
录音。权利/发布评估、iPad Safari 和儿童可理解性必须另行真实验收。
续跑时先读取本节和 §7、核对 Git 状态；先完成 Phase 0 键盘及真实持久 ID，
经独立验收、浏览器复测及人工门槛通过才打标签进入 Phase 1。

#### 2026-11-09 · Phase 0 第二轮完成，等待独立验收

- 代码提交：`a724aa8`（重复检测、候选里程碑身份及口述状态）、`e88226e`
  （底图署名显示）。实现者报告 `node --test` 共 22/22 通过；第二轮代码
  独立验收进行中，尚不能将候选里程碑 ID 认作跨改名、改年的稳定身份。
- 串行重建 `npm run build` 退出 0（4/4 静态页面）；第二轮独立产品浏览器
  核验进行中。第一轮真实浏览器观察的键盘卡住尚未修复，不能标为通过。
- 真实录音证据待补：当前以 `placeholder`/`unknown` 保守标识，不能把
  unknown 判作无录音；重复条目教学裁决、许可、iPad 和儿童体验待人工。
- Phase 0 已用完 2/2 完整修复循环；如独立验收仍有 FAIL，不再启动第三轮，
  如实记录、停在 Phase 0，不打 verified tag。下一阶段还未开始。

#### 2026-11-09 · Phase 0 局部浏览器观察

- 本地 Chrome headless / 新 profile / 1440×900：逐一点击三个 199 年
  故事后，标题分别为「曹操煮酒论英雄」「望梅止渴」「杨修绝妙好辞」，
  年份与时间轴位置随之变化；该三次目录点击 PASS，仅限当前构建。
- 方向键 CDP 测试 6 次向前及 6 次向后无变化，键盘前进 FAIL、回退未测通；
  是否由 planned 节点或按键派发引起尚待诊断，已交第二轮实现者调查。
- Carto style 请求 200，但 headless 中 MapLibre `_setupPainter` 抛错，未观察
  到底图瓦片请求；桌面有头浏览器 / GPU 对照未做，不能把环境问题当成已
  确认根因，也不能声称地图渲染通过。截图与报告在 `/private/tmp/hm_verify/`。
- 产品观察是局部验证，早于其他 Phase 0 验收全绿，不构成阶段验收；第二轮
  修复后需重新构建并重新进行完整浏览器验证。

#### 2026-11-09 · Phase 0 首轮独立验收结果

- 独立验收 agent 确认 `node --test` 数据逻辑层 8/8 通过，199 三故事按 ID
  选择和同年高亮在数据流层通过；不等同于真实浏览器验收。其余 Phase 0
  验收：重复检测 FAIL、口述状态 FAIL、底图署名 FAIL；非故事 planned 节点
  仍缺持久稳定 ID，不能以 interactive story_id 唯一来宣称 milestone ID 全过。
- 发现两组完全重复的源课程及 React key 碰撞；**教学去留仍需人工裁决**，
  不自动删改。时间线原始顺序不完全按年份排序，键盘导航需后续验证。
- 独立验收关于旧构建的判断有争议：实现代理曾并发重新构建；当前 localhost
  200 只能证明服务器可访问，具体代码版本以产品验证与后续串行重建为准。
- Phase 0 第二完整修复轮已开始，范围仅 ID/重复检测、口述状态、底图署名；
  不修改课程原文，不进入 Phase 1。agent 调度计数 7/15（包括环境调查及
  浏览器验证），完整循环 2/2；本轮后的独立验证将决定停止或人工关卡。

#### 2026-11-09 · Phase 0 首轮实施与验证进行中

- 同年故事按 `story_id` 选择、当前节点高亮与 docked 身份修复，提交
  `7f469f1`；实现者报告 8 个数据流测试通过，但真实浏览器交互不能据此
  推断通过。独立验收代理正在按 §5 重验，结果未返回。
- 通过锁文件安装 site 本地依赖，`npm run build` 退出 0，4 个静态页面
  生成。并发构建曾导致首次 `next start` 找不到 BUILD_ID；最终构建完成
  后重启，`http://127.0.0.1:3457/` 返回 HTTP 200。此为本地 T0，不是部署。
- 已找到本机 Chrome 与 Chromium，可借助独立临时 profile 的 CDP 做实际
  浏览器验证；产品验证代理正在执行，结果未返回。原生 browser-use 工具
  未发现，采用浏览器/CDP 替代，截图与观察待结果确认。
- 尚未完成 milestone 稳定身份、重复条目人工裁决、口述状态和底图署名；
  当前 Phase 0 未通过，未打 tag，不得进入 Phase 1。

#### 2026-11-09 · 独立基线与执行准备

- 分支 `overnight/phase-0-5`，基于 `6392ddc`；基线 agent 轮次 1/15。
- 独立只读验证：**Phase 0 未通过**。三条 199 年故事以年份选中会串线；
  milestone 缺稳定 ID；(150, 江南可采莲) 与 (220, 三国鼎立) 各重复；
  可打开故事被计作已录制，曹植口述实际仍为占位；底图署名控件被禁用。
- Phase 1–4 的导入、地图参考、漫游、走廊能力尚未实现，验收不可验证；
  Phase 5 许可、iPad 和儿童体验需要人工，不得标记通过。不存在 verified tag。
- 浏览器产品验证环境尚不可用：未发现 browser-use 工具；仓库未安装 site/wiki
  依赖，尚无构建或启动产物。此为未验证，不是产品测试通过。
- 发现并纠正 §5 的 WCAG 引用：44px 是本项目更严格目标及 AAA 增强标准，
  AA 2.5.8 的最小尺寸为 24px（有例外）。目标 44px 本身不降低。
- 待人工教学裁决：两组重复课程条目的去留；项羽参考理由、事件桥接、
  权利发布评估、iPad 和儿童体验。未裁决前不可把这些标为通过。
- 执行限制：每 Phase 最多两轮完整循环，同项最多三次修复；同项连续两轮
  无新诊断则停。Phase 验证、产品验证和人工门槛均通过后才建议打 verified
  tag；未获人工确认不得跳过该门槛进入下一 Phase。
- 环境记录：Git 命令安全分类器先前暂时超时；重试后设计与基线已提交
  `a4596b2`，不再阻碍写码。Phase 0 同年选择实现代理已启动（2/15）；
  本记录并非验收通过或 morning report 最终结果。

---

# §9 · 知识库 Ingest 管线 agent 化（2026-11-27 立项，Phase A 已落盘）

## 9.0 目标与非目标

**目标**（2026-11-27 第三次修订，统一 ingest 入口）：本项目是 wiki 知识编译器，
**一切内容进入系统的唯一入口是 ingest 管线**（raw 落盘 → source 页 → story
bundle → 导出）。默认正规方法是**材料导入**：用户或其他 agent 从外部把原始
资料（口述转写/少儿图书摘录/视频转述/史料）导入 `raw/sources/`，agent 按规范
补齐专业侧内容（历史学家考订史实、地理学家考证坐标与场景数据、儿童教育编辑
写叙事与追问、软件工程师注册导出），产出通过全部导出校验、网站无缝渲染的
完整 story bundle。便捷变体是**故事名触发**（"录入谢道韫咏雪"/"两晋故事清单"）：
无现成材料时 agent 以历史学家角色代笔 L1 史料提要 raw，仍走同一条分层管线
（不绕过 raw/source 分层，只是 agent 成为 L1 作者）。孩子看着 web 讲述后的
真实口述，作为**回填反馈**（占位口述页 → 真实转写），不是生成前提。

**非目标**：不改 `site/` 渲染代码；不动 exporter 校验逻辑；不追求免人工审定
（`review_status` 仍走 draft → human_reviewed 人工关卡）；不自动判定史实真伪。

## 9.1 架构：AGENTS.md 入口 + 3 个项目级 skill

```
用户材料 → [AGENTS.md（agent 必读入口）] → 分发
   ├─ history-story-ingest（主编排：9 步 agent 版 SOP）
   │    ├─ 内部调 history-map-geodata（地理学家：坐标/场景标记/几何/bounds）
   │    └─ 末步转 history-export-verify（工程师：导出/同步/测试/验收/排障）
   └─ 既有 exporter（零改动）→ L4 JSON → sync → 网站渲染
```

落盘文件（均已创建，2026-11-27）：

| 文件 | 角色 |
|---|---|
| `AGENTS.md`（仓库根） | agent 入口知识：仓库分工、L1-L4、skill 索引、编号实况规则、10 条硬约束 |
| `.cursor/skills/history-story-ingest/SKILL.md` | 9 步编排 + 四件套 frontmatter 全字段模板 + 小节硬清单 |
| `.cursor/skills/history-map-geodata/SKILL.md` | 坐标考证法、route-only 场景几何、map_bounds、自查清单 |
| `.cursor/skills/history-export-verify/SKILL.md` | 命令序列、15 项校验门故障对照表、浏览器验收、完成判据 |

（本节即"新增 markdown"授权边界：管线资产 4 件 + 本 PLAN 更新，无其他散文档。）

## 9.2 用户裁决记录（2026-11-27）

1. **入口模式（第三次修订，取代前两版触发表述）**：统一 ingest 入口。
   **默认正规方法 = 材料导入**——外部原始资料（口述/图书摘录/视频转述/史料）
   先落 `raw/sources/` 再进管线（即 wiki 项目自身的 canonical 使用方法，
   `schema.md` Ingest Workflow 第一步永远是补 raw source）。**便捷变体 =
   故事名触发**——无材料时 agent 代笔 L1 史料提要，仍走同一条分层管线；
   口述是看 web 后的回填反馈。两条触发路径最终走同一条 L1→L4 管线。
2. raw 目录：**复用现有四类**（儿童侧材料统一进 kids-narration，靠 source 页
   content_mode 与题名区分类型），不新增 book-excerpts/media-transcripts。
3. skill 详细度：**完整版**（内嵌字段模板与实例，引用与模板并存）。

批量录入的合法先例（本仓库已验证）：2026-10-07 魏晋 12 故事批量
录入——`sourcePageFiles` 仅 2 页（史料提要 + 占位口述页），无 teaching-notes
raw；谢道韫咏雪（story_010）即该批次产物。最小闭环 = 1 份史料提要 raw +
2 个 source 页 + 四件套 + 注册点亮；孩子真实讲述后回填占位口述页，
`narration_status` 从 placeholder 升为 recorded/unknown 待人工。

## 9.3 数据形状硬契约（skill 中已固化，此处为约束摘要）

- 编号：开工前实测 `STORY_CONFIGS`/导出 JSON/milestone 最大值，文档写死的
  编号一律不信（本文件与 AGENTS.md 均**不再记录**具体编号；取法见 AGENTS.md
  「编号与命名事实」，milestone 必须 `sort -V | tail -1`）。
- id 族：`event_<拼音>_<年>_<bce|ce>` / `map_plan_<年>_<ce|bce>_<拼音>` /
  `story_<拼音>_age7` / `note_<拼音>_<年>` /
  `source_<拼音>_{historical_digest,reading_note,child_retelling,shiji_primary}`。
- 坐标：place 页 lat（18-54）在前、lng（73-135）在后；GeoJSON 坐标 [lng, lat]。
- 场景几何 route-only（LineString 3-6 顶点），**禁 Polygon**（渲染分工定稿
  强约束，套娃色块根因）。
- `讲述脉络` 6-8 行全角 `｜`；marker kind 仅 capital/uprising。
- 新故事不带 map_ref（走年份解析降级）；时间线先占位复用后点亮；
  口述状态与完成语言双诚实约束。

## 9.4 校验门与验收（沿既有 exporter，零改动）

编译期 15+ 硬校验（交叉引用闭合、小节完整性、marker 枚举、GeoJSON、时间线
年份、frontmatter zod）+ 原子锁发布。验收序列：`export:history` → `sync:data`
→ `npm test`（297 项基线）→ `build` → `curl | grep 故事名` → 新标签页浏览器
目视（WebGL 耗尽坑：勿复用老标签页）。

## 9.5 分期与状态

| Phase | 内容 | 状态 |
|---|---|---|
| A | spec 落盘：AGENTS.md + 3 skills + PLAN §9 | ✅ 2026-11-27 完成（含 9.0 入口模式两轮修订：故事先行 → 统一 ingest 入口） |
| B | 端到端试跑（材料导入或故事名/列表触发皆可），暴露 skill 缺口后修订 | 待触发启动 |
| C（可选） | 坐标范围硬校验疑仅存在于文档（exporter 无 lat/lng 范围断言），可加前置 lint；raw 目录自动发现等 | 未启动，不阻塞 |

## 10. skill 治理：权威归属与边界判据（2026-12-04）

### 10.1 触发背景

录入 story_018–020（五丈原 / 司马懿装病 / 司马昭的野心）时暴露四类摩擦：
文档给出的命令算错数（`grep -c "storyId"` 26 vs 21、`ms_* | tail -1` 得 `ms_095`
而真实上限 `ms_099`）、frontmatter 字段清单不全逼迫反向读既有页面、无谓通读
`verify-story-export.mjs` 与 zod schema、同一约束在 AGENTS.md 与三个 skill 间
口径分裂（讲述脉络 5 行 vs 6-8 行，共 10 处重复）。

### 10.2 六条决策

| # | 决策 | 理由 |
|---|---|---|
| 1 | AGENTS.md 为**唯一权威**；skill 只留步骤、语义、骨架、指针 | AGENTS 是 always-on 零成本；skill 复述它只制造漂移 |
| 2 | 归属判据：**违反会报错 → skill；静默出错 → AGENTS.md** | 报错即文档（故障对照表已收），不必占常驻上下文 |
| 3 | **删除活计数器数字**，只留派生命令 | `STORY_CONFIGS` 与 timeline-rail 才是权威计数器，文档里那份是二手拷贝 |
| 4 | 附录骨架 = **唯一结构来源**，Step 只留语义 | 同一份 frontmatter 出现两份即下一个漂移面 |
| 5 | `## 政权叠加` 判据 = **地图上是否需要区分两方以上势力** | 唯一能完整复现现有 6/21 的规则；旧措辞（"单点故事就要填"）会让咏雪/兰亭被糊色块 |
| 6 | 不加术语表，只在 AGENTS.md 给指针 | 避免 AGENTS 继续膨胀；完整定义留在 wiki/README.md |

### 10.3 由此产生的结构性改动

- AGENTS.md：删「映射表漏登」「年份不在时间线」两条（会报错，已在故障表）；
  活计数器改命令；硬约束 10 条压到 9 条并逐条标注是否静默。
- `history-story-ingest`：Step 4a/4b 的 yaml 结构块改为指针；17 节名称列表改指针
  （保留「哪些真被机检」的清单）；Step 5 三个实体页同理；附录补 faction 骨架。
- `history-map-geodata`：修正 `## 政权叠加` 判据（原措辞与 15 个既有页矛盾）。
- 未改动：21 个故事的任何数据、exporter 与校验器、site 代码。

### 10.4 已知残余风险

从 AGENTS.md 移走两条会报错的约束后，**只读 AGENTS、不读 skill 的 agent 不知道
这两个坑**。缓解：AGENTS 的 skill 索引表 + 「报错先查故障对照表」的显式指引。
这是一次用「少 10 行常驻上下文」换「依赖 skill 按需加载」的取舍。

### 10.5 下次改 skill 前先问的三个问题

1. 这条规则**违反时会有人报错吗**？会 → 写进故障对照表，不进 AGENTS。
2. 这个字段/小节**是不是已经有了唯一结构来源**？是 → 只留一处，其余写指针。
3. 我要写的是**"当前是什么"还是"怎么取"**？——写取值方法，永远不写当前值。
