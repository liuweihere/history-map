# skill 治理：AGENTS.md 为唯一权威，skill 只留步骤与指针

2026-12-04 录入 story_018–020 时，同一约束在 AGENTS.md 与三个 skill 间重复十处且口径分裂
（讲述脉络 5 行 vs 6–8 行），文档里的活计数器也算错（26 vs 21）。我们决定：AGENTS.md 是唯一
权威，只放「必须常驻、否则静默出错」的规则；违反会报错的规则进 skill 的故障对照表；skill 只留
步骤、语义、骨架和指针。判据：**违反会报错 → skill；静默出错 → AGENTS.md**。

## Considered Options

- 继续 AGENTS 与 skill 双写：被否，漂移已实际发生。
- 把术语表塞进 AGENTS：被否，AGENTS 会持续膨胀。

## 术语表例外

本 ADR 修订 PLAN §10.2 #6。原决策「不加术语表」的目标是避免 AGENTS 膨胀，而独立的
`GLOSSARY.md` 不占 AGENTS 常驻上下文；它收的是历史学习框架的领域语言（时间、空间、人物、
事件、地点、势力、朝代疆域、政权并立）与故事进程（故事包、讲述状态、点亮、上线、占位）。
因此：领域语言放根 `GLOSSARY.md`，AGENTS 只留指针。

## Consequences

只读 AGENTS 的 agent 不知道两个会报错的坑；缓解是 skill 索引表 +「报错先查故障对照表」。
