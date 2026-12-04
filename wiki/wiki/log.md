---
type: log
id: wiki-log
title: Wiki Log
created: 2026-05-11
updated: 2026-05-19
review_status: human_reviewed
source_refs: []
---

# Wiki Log

## [2026-05-17] ingest | 前202-项羽乌江自刎

围绕“项羽乌江自刎”建立第一条真实故事包，补齐了：

- raw 正史摘录
- raw 史料提要
- raw 亲子讲述提纲
- raw 孩子口述
- canonical source pages
- event / map-layer / child-story / parent-note
- 导出 JSON

## [2026-05-17] product | 右侧解释面板改为内容驱动

站点右侧解释面板不再依赖前端手写文案，改为从 wiki 内容导出：

- `儿童讲述`
- `先看地图`
- `年度标签`
- `阅读抓手`
- `地图阅读步骤`
- `记忆锚点`
- `适合追问孩子的问题`

## [2026-05-19] cleanup | 从三国调试样例收束到真实故事包

删除了黄巾起义、董卓进京等调试样例及重复 markdown，保留项羽故事包作为当前唯一真实内容。

同步完成：

- 导出器从固定三故事改为只编译当前真实故事
- 站点同步脚本改为自动清旧产物、按目录读取导出 JSON
- schema、data contract、模板改为围绕 `story bundle` 组织


## [2026-05-19] ingest | 前202-项羽乌江自刎-史料提要

录入《前202-项羽乌江自刎-史料提要.md》作为故事包的核心来源层文件。

**新增内容：**
- 创建了史料提要页面，明确了双来源原则（儿童口述+正史校正）。
- 新增概念页：`无颜见江东父老`（解释项羽拒渡的心理动机）和 `正史校正`（定义史实修正方法论）。
- 新增实体页：`夏日绝句` 和 `垓下歌`（作为儿童记忆锚点）。

**更新内容：**
- 更新了 Wiki Index，将新增的诗词和概念页纳入索引结构。
- 强化了“口述转写校正”的具体案例（如“自假”->“自刎”）。

## [2026-05-20] curriculum | 上古到两汉骨架接入时间轴

把“小星星历史时间线”从原先的春秋起点，前推并扩展为“上古 -> 夏商周 -> 春秋 -> 战国 -> 秦 -> 楚汉 -> 西汉 -> 东汉”的故事骨架。

**新增内容：**
- 新建 `小星星历史故事顺序-236集骨架`，作为当前仓库内可维护的主顺序清单。
- 在时间线中补入上古、夏、商、西周、西汉、东汉等占位节点，继续采用“故事名优先”的写法。
- 保持 `planned` / `recorded` 机制不变，为后续按孩子真实讲述逐条点亮留出位置。

**说明：**
- 本轮没有额外新增完整故事包，所以仍只有 `项羽乌江自刎` 具备 `story_id`。
- 其余新增节点先作为骨架里程碑存在，等待后续录入口述与故事包。


---
type: log
id: changelog
title: Changelog
created: 2026-05-11
updated: 2026-05-19
tags: [meta]
related: []
sources: []
---

# Changelog

## [2026-05-19] ingest | 周亚夫治军
录入儿童口述源文件《周亚夫治军》。
- 创建源文件摘要页。
- 新建实体：汉文帝、周亚夫、汉景帝、匈奴、细柳。
- 新建概念：严明军纪、劳军。
- 更新索引和概览。

## [2026-09-29] curriculum | 魏晋南北朝文化骨架接入时间轴

把“小星星历史时间线”从东汉黄巾起义（184）向后延伸到隋统一（589），以文化故事与诗词为主线、最少政治锚点为辅，新增 16 个 `planned` 占位节点。

**新增内容：**
- 文化/诗词节点 10 个：江南可采莲、管宁割席、望梅止渴、观沧海、坦腹东床、雪夜访戴、咏雪之才、归园田居、木兰诗、敕勒歌。
- 时代框架节点 6 个：三国鼎立、三国归晋、衣冠南渡、淝水之战、孝文帝迁都洛阳、隋统一南北。
- `小星星历史故事顺序-236集骨架` 同步扩展：东汉段插入 `江南可采莲`，新增三国、两晋、南北朝、隋小节，条目顺延至 82。
- `小星星历史成长地图` 的“已点亮时代”追加 `魏晋南北朝` 占位。
- `queries/open-questions.md` 登记三个站点互动创意：诗词信标、名士图鉴、南渡迁徙路线动画。

**说明：**
- 本轮只做时间线骨架占位，全部节点保持 `planned`、无 `story_id`，未新建任何 markdown 文件。
- 未注册 `STORY_CONFIGS`，待某个故事（如咏雪之才、木兰诗）具备 raw source 与故事包四件套后再逐条点亮。

## [2026-11-27] ingest | 《史记·项羽本纪》乌江自刎摘录

- 新增 source 页：`sources/15-classical-texts--20-前202-项羽乌江自刎-史记项羽本纪摘录--1ar3tza.md`，登记四段关键句与可稳定支持的断言。
- 新增实体页：`entities/people/吕马童.md`（自刎见证者，待复核是否达建页阈值）。
- 新增概念页：`concepts/不肯过江东.md`、`concepts/正史与文学边界.md`。
- 关联既有故事包 `前202-项羽乌江自刎`，强化正史支点与正史/文学边界。

## [2026-11-27] ingest | 105 蔡伦造纸｜史料提要

- 新增 source 页：`sources/18-historical-digests--13-105-蔡伦造纸-史料提要--1dpny5u.md`
- 新增事件页：`entities/events/105-蔡伦造纸.md`（含「正史 / 文学 / 传说边界」，明确「改进非发明」）
- 新增人物页：`entities/people/蔡伦.md`
- 新增概念页：`concepts/蔡侯纸.md`、`concepts/造纸术改进.md`
- 状态说明：本故事包目前只到 Layer 1 / Layer 2，尚缺 `teaching-notes`、`kids-narration`、`classical-texts` 三类 raw 输入，以及 map-layer / child-story / parent-note 三件套、`STORY_CONFIGS` 注册与导出同步。时间线节点只能为 `planned`，不得点亮 `recorded`。
- 待核查：「蔡伦之前已有纸」的「改进说」前提缺独立史料；跨洲传播路线确定性低，地图须降级为示意。

## [2026-11-27] ingest | 190 管宁割席｜史料提要

- 新增 source 页：`sources/18-historical-digests--13-190-管宁割席-史料提要--1j66xhc.md`
- 新增事件页：`entities/events/190-管宁割席.md`
- 新增人物页：`entities/people/管宁.md`、`entities/people/华歆.md`
- 新增地点页：`entities/places/北海.md`（certainty: low）
- 更新概念页：`concepts/正史与文学边界.md`（追加“笔记小说 + 正史”案例）
- 说明：本故事包目前仅停留在 source 层，缺 raw 层 `classical-texts` 摘录与 `kids-narration`，未形成 story bundle 四件套，时间线节点应保持 `planned`，不得点亮为 `recorded`。

## [2026-11-27] ingest | 199 曹操煮酒论英雄｜史料提要

## [2026-11-27] ingest | 199 望梅止渴｜史料提要

录入 `historical-digests/199-望梅止渴-史料提要.md`，建立 canonical source 页 [[sources/18-historical-digests--13-199-望梅止渴-史料提要--19ue0l4]]，并创建事件页 [[entities/events/199-望梅止渴]]、地图计划 [[entities/map-layers/199-望梅止渴-地图计划]]、儿童故事 [[synthesis/child-stories/199-望梅止渴-age7]]、家长说明 [[synthesis/parent-notes/199-望梅止渴-家长说明]]，以及概念页 [[concepts/望梅止渴]]、人物页 [[entities/people/张绣]]、地点页 [[entities/places/宛城]]、文献页 [[entities/sources/世说新语]]。

关键边界：本典故出自《世说新语·假谲》，属笔记小说，非正史；年份取 199 年属编辑约定（另有 197 年说），地点取“宛城附近”为推断，certainty=medium。故事包尚未注册 `STORY_CONFIGS` 导出器，时间线节点应保持 `planned`。

## [2026-11-27] ingest | 199 杨修绝妙好辞｜史料提要

新增来源页 `sources/18-historical-digests--15-199-杨修绝妙好辞-史料提要--hyxao5.md`，并据其建立事件页 `entities/events/199-杨修绝妙好辞.md`、地图计划页 `entities/map-layers/199-杨修绝妙好辞-地图计划.md`（certainty: low）、儿童故事页 `synthesis/child-stories/199-杨修绝妙好辞-age7.md`、家长说明页 `synthesis/parent-notes/199-杨修绝妙好辞-家长说明.md`。新增概念页 `concepts/绝妙好辞.md`、`concepts/捷悟.md`，新增人物页 `entities/people/杨修.md`、地点页 `entities/places/上虞.md`。复用已有 `entities/people/曹操.md`、`entities/sources/世说新语.md`、`concepts/正史与文学边界.md`。本故事定性为笔记小说、传说附会，年份 199 为编排占位；raw 层 teaching-notes 与 kids-narration 尚待补齐，故事包暂不点亮 `recorded`。

## [2026-11-27] ingest | 200 名医张仲景｜史料提要

新增来源页 [[18-historical-digests--14-200-名医张仲景-史料提要--t6fypm]]，并据其建立故事包骨架：事件页 [[200-名医张仲景]]、地图计划 [[200-名医张仲景-地图计划]]、儿童故事 [[200-名医张仲景-age7]]、家长说明 [[200-名医张仲景-家长说明]]。

新增实体：[[张仲景]]、[[南阳]]、[[长沙]]（长沙标注为传说/存疑）。

新增概念：[[辨证论治]]、[[伤寒杂病论]]。

边界处理：来源自身标注“坐堂行医”为后世传说；本 wiki 额外标出“任长沙太守”这一前提同样存疑。事件页 `year` 记为“约200”，因来源未给生卒年与成书年。

当前完成层级：source 层 + story bundle 草稿。raw 层尚缺讲述提纲与孩子口述，导出器未注册，故事状态应保持 `planned`。