# BACKLOG · history-map 未完成项

本文件是仓库里**唯一**的开放工作清单。只记「还没做的事」与「刻意不做的事」，不记执行流水、不复述已完成的历史。

- 已完成的工作不在此归档，看 `git log` 与 `docs/specs/`。
- 每项一行：`- [ ] <一句话>` + 依据指针。关闭时直接删行，不划线保留（`git log` 就是删除记录）。
- 新设计写 `docs/specs/`，不可逆决策写 `docs/adr/`，不另建「计划 + 执行记录」文档（见 `docs/adr/0012-plan-md-retired.md`）。

状态标记：`ready` / `doing` / `blocked`。无标记即 `ready`。

---

## 1. 诗人与诗

契约：`docs/specs/0001-poet-footprint.md` §10、`docs/specs/0005-poet-batch-complete-75-80.md`；决策：`docs/adr/0003`–`0005`、`0009`–`0011`、`0014`–`0016`。

- [ ] **旧诗实体迁移**：`wiki/wiki/entities/垓下歌.md`、`wiki/wiki/entities/夏日绝句.md` 仍是旧 `type: entity`，不进诗页导出；迁移需走 `history-poet-ingest` 补齐考订与底本核对。
- [ ] **《黄鹤楼送孟浩然之广陵》系年复核**：727 / 728 / 730 三说并存，现按 `medium` 处理；若降为 `low`，该足迹站自动退为空心点且不参与连线。
- [ ] **词（宋词）正文契约**：长调断句与现行「一行一句、全角标点」校验冲突，收长调前须另定正文规则。
- [ ] **典故徽章显示成语名**：故事卡现只显示「✽ 典故」；若需展示具体成语名，须在故事源页增加显式字段（不可从 `year_tags` 自动推断）。
- [ ] **故事卡与诗卡的点击语义统一**：星槎内故事卡整卡轮转进度，诗卡卡体打开诗页、徽章轮转进度；统一需补「从星槎直达故事态」入口（见 `docs/adr/0015` Consequences）。
- **刻意不做**：同年多站 / 一站多诗（`docs/adr/0011`）；`洛阳` 与 `洛阳-东汉` 两张同坐标旧地点页合并（保持现状，不造第三页）。

## 2. 足迹与地图舞台

依据：`docs/specs/0001-poet-footprint.md` §4.7–§4.8。

- [ ] **`verify:footprint` 支持无参全量校验**：无参时遍历全部 `has_footprint=true` 的 `person_*.json`，替代当前 `exit 2`。
- [ ] **时间轴读屏锁语参数化**：`site/components/dynasty-timeline.jsx` 的 `aria-valuetext` 硬编码「故事发生的时间，已锁定」，足迹态锁年时需区分文案。
- [ ] **换人首帧状态派生**：`footprintStop` 在 `useEffect` 内更新，从锁年人物切到零站或低可信度人物时存在一帧残留，可改为按 `activePerson.stops[0]` 派生。

## 3. 故事与史料

- [ ] **`story_000` 口述回填与豁免清理**：`前202-项羽乌江自刎` 当前维持诚实的 `narration_status: "unknown"`（`verify-story-export.mjs` 暂保留定向豁免）；录得真实儿童口述后回填并移除豁免。
- [ ] **T22.1 知识编译器定名、ADR 0020 与 53 篇事件页 `story_id` 回填** `doing`（依据 `docs/adr/0020-knowledge-compiler-auto-discovery.md`）。
- [ ] **T22.2 知识编译器自动发现与作用域编译内核落地（移除千行静态注册表）**（blocked by T22.1）。
- [ ] **T22.3 故事与足迹校验并入深模块（进程内直调 + 无参全量足迹校验）**（blocked by T22.2）。
- [ ] **T22.4 知识编译器指引、模板与待办收口验收**（blocked by T22.3）。
- [ ] **同期同坐标相邻站的零长度线段拦截**：`buildFootprintRoute` 编译期未拦截相邻同坐标，导出端可与 `footprint-stops-contract` 对齐硬校验。
- [ ] **`writing_place.modern_location` 非空收紧**：确认全库地点页均有值后，将产物 schema 从 `z.string()` 收紧为 `z.string().min(1)`。
- [ ] **长跨度足迹连线的时间提示**：如 727→759 长跨度弧线上缺少中间年份提示。
- [ ] **多站足迹动画几何更新优化**：几十站规模时可用 `line-gradient` + `lineMetrics` 替代每帧 `setData` 重传顶点。
- [ ] **朝代说明浮层进退态恢复**：`phaseInfoOpen` 在进出故事态/足迹态时不恢复；`exitStory` 与 `exitFootprint` 可合并公共 `backToExplore`。

## 3. 故事与数据

依据：`docs/specs/0006-shishuo-xinyu-and-source-attribution.md`、`docs/specs/0007-shiji-foundation-and-pre403-timeline.md`、`docs/adr/0017-prose-classics-and-reading-editions.md`、`docs/adr/0018-pre-403-timeline-and-region-fallback.md`。

- [ ] **故事侧坐标范围前置编译断言**：`export-history-data.ts` 的经纬度范围断言目前只在足迹编译段生效，故事侧靠 `verify:story` 事后拦截，可提前至导出期。
- [ ] **旧故事脉络首行标签字数收敛**：`story_001`（蔡伦造纸）讲述脉络首行标签为 8 字（早于四字标签契约），修订该故事时一并收敛为四字。
- [ ] **`wiki/raw/sources/` 孤儿文件检测**：补自动扫描测试，检测未挂入 `wiki/wiki/sources/` 的原始素材文件。
- [ ] **儿童口述占位回填**：按 `narration_status: placeholder` 检索，随亲子共读进度逐步回填真实口述（见 `.cursor/skills/history-story-ingest/SKILL.md`）。

## 4. 平台与数据资产

- [ ] **历史水系与河湖图层**：接入古代水系与治所参考层（须与现代底图水系明确区分）。
- [ ] **时间轴键盘导航复测**：实测验证方向键切换年份与锁定态下的焦点行为。
- [ ] **iPad 真机常态化验收**：每次重大舞台交互变更后通过 `npm --prefix site run ship-ipad` 在真机核验触控与安全区。
- [ ] **上游历史地理数据许可复核**：对公开发布前复核 `site/public/data/jiangshan/` 的 `LICENSE` 与 `NOTICE` 署名合规性。
