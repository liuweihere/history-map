---
name: history-export-verify
description: >-
  编译导出 history-map 知识库并验证网站呈现：运行 export:history /
  sync:data / npm test / build，对照故障表排障，浏览器验收新故事。
  在录入新故事（history-story-ingest）的最后一步被调用，或用户要求
  导出/同步/验证故事数据、排查导出报错时独立使用。
---

# 导出 · 同步 · 验收（工程师角色）

前置阅读：仓库根 `AGENTS.md`。exporter（`wiki/scripts/export-history-data.ts`）
是唯一编译入口：先全部编译+校验（staging 目录），全过才原子发布（锁 + 备份 +
回滚）。任何校验失败时旧产物原封不动。

## 命令序列（固定顺序，前一失败不进下一）

```bash
cd wiki && npm run export:history   # 1 编译+校验+发布（输出 "Exported N history story bundle(s) successfully."）
cd ../site && npm run sync:data     # 2 同步到 public/data/generated
cd site && npm test                 # 3 297+ 项测试全绿
cd site && npm run build            # 4 构建成功（退出 0）
```

## 校验门故障对照表（按报错速查）

| 报错/现象 | 根因 | 修复 |
|---|---|---|
| `Event page missing 结果/为什么重要/亲子问题/儿童讲述 section` | event 页缺必备小节 | 补对应 `## 小节`（内容非空） |
| `Map layer page missing <小节> content/list` | map-layer 页 17 小节或数据小节缺失 | 补对应小节 |
| `Map layer page missing 讲述脉络 list` | 讲述脉络写了纯文本 | 改回列表行 `标签｜句子`（全角竖线） |
| `Parent note page missing 适合追问孩子的问题 list` | parent-note 缺该小节 | 补 `## 适合追问孩子的问题` 列表 |
| `Scene marker place_id X is not listed in event places` | 标记与 event 页 places 不一致 | event `places:` 加该 id 或删标记 |
| `Scene geojson ... failed / must be a FeatureCollection` | ```json 块不合法 | 修 JSON（注意 [lng, lat] 顺序） |
| `Timeline is missing year <Y>` | event 主年份不在时间线 | 时间线补/改占位行年份（Step 2 本应预防） |
| `No file mapping configured for person/faction/place <id>` | 三张映射表漏登 | `PERSON_FILE_BY_ID`/`FACTION_FILE_BY_ID`/`PLACE_FILE_BY_ID` 补一行 |
| `Event/Child story/Parent note source_refs is missing canonical source page X` | 四件套 source_refs 未含全部 source 页 id | 对应页 frontmatter 补 id |
| `Map layer source_refs is missing required source page X` | requiredMapSourceIds 不在 map-layer source_refs | 同上 |
| `Event sources contains X, but no source page exposes it` | event `sources:` 路径未被任何 source 页声明 | 核对 source 页 `sources:` 数组 |
| `raw source: missing file ...` | source 页 sources 路径指空 | 核对 raw 文件实际路径 |
| `Child story/Parent note/Map layer event mismatch` | 四件套 frontmatter `event:` 不一致 | 统一为 event id |
| zod `Expected number, received string`（year 等） | frontmatter 值类型错 | year/lat/lng 等写裸数字不加引号 |
| 导出锁已存在（fail-closed） | `.export-lock` 残留 | 读锁内 ownerTag（pid/时间/staging 路径）：确认本机进程已死 + `06_Exports/json` 完整（必要时从同级 `export-backup-*` 恢复）后删锁重跑；**绝不自动删他人锁** |

## 测试注意

- `site npm test` 含 Puppeteer 浏览器测试。在受限沙箱里 Chrome 启动会假失败（`Failed to launch the browser process: Code: null`）——需在非沙箱终端跑，或视为环境问题而非代码回归。
- `basemap unavailable, fallback: Error: offline basemap` 是测试内置的离线降级路径日志，不是失败。

## 网站验收（数据侧终验）

site 是单页应用，无独立故事路由：

1. `npm run build && (npm start &)`，然后 `curl localhost:3000 | grep <故事名>`（SSG 阶段数据已注入 HTML）
2. 浏览器目视（**用新标签页**）：时间线节点出现且可点 → 点击后地图相机 fitBounds 落点 + DOM Marker 卡片（含副标题）+ 路线虚线渲染 + 右侧面板显示地图标题/图例/讲述脉络/记忆锚点/亲子追问
3. **勿在同一标签页反复导航数十次**：WebGL 上下文耗尽会让 map 静默失败（0 marker、load 不发），换新标签页即恢复——这是环境坑不是代码坑，勿重复排查
4. 验收后停掉 dev/start 服务

## 完成判据（全过才算"网站已更新"）

- [ ] `export:history` 输出 N+1 个 bundle（N = 录入前数量）
- [ ] `sync:data` 同步文件数增加（新 event_*.json + story-*.json + timeline-rail.json 更新）
- [ ] `npm test` 全绿
- [ ] `npm run build` 退出 0
- [ ] `curl | grep 故事名` 命中
- [ ] 浏览器：节点可点、故事可读、地图渲染（或明确报告降级原因）
- [ ] 打开新 `story-*.json`：`timeline.label/lesson` 与时间线行一致（同年多故事必查）；`narration_status` 与口述实际状态一致（真实转写/占位）
