# 小星星历史地图馆（history-map）

面向 6–7 岁儿童的中国历史与古诗文时空漫游系统。以时间轴为**长河**、历史地理舆图为**河岸**、**星槎**为漫游载体，帮助孩子在亲子共读中建立「时间—空间—人物—朝代疆域—政权并立」的认知框架。

## 核心体验

全站共享唯一常驻的**地图舞台**，切换模式只替换图层与抽屉，不重建地图：

- **探索态**：沿底部时间轴拖动年份，浏览对应**参考阶段**的**朝代疆域**、政权**并立**格局、常驻八大文化**大区**底衬与长城/运河/丝路等历史**走廊**。
- **故事态**：点选时间轴已**点亮**的**里程碑**或抽屉卡片，锁定故事年份与地点，阅读儿童讲述、讲述脉络、小古文名句、**主轴原典**落款（`典出：《…》`）及家长折叠区的「正史与文学边界」。
- **足迹态**：搜索或点选**诗人**，在地图上播放一生按单年连线的迁移**足迹**（区分实心连线的**诗文站**/**骨架站**与低年份可信度的空心点），并在宣纸立轴或横排卷面诵读**诗页**与全量**诗单**。
- **星槎（乘槎手账）**：漂浮于时间轴左侧的日常进度入口，按**长河里程**（朝代覆盖度）以及**主题轴** × **形式轴** × **题材标签**检索全库内容，支持「**泊岸**（听完）→ **点亮星辰**（能自己讲出）」两段式本地进度记录。

## 仓库结构与单向数据流

本仓库为 `wiki/` + `site/` 双包 monorepo，严格执行单向编译管线——**内容只写进 `wiki/`，`site/` 只读消费生成产物**：

```text
wiki/raw/sources/        L1 原始素材（原典摘录、史事考要、共读笔记、儿童口述、来源总表）
  ↓
wiki/wiki/sources/       L2 来源考订页（每份素材一页，声明支撑的事实断言与史料性质）
  ↓
wiki/wiki/{entities,synthesis}/
                         L3 故事包（事件 + 地图计划 + 儿童故事 + 家长说明 + 实体 + 时间线里程碑）
                            或 诗页 + 人物页（诗目与系年 + 足迹站）
  ↓  npm --prefix wiki run export:history
wiki/06_Exports/json/    L4 机器校验后的导出 JSON（Zod schema 强约束，禁手改）
  ↓  npm --prefix site run sync:data
site/public/data/generated/
                         Next.js 15 静态导出站点（MapLibre GL）与 Capacitor iPad 应用只读消费
```

- [`wiki/`](file:///Users/mialiu/Documents/GitHub/history-map/wiki/README.md)：Markdown 知识库、Zod 导出编译器与严格完整性校验脚本。
- [`site/`](file:///Users/mialiu/Documents/GitHub/history-map/site/README.md)：Next.js 15（`output: "export"`）前端渲染引擎、MapLibre 地图舞台、测试套件与 iOS Capacitor 壳工程。

## 快速开始

环境要求：Node.js `>= 24`（见 [`.nvmrc`](file:///Users/mialiu/Documents/GitHub/history-map/.nvmrc)）。

```bash
# 1. 安装依赖
npm --prefix wiki install
npm --prefix site install

# 2. 编译知识库并同步到前端静态数据目录
npm --prefix wiki run export:history
npm --prefix site run sync:data

# 3. 启动本地开发预览（默认 http://localhost:3000）
npm --prefix site run dev
```

常用校验、测试与发布命令：

```bash
# 单条目严格完整性验收
npm --prefix wiki run verify:story -- <story_id> --strict
npm --prefix wiki run verify:footprint -- person_<拼音> --strict

# 全量测试与静态生产构建（产出 site/out/）
npm --prefix wiki test
npm --prefix site test
npm --prefix site run build

# 打包、签名并安装到已连接的 iPad 真机
npm --prefix site run ship-ipad
```

> `site/` 采用纯静态导出（`output: "export"`），生产产物位于 `site/out/`，可直接部署至任意静态托管服务或封装进 Capacitor iOS 容器，不使用 `next start` 服务端模式。

## 文档与开发治理

仓库全面采用领域模型与规格驱动的工作流（不再维护合订本式的 `PLAN.md`）：

| 文档位置 | 职责 |
|---|---|
| [`GLOSSARY.md`](file:///Users/mialiu/Documents/GitHub/history-map/GLOSSARY.md) | 领域统一语言与禁用词边界（产品、文档、代码共用同一套术语） |
| [`docs/adr/`](file:///Users/mialiu/Documents/GitHub/history-map/docs/adr) | 架构与领域不可逆决策记录（回答「为什么这么定」） |
| [`docs/specs/`](file:///Users/mialiu/Documents/GitHub/history-map/docs/specs) | 功能与批次规格说明书（回答「具体怎么做与怎么验收」） |
| [`docs/BACKLOG.md`](file:///Users/mialiu/Documents/GitHub/history-map/docs/BACKLOG.md) | 仓库唯一的未完成工作清单（只留待办与刻意不做项，做完即删） |
| [`AGENTS.md`](file:///Users/mialiu/Documents/GitHub/history-map/AGENTS.md) | AI 代理常驻硬约束与编号/命名取法入口 |
| [`.cursor/skills/`](file:///Users/mialiu/Documents/GitHub/history-map/.cursor/skills) | 故事录入、诗与足迹录入、历史地理考证、导出校验与 iPad 发布标准步骤 |

新需求按「`/grill-with-docs`（对齐边界与 ADR）→ `/prototype`（必要时做视觉/交互原型）→ `/to-spec` → `/to-tickets` → `/implement`」推进；日常新增**故事包**或**诗人**/**诗页**直接触发 `.cursor/skills/` 下对应技能闭环上线。
