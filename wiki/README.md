# wiki · 历史与诗文知识编译器

`wiki/` 是全站历史故事、诗文、人物足迹与地图场景数据的**唯一事实来源**。所有内容在此以结构化 Markdown 编写，经 TypeScript + Zod 编译器校验后导出为前端只读 JSON。

## 目录分层（L1 → L4）

```text
wiki/
├── raw/sources/                 # L1 原始素材（按 classical-texts / historical-digests / teaching-notes / kids-narration / source-registry 分目录）
├── wiki/
│   ├── sources/                 # L2 来源考订页（一素材一页，声明支撑断言与主轴原典/共读读本分层）
│   ├── entities/                # L3 实体页（人物、诗人、地点、势力、事件、诗页）
│   └── synthesis/               # L3 综合层（curriculum 时间线里程碑、story-plans、map-layers、parent-notes）
├── scripts/
│   ├── export-history-data.ts   # L3 → L4 导出编译器（含 .export-lock 并发锁与 Zod 契约校验）
│   ├── verify-story-export.mjs  # 故事包与前端同步一致性验收脚本
│   └── verify-footprint-export.mjs # 诗人与足迹严格验收脚本
├── test/                        # 导出器与语料契约测试（node:test）
└── 06_Exports/json/             # L4 编译产物（脚本生成，禁止手改）
```

底层知识分层原则见 [`purpose.md`](file:///Users/mialiu/Documents/GitHub/history-map/wiki/purpose.md)，frontmatter 字段定义见 [`schema.md`](file:///Users/mialiu/Documents/GitHub/history-map/wiki/schema.md)，领域术语以根目录 [`GLOSSARY.md`](file:///Users/mialiu/Documents/GitHub/history-map/GLOSSARY.md) 为准。

## 常用命令

在仓库根目录执行：

```bash
# 编译导出 wiki/06_Exports/json/
npm --prefix wiki run export:history

# 严格校验单个故事包（需先执行 site 的 sync:data）
npm --prefix wiki run verify:story -- <story_id> --strict

# 严格校验单个诗人及其足迹与诗单（需先执行 site 的 sync:data）
npm --prefix wiki run verify:footprint -- person_<拼音> --strict

# 运行全套编译器与数据契约测试
npm --prefix wiki test
```

## 内容录入入口

不要手写散装页面或直接修改 `06_Exports/json/`。录入与修订统一按技能步骤执行：

- 录入、修订或口述回填**故事包**：[`.cursor/skills/history-story-ingest/SKILL.md`](file:///Users/mialiu/Documents/GitHub/history-map/.cursor/skills/history-story-ingest/SKILL.md)
- 录入**诗人**、补录**诗页**、核对底本或构建**足迹**：[`.cursor/skills/history-poet-ingest/SKILL.md`](file:///Users/mialiu/Documents/GitHub/history-map/.cursor/skills/history-poet-ingest/SKILL.md)
- 考证古今坐标与配置场景地图数据：[`.cursor/skills/history-map-geodata/SKILL.md`](file:///Users/mialiu/Documents/GitHub/history-map/.cursor/skills/history-map-geodata/SKILL.md)
- 导出同步与故障排查：[`.cursor/skills/history-export-verify/SKILL.md`](file:///Users/mialiu/Documents/GitHub/history-map/.cursor/skills/history-export-verify/SKILL.md)
