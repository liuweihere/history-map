# CODING_STANDARDS · history-map 评审标准

本文件面向 `/code-review` 评审代理与维护者，**只收需要判断力、无法由自动检查替代的标准**。机械规则已下沉到脚本、Zod schema 与跨包测试，评审时直接信任门禁输出，不再人工重复扫描。

## 导航指针

- 领域术语与禁用词：[GLOSSARY.md](GLOSSARY.md)
- 架构与不可逆决策：[docs/adr/](docs/adr/)（新增或部分取代须双向标注 `Status`）
- 产品设计契约：[docs/specs/](docs/specs/) 与 [wiki/wiki/synthesis/data-contract.md](wiki/wiki/synthesis/data-contract.md)
- 唯一开放待办清单：[docs/BACKLOG.md](docs/BACKLOG.md)
- 自动检查入口：`npm run check`、`npm run check:drift`、`npm run test:wiki`、`npm run test:site`、`npm run build:site`

## 1. 仓库边界与内容单源

- **内容只进 `wiki/`**：故事、诗歌、人物、地点与先秦历史事件均在 `wiki/` 维护，经导出与 `sync:data` 流入 `site/public/data/generated/`。评审若发现 `site/` 硬编码具体史实、诗文或故事正文，判定为硬违规。
- **上游快照包只读**：`site/public/data/jiangshan/`（含 `milestones.geojson` 与 `manifest.json`）属上游 `jiangshan-map` 产物，本站补充数据只能另立文件并在适配器层合并，不得改写上游文件。
- **导出/同步白名单单源语义**：新增生成产物类型时，须同时维护 `wiki/scripts/export-lock.ts` 与 `site/scripts/sync-history-data.mjs`，并在 `site/test/cross-package-contract.test.mjs` 补齐正反例。`sync-history-data.mjs` 必须保持零本地相对 `import`（会被独立拷贝测试单文件运行）。

## 2. 史料诚实与领域语言

- **状态与可信度诚实**：未录真实儿童口述保持 `placeholder` 或 `unknown`；未读原图核对的诗页不得写「已逐字核对」；地点地望无定论时保留 `geometry: null` 或标明 `low`，禁止捏造精确坐标。
- **原典落款精确性**：`event` 与 `source` 页的 `source_refs` 只列直接记载本事迹的古代主轴原典（精确到篇名/门类）；现代共读读本与未载该事迹的背景正史放进家长说明，不混入前台 `典出：`。
- **术语一致性**：新写的界面文案、文档与测试名遵循 [GLOSSARY.md](GLOSSARY.md)，避用 `_Avoid_` 禁用词；历史表述贴合语境，不把「通道」与 **走廊** 混淆。

## 3. 模块设计与测试接缝

- **纯逻辑与 IO/UI 解耦**：解析、校验、合并、坐标换算与时间轴计算优先写成纯函数模块（如 `pre403-milestone-parser.mjs`、`dynasty-bands.js`、`jiangshan-data.js`、`stage-session.js`、`poem-format.js`），便于单测直接覆盖边界与失败路径。
- **测公有接缝，不测私有实现**：优先通过 `exportHistory`、`verifyStory`、`verifyFootprint`、`createStageSession`、`fetchMilestones`、`mergeMilestones`、`buildPre403MilestonesGeoJson` 等公有入口断言行为与失败文案；新增降级路径（如 404 与网络异常）须分别覆盖真实分支。
- **优雅降级 vs fail-closed**：`wiki/` 编译与发布事务严格 fail-closed（坏数据、非法 `review_status`、并发锁冲突均须硬失败）；`site/` 对可选补充层（如 `pre403-milestones.geojson`、`story-bridge.json`）允许缺失时退回上游基线。

## 4. 文档卫生

- **一份事实只存一处**：决策写 `docs/adr/`，设计写 `docs/specs/`，开放事项写 `docs/BACKLOG.md`，临时执行记录写 commit message。
- **ADR 双向标明状态**：新 ADR 部分或全部取代旧 ADR 时，须同步更新旧 ADR 的 `- **Status**:` 行指向新 ADR，避免评审代理与后续会话依据过期口径判断。
- **已机械化的规则不再手检**：`review_status` 闭集枚举、四字标签与地图注脚反引号校验、`PRE403_DYNASTY_RANGES` 跨包一致性均由自动测试/校验器执行；发现新的重复性机械违规时，优先下沉为校验规则而非追加本文件条目。
