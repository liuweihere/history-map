# 地图舞台三态流转收敛为纯内存舞台会话深模块

原**地图舞台**的三态（**探索态 / 故事态 / 足迹态**）状态与过渡逻辑分散在 `site/components/history-atlas-app.jsx`（两套 nonce ref）、`site/components/exploration-stage.jsx`（12 `useState` / 11 `useRef` / 10 `useEffect`、重复捕获探索现场以及 `useEffect` 导致的换人首帧 1 帧锁年残留）、`site/components/exploration-drawer.jsx`（26 个扁平 props、渲染期 `setState` 与兄弟交叉导入）以及 `site/components/footprint-journey-player.jsx`（`manualInterruptNonce` 与本地播放状态）。我们决定将其统一收拢进纯内存、零 React/DOM/MapLibre/定时器依赖的 **舞台会话** 深模块（`site/lib/stage-session.js`），并抽出共享的 `site/lib/poem-format.js` 斩断兄弟组件交叉导入。

- **Status**: accepted（2026-12-21）
- **Considered Options**:
  - 纯 2 入口 `useReducer` + 私有 `WeakMap` → 否决：把 19 种 action 字符串协议泄露给抽屉与播放器叶组件，顶栏**星槎**仍需向上穿透 `exploreIoRef`，且 `WeakMap` 对对象引用身份敏感（浅拷贝即抛错）。
  - 全量命令流 + `middleware` + 撤销/重做历史栈 + URL 编解码 + 自定义投影器 → 否决：当前没有第二调用方支撑这些扩展接缝，属于投机泛化，反而稀释 **depth**。
  - 保留 `ExplorationDrawer` 26 个扁平 props 或两段式 `ackRestore("camera" | "scroll")` → 否决：未收窄抽屉接缝，且在退出后抽屉收起时滚动确认令牌易悬空。
- **Consequences**:
  - 单一 `createStageSession(catalog, options)` 工厂提供 `useSyncExternalStore` 协议（`subscribe` / `getSnapshot` / `syncCatalog`）、预绑定语义方法以及引用稳定的窄动作袋（`drawerActions` / `playerActions` / `timelineActions`）；`ExplorationStage` 在未传入外置会话时自持同一模块，保留 UI 单测独立挂载能力。
  - `ExplorationStage` 经 `registerExploreReader` 注册实时相机与滚动读取回调，彻底消除 `restoreRequest`、`pendingPoem`、`playerInterruptNonce` / `manualInterruptNonce`、渲染期 `setState`、`footprintEntryRef` 与 `pendingFootprintFitRef`。
  - 副作用指令（`restoreCamera`、`restoreScroll`、`fitTrajectory`）改为带递增 `id` 的独立不可变令牌，经 `ackEffect(kind, id)` 幂等确认；`restoreScroll` 仅在恢复后 `drawerOpen === true` 时生成。
  - 同步闭环三项既有待办（换人首帧状态派生、时间轴读屏锁语参数化、`phaseInfoOpen` 进退态恢复与统一退出），并修复从**探索态**经**星槎**点「读」诗页时丢失探索现场的缺陷。
  - `ExplorationDrawer` 从 26 个扁平 props 收窄为 5 个分组参数（`drawer` / `actions` / `context` / `mapActions` / `bodyRef`），`FootprintJourneyPlayer` 收窄为 `player` / `actions`。
  - 状态机全部不变量可通过纯 Node `node:test` 在毫秒内直测，无需 JSDOM 或 esbuild。
