# BACKLOG · history-map 未完成项

本文件是仓库里**唯一**的开放工作清单。只记「还没做的事」与「刻意不做的事」，不记执行流水、不复述已完成的历史。

- 已完成的工作不在此归档，看 `git log` 与 `docs/specs/`。
- 每项一行：`- [ ] <一句话>` + 依据指针。能落到具体文档的，写指针而不是复述（复述必然漂移）。
- 关闭时直接删行，不划线保留（`git log` 就是删除记录）。
- 新设计写 `docs/specs/`，不可逆决策写 `docs/adr/`，**不要**再建第二份「计划 + 执行记录」文档（见 ADR 0012）。

状态标记：`ready` / `doing` / `blocked`。无标记即 `ready`。

---

## 1. 诗人与诗（当前主线）

契约：`docs/specs/0001-poet-footprint.md` §10；决策：`docs/adr/0009`–`0011`。

**主线原则**：每条票据都是一条可独立验收的纵切，交付「用户能看到的行为」，不是「某一层改完了」。

---

### T10 · 诗 id 带作者（预重构，必须最先）

**交付**：三首李白诗改成 `poem_<诗题拼音>_li_bai` 形式；导出、同步、验收全绿，既有足迹数据一字不变。

**Blocked by**：无，可立即开始。

**Status**：ready

- [ ] 三个诗页 frontmatter `id` 改为 `poem_emei_shan_yue_ge_li_bai` / `poem_huang_he_lou_song_meng_haoran_li_bai` / `poem_zao_fa_baidicheng_li_bai`
- [ ] `李白.md` 的 `poem_ids` 与「## 足迹」三行的 `诗` 列同步改名
- [ ] wiki 与 site 两侧测试断言、spec §3.1/§3.2 示例同步改名
- [ ] `npm run export:history` → `sync:data` → `verify:footprint person_li_bai --strict` → PASS
- [ ] `site npm test` 全绿

依据：ADR 0010、spec §10.4。

---

### T11 · 补一首不上地图的诗，并让它看得见

**交付**：李白名下新增《静夜思》，它在浏览器里可读，但地图上没有任何点——证明「补诗但不进足迹」这条路端到端能走通。

**Blocked by**：T10。

**Status**：blocked

- [ ] 新增诗页 `entities/poems/静夜思.md`，`base_text` 写明底本与核对状态，`## 原文` 四行
- [ ] 新增李白的《诗目与系年》来源页（`source_li_bai_poem_catalog` + 对应 raw），补齐 T1 遗漏的入口 A 分层
- [ ] 诗目表为四首诗各留一行，《静夜思》标「不进 / 写作地待考」，其余三首标「进」
- [ ] `李白.md` 的 `poem_ids` 追加 `poem_jing_ye_si_li_bai`
- [ ] 抽屉诗单底部出现「其他诗 · 1 首」，展开可见《静夜思》，点击打开诗页
- [ ] 计数为 0 时不渲染该分区；零站人物的整单视图不重复出现两个分区
- [ ] 组件测试：有未引用诗 / 无未引用诗 / 零站人物三种情况
- [ ] 导出 → 同步 → `verify:footprint person_li_bai --strict` → PASS

依据：ADR 0011（同年同地只进诗单）、spec §10.7。

> 为何顺带补李白的分层页：目录扫描只认 `entities/people/*.md` 与 `entities/poems/*.md`，来源页不影响导出；但 T12 的机检要有对象，否则只能对着 fixture 写校验器。

---

### T12 · 诗目与系年单向机检

**交付**：诗目表与 `poem_ids` 一旦漂移，`verify:footprint` 直接 FAIL，而不是等人肉发现。

**Blocked by**：T11。

**Status**：blocked

- [ ] `verify-footprint-export.mjs` 新增第 9 项：由 `person.name` 定位人物页与诗目页
- [ ] FAIL：`poem_ids` 中某诗不在诗目表 `poem_id` 列
- [ ] FAIL：`poem_ids` 中某诗在诗目表被标 `待考`
- [ ] FAIL：诗目表解析失败，或表头不是那 8 列
- [ ] WARN：诗目表有 `poem_id` 但不在 `poem_ids`；人物页有站点但找不到诗目页
- [ ] 回归用例覆盖上述四类，且用李白真实数据跑一遍 PASS
- [ ] `wiki test` 全绿

依据：spec §10.9。

---

### T13 · 王安石（入口 A 全链路）

**交付**：一位诗人从零到地图——搜索框查得到、地图画得出足迹、点站能读诗。

**Blocked by**：T12。

**Status**：blocked

- [ ] 两份 raw（生平考订、诗目与系年）+ 两份 source 页，id 为 `source_wang_an_shi_life_chronology` / `source_wang_an_shi_poem_catalog`
- [ ] 人物页 `entities/people/王安石.md`：`lifespan`、`dynasty_label`、`aliases`、`poem_ids`、`## 足迹`
- [ ] 诗页 N 首（PDF 底本逐字核对，或标「待核对」）
- [ ] 写作地地点页（复用优先，一地名一页，**不建** `X-朝代` 后缀页）
- [ ] 每首诗的年份与写作地各自考订；拿不准的标 `low` 或只进诗单，不硬凑站点
- [ ] 导出 → 同步 → `verify:footprint person_wang_an_shi --strict` → PASS
- [ ] 浏览器：输入「王安石」命中、进足迹态锁年、路线渲染、点站读诗、退出恢复

依据：spec §10.1–§10.6。**不要**在票据内假定写作地；《元日》这类系年有争议的必须先考订再落站。

---

### T14 · skill 与索引

**交付**：下一个 agent 能照着做，而不需要重读这份 backlog。

**Blocked by**：T13。

**Status**：blocked

- [ ] 新建 `.cursor/skills/history-poet-ingest/SKILL.md`：两个入口（诗人录入 / 诗作补录）、判断条件、产物清单、验收命令
- [ ] AGENTS.md：skill 索引表加一行；来源 id 口径加 `_life_chronology` / `_poem_catalog`；硬约束补「诗 id 带作者」
- [ ] skill 只写 T10–T13 已跑通的步骤，不写计划
- [ ] 删除本文件 T10–T13 的已完成行

依据：spec §10、ADR 0012「一份内容只存一处」。

---

### T15 · 底本逐字核对（并行轨道，不阻塞代码）

**交付**：已录入诗的正文能说清「据哪一版、对过没有」，而不是全部停在「待核对」。

**Blocked by**：无（可与主线并行）。

**Status**：ready

- [ ] 底本 PDF 是扫描图：337 页、每页一张图、0 字体、0 文本块，**无法用脚本抽文**；选 OCR 或人工读图
- [ ] 先核对已存在的 4 首（峨眉山月歌 / 黄鹤楼送孟浩然之广陵 / 早发白帝城 / 静夜思）
- [ ] `base_text` 改为「75+80 汇编 p.N（部编版X年级X册），已逐字核对 YYYY-MM-DD」
- [ ] PDF 文件名规范为 `小学生必背古诗词75+80首-底本.pdf`（现名带下载站后缀）
- [ ] 58 MB 二进制是否入库单独决定（仓库当前未跟踪）

依据：ADR 0001、spec §6.2、§10.4。

---

### 相关未决事项（非票）

- [ ] **旧诗实体迁移**：`entities/垓下歌.md`、`entities/夏日绝句.md` 仍是 `type: entity`，不进导出。迁移需先有诗人页与写作地考订，属入口 A。
- [ ] **黄鹤楼送孟浩然之广陵系年**（727/728/730 三说）已按 `medium` 处理；若考订降到 `low`，该站自动退出连线，无需改算法。
- [ ] **词（宋词）正文契约**：长调断句与「一行一句、全角标点」冲突，需另定正文规则才能收宋词。
- [ ] **同年多站 / 一站多诗**：已明确拒绝（ADR 0011、spec §10.11）。仅在需求变化时重开 ADR，不在导出器打特例。
- [ ] **`洛阳` / `洛阳-东汉` 合并**：两页同坐标的历史遗留。不迁移、不开先例、不造第三页。

## 2. 足迹与地图舞台

依据：`docs/specs/0001-poet-footprint.md` §4.7.2、§4.8。

- [ ] **`verify:footprint` 支持无参跑全部**：现在无参打印用法并 `exit 2`。改为遍历 `person_*.json` 中 `has_footprint=true` 的人物。
- [ ] **读屏锁语**：`dynasty-timeline.jsx` 的 `aria-valuetext` 仍写「（故事发生的时间，已锁定）」，足迹锁年时会误念。参数化。
- [ ] **首帧一帧未锁年**：`footprintStop` 在 effect 内 `setState`，换人 A(锁)→B(零站/低信) 时会沿用一帧 A 的 stop。可把初值派生为 `activePerson.stops[0]`。
- [ ] **进图早于地图就绪**：首帧 `focusPlaces` 在地图 API 未就绪时是 no-op 且不重试。
- [ ] **同期同坐标相邻站的零长度线段**：`buildFootprintRoute` 不校验两站坐标相同，会产出退化折线（动画端已跳过，导出端仍产出）。
- [ ] **`writing_place.modern_location` 允许空串**：产物 schema 是 `z.string()`，可收紧为 `min(1)`（需先确认现有地点页全部有值）。
- [ ] **长途人物的年份珠子**：727→759 这类长跨度线上无时间提示，需在腿内插点（新增几何）。
- [ ] **每帧重传整段 GeoJSON**：`setData` 每次重建全部已走顶点；几十站时可改 `line-gradient` + `lineMetrics`。
- [ ] **换人/重播策略**：每次进足迹态都重播；是否需要「再次点击当前人物重播」未定。
- [ ] **`phaseInfoOpen` 进/退不恢复**（pre-existing，进故事已有）；`exitStory`/`exitFootprint` 可抽公共 `backToExplore`。

## 3. 故事与数据

- [ ] **story 侧坐标范围只在验收期**：exporter 的 18–54 / 73–135 断言只在足迹编译段（`export-history-data.ts:2400`），故事地图数据靠 `verify-story-export.mjs` 的 `BBOX` 事后检查——写反坐标能导出成功。可加编译期前置 lint。
- [ ] **raw 目录自动发现**：新增 raw 仍靠人工路径约定，无自动发现/孤儿检测。
- [ ] **旧口述占位回填**：真实讲述回填属长期任务，按 `narration_status=placeholder` 检索推进。

## 4. 平台与数据资产（原 PLAN.md V2/V3/§7A 残留）

- [ ] **历史水系与河湖数据**：V3 明确「留待后续专项」，未进入本轮数据包（`region`、`settlements`、`prefecture` 同样未接入）。
- [ ] **社区适配器与部署 Phase 1–5**：仅 Phase 0 讨论过，未见落地记录；上游 `jiangshan-map` 复用与许可需先评估。
- [ ] **iPad 实机验收 + 许可审核**：多次记为「人工关卡」，从未完成。
- [ ] **时间轴键盘导航**：原记录指出「键盘卡住尚未修复」「时间线原始顺序不完全按年份排序」。需重新实测确认是否仍存在。
- [ ] **社区/上游数据的许可与署名**：`site/public/data/jiangshan/` 带 LICENSE/NOTICE，发布形态仍需法务级复核。

## 5. 已退役文档

- **`PLAN.md`（已删除 2026-12-10）**：125 KB 的「计划 + 执行流水」合订本，含 §1–§8 地图视觉迭代记录、V2/V3 设计、§7A 统一地图舞台、§9 ingest 管线立项、§10 skill 治理。删除理由见 `docs/adr/0012`。
  - 归档位置：git 历史（删除前最后提交可用 `git log --diff-filter=D -1 -- PLAN.md` 查）。
  - 内容去向：可直接操作的契约 → 三个 skill；不可逆决策 → `docs/adr/`；未完成项 → 本文件；实现现状 → 代码与 `docs/specs/`。
  - 同时废除「除 PLAN.md 外禁新建 markdown」的旧规则（ADR 0012）。
- `AGENTS.md` 里指向 `PLAN.md §10` 的指针已改为指向 ADR 0012 与本文件。
