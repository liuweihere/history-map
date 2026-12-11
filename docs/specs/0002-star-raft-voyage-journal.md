# Spec 0002: 「星槎」漫游与乘槎手账（天河星图卷）

- **依据**：[ADR 0013](file:///Users/mialiu/Documents/GitHub/history-map/docs/adr/0013-star-raft-roaming-model.md)、[GLOSSARY.md](file:///Users/mialiu/Documents/GitHub/history-map/GLOSSARY.md)
- **原型定型**：`Variant A（天河星图卷）`

## 1. 目标与非目标

### 目标
1. **泛舟天河（唯一入口）**：在时间轴长河上放置漂浮的「星槎」入口，随当前浏览状态呈现，实时显示「泊岸数 / 点亮星辰数」。
2. **乘槎手账（天河星图卷）**：点击星槎展开底部半透明夜空星图浮层，不离开当前地图与长河：
   - **长河里程**：按朝代横向展示故事覆盖度（未涉足暗色、已泊岸微光、已点亮星辰金标）。
   - **星宿图谱**：按 5 个儿童可感知维度（人物、山河/都城、器物/发明、制度/战事、诗文/典故）筛选与统计。
3. **两段式进度持久化**：故事状态支持 `none`（未涉足）→ `docked`（泊岸·听过）→ `lit`（点亮星辰·能讲出来），持久化到浏览器 `localStorage`。

### 非目标（本期不做）
- 首次使用的「解缆登舟」启航页（留作后期）。
- 账号体系与多端云同步（留作后期）。
- 修改 `wiki/` 导出结构（本期主题维度先在 `site/` 侧基于故事标题/摘要/标签聚合，不改动 `wiki/` 导出管线）。

## 2. 数据模型与存储

- **Storage Key**：`history_map_voyage_v1`
- **数据结构**：
  ```ts
  type VoyageStatus = "none" | "docked" | "lit";
  type VoyageProgressMap = Record<string, VoyageStatus>; // key = storyId / entry.id
  ```
- **主题聚合（`CONSTELLATION_THEMES`）**：
  - `person`（人物）、`geography`（山河/都城）、`artifact`（器物/发明）、`institution`（制度/战事）、`literature`（诗文/典故）。
  - 优先读取 `entry.tags`，无显式匹配时按标题/摘要关键词规则归类，兜底均分，确保 5 个星宿都有归属。

## 3. 验收标准

1. 首页时间轴上仅存在「星槎」这一个漫游入口，无多余顶部按钮。
2. 点击「星槎」展开/收起「天河星图卷」浮层，背景地图与长河仍可感知。
3. 点击手账内任意故事可在 `未涉足 → 泊岸微光 → 点亮星辰` 间循环切换，刷新页面后状态从 `localStorage` 正确恢复。
4. 清理原型代码（移除 `site/components/prototype/` 与 `site/app/page.jsx` 中的 `?variant=` 分支）。
5. `cd site && npm test` 与 `cd site && npm run build` 全部通过。

## 4. 拆解工单（Tracer-Bullet Tickets）

1. **T1 · 漫游状态与主题聚合模块**（无前置依赖）
   - 新增 `site/lib/voyage-progress.js`：封装 `localStorage` 读写、`nextVoyageStatus` 状态流转、`inferConstellationTheme` 与 `summarizeVoyage`（朝代里程 + 五维星宿统计）。
   - 新增单元测试 `site/test/voyage-progress.test.mjs`。
2. **T2 · 星槎入口与天河星图卷组件**（依赖 T1）
   - 新增 `site/components/star-raft-journal.jsx`：实现时间轴「星槎」入口按钮 + 「天河星图卷」半透明浮层（长河里程 + 星宿图谱 + 两段式切换）。
3. **T3 · 接入首页并清理原型**（依赖 T2）
   - 在 `site/components/history-atlas-app.jsx`（或 `site/app/page.jsx`）正式挂载 `StarRaftJournal`。
   - 移除 `site/components/prototype/` 及 `page.jsx` 的 `?variant=` 原型代码，运行 `npm test` 与 `npm run build` 验收。
