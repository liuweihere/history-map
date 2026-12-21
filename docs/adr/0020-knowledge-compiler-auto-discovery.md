# 知识编译器采用 frontmatter 自动发现取代静态注册表

原 `wiki/scripts/export-history-data.ts` 在源码中维护了超过千行的硬编码路径映射表（`PERSON_FILE_BY_ID`、`FACTION_FILE_BY_ID`、`PLACE_FILE_BY_ID`、`STORY_CONFIGS`），同时 `verify-story-export.mjs` 与 `verify-footprint-export.mjs` 各自重复了 Markdown/GFM 表格解析、`BBOX` 与**诗单**表头契约并以独立子进程被测试调用。我们决定将编译导出与产物校验收进同一个 **知识编译器** 深模块，并把 `story_id` 迁入锚点**事件**页 YAML frontmatter，实现全量自动发现、按作用域编译与进程内结构化校验。

- **Status**: accepted（2026-12-21）
- **Considered Options**:
  - 在 `wiki/wiki/synthesis/` 另建一份集中的 `story_id ↔ event_id` 索引表 → 否决：虽不再改 TypeScript 代码，但每次新增**故事包**仍需多维护一张集中表；按 `GLOSSARY.md`，**事件**本就是**故事包**的锚点。
  - 只做自动发现、保留两份独立校验 CLI 脚本 → 否决：重复的 Markdown/GFM 表格解析、`BBOX` 与 `POEM_CATALOG_HEADERS` 会继续漂移，**足迹**校验测试也仍需拷贝脚本起子进程。
  - 暴露可插拔 `ArtifactPipeline` 工厂与 dry-run `compile()` / `publish()` 双阶段接口 → 否决：当前只有站内内置产物、没有外部插件 `adapter`，过早暴露插件 `seam` 会降低 **depth**。
- **Consequences**:
  - 彻底删除 `PERSON/FACTION/PLACE_FILE_BY_ID` 与 `STORY_CONFIGS`；此后新增**故事包**只需创建内容页（并在**事件**页声明 `story_id`），无需改动编译器代码。
  - 原 `requiredMapSourceIds` 逐篇列表改为内置语义不变量：每个 `map_layer` 的 `source_refs` 必须至少引用本**故事包**的一篇非「儿童口述」L2 来源页。
  - `exportHistory` 支持 `scope: "all" | "stories" | "footprints"`，`outputDir` 默认随 `wikiRoot` 派生以防测试误写生产产物；`verifyFootprint` 省略人物参数时自动批量校验全部 `has_footprint=true` 诗人。
  - `wiki/scripts/export-history-data.ts`、`verify-story-export.mjs` 与 `verify-footprint-export.mjs` 退化为薄 CLI `adapter`，保持现有命令、退出码（`0/1/2`）与输出文案兼容。
