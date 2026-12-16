---
name: history-poet-ingest
description: 诗人录入与诗页补录：底本读图核对、生平与诗目系年考订、A/B 档人物页与足迹站、诗页生成及 verify:footprint 验收。
---

# 诗人录入与诗页补录管线（Poet & Poem Ingest）

前置必读：`AGENTS.md`（常驻硬约束、命名口径与门禁节奏）与 `GLOSSARY.md`。
关联指针：页面骨架查同目录 [`TEMPLATES.md`](TEMPLATES.md)；报错速查同目录 [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md)；地点坐标考证查 `.cursor/skills/history-map-geodata/SKILL.md`；沙箱与导出锁处理查 `.cursor/skills/history-export-verify/SKILL.md`。

## 入口分流与诗人分档

检查 `wiki/wiki/entities/people/<姓名>.md` 决定入口：

- **入口 A · 诗人录入**（文件不存在）：建 L1/L2 `生平考订` + `诗目与系年` + 人物页 + 诗页集 + 写作地地点页。
- **入口 B · 诗页补录**（已是含 `poem_ids` 的诗人页）：建新诗页、在 `诗目与系年` 追加行、更新人物页 `poem_ids` 与 `related`（逐首同序），符合建站条件时按年份升序更新 `## 足迹`。
- **故事人物扩建为诗人**（文件已存在但尚无 `poem_ids`，如曹植、陶渊明）：在同一人物页无损增补 `poem_ids`、`lifespan`、`dynasty_label`、`source_refs`（加入 `_life_chronology` 与 `_poem_catalog`）及 `related`，保留原有 `events` 与故事内容不建第二份人物页。

**诗人 A / B 分档（`SPEC 0005` 契约）**：
- **A 档（建 `## 足迹`，至少 2 站）**：诗数 ≥3，或诗数 ≥2 且生平有明确可辩护迁徙；可搭配 **1–3 个骨架站**（出生、入京、贬谪、终老，`一句` 用 6–7 岁听得懂的口语，不堆砌生僻官名，ADR 0005）。
- **B 档（零站，不写 `## 足迹`）**：名下仅 1 首诗（必为 B 档，孤点不成线），或无可辩护的两处写作地；只入 `poem_ids` 走零站整单渲染，分档理由写进诗目页。

## Step 0 · 查重盘点

```bash
ls wiki/wiki/entities/people/<姓名>.md 2>/dev/null
grep -rn "poem_<诗题拼音>" wiki/wiki/entities/poems/
ls wiki/wiki/entities/poems/ | grep "<诗题>"          # 跨作者同题须写 <诗题>（<作者>）.md
ls wiki/wiki/entities/places/                         # 一地名一页，复用优先
```

**完成判据**：入口（A / B / 扩建）与 A/B 档已定；新诗 ID、文件名及复用/新建地点清单无冲突。

## Step 1 · 底本读图核对与系年/题材考订

1. **底本读图逐字核对（ADR 0001）**：
   `75+80` 扫描 PDF（`wiki/raw/sources/classical-texts/`）无文字层，OCR 仅限建立页码索引，**正文与印刷页码必须用 PyMuPDF 渲染原图（保存至 `/tmp`）逐字读图核对**：

```bash
python3 -c 'import fitz, glob; doc = fitz.open(glob.glob("wiki/raw/sources/classical-texts/*75+80*.pdf")[0]); doc[<pdf_page_0based>].get_pixmap(dpi=150).save("/tmp/poem_page.png")'
```

   - 底本用字与现行统编课本不同时取课本用字，异文记入诗目页 `## 存疑`。
   - **`base_text` 合法形态**：
     - 底本内已核：`75+80 汇编 p.<印刷页>（部编版<X年级X册> | 必背 75 首，底本未标册次 | 75+80 拓展篇目），已逐字核对 YYYY-MM-DD`（序号 ≤75 禁标「拓展篇目」；初中统编篇目照填册次）。
     - 底本外：`非 75+80 底本，正文据《<原典>》卷<X>，待逐字核对`（禁写「已逐字核对」）。

2. **系年取值口径（`SPEC 0005` / `T19.7`：能考就考，考不动取代表年，不留空）**：
   - `high`：史传、年谱、诗内自证交叉坐实。
   - `medium`：通行系年有主流说或底本编者旁证（须注明底本印刷页码），尚存异说。
   - `low`：无法坐实单年时，按 `生平考订` 的「分期与代表年」取整数**代表年**（非个人署名民歌取朝代采集/歌咏代表年），并在「依据与异说」写明 `代表年 X（推定依据），不主张确作于此年`。
   - **写作地 vs 诗中地名**：只取写诗时诗人**实际所在**的**写作地**（ADR 0004）；遥望、追忆或送别去向为**诗中地名**，不立为写作地（无据则写 `写作地待考` + `place_id` 填 `—`）。

3. **标签与题材判定（ADR 0015 / 0016）**：
   - 诗页 `tags` 必含 `诗文`；**主题标签**（`人物` / `山河/都城` / `器物/发明` / `制度/战事`）与**题材标签**（`山水` / `送别` / `思乡` / `边塞` / `咏物` / `田园` / `怀古` / `讽喻` / `羁旅` / `节日` / `哲理` / `爱国`）按诗的主体判定，判不清即留空并在诗目表依据列写明原因，禁硬塞；诗页 tags 须与诗目表题材声明逐词一致。

**完成判据**：每首诗的正文、`base_text`、整数年份与可信度、写作地与 `place_id`、标签及依据均已核定。

## Step 2–4 · 落盘分层页、诗页、地点页与人物足迹

全部结构照抄 [`TEMPLATES.md`](TEMPLATES.md)（YAML frontmatter 禁写 `#` 注释）：

1. **L1/L2 人物分层页**：每位录诗人物（含 B 档零站）必有 `诗目与系年` 8 列表（系年唯一权威，`足迹=不进` 行同样回填诗产物 `writing_year` 与 `writing_place`；按年份升序排列，空缺格写全角 `—`）。
2. **诗页与地点页**：诗页正文仅含 `# <诗题>` 与 `## 原文`（一行一句，句末全角标点 `，。？！`）；诗目表中所有非 `—` 的 `place_id` 必须在 `entities/places/` 存在且 `place_id` 指向的地点页名称与「写作时地」列一致，站点地点可信度不得高于地点页 `certainty`。
3. **人物页与 `## 足迹` 准入不变量（A 档）**：
   - 年份严格升序且**不重复**（同年第二首标 `不进` 留诗单，ADR 0011）。
   - **相邻两站 `place_id` 不得相同**（同一次同城停留合并留一站，被异地站隔开的重访可再立站，ADR 0014）。
   - `年份可信度` 为 `low` 的站导出自动设 `connects=false`（空心点、不连实线、不锁年）；`地点可信度` 为 `low` 时 `写作地` 列须冠以「大致」。
   - 人物页 `related` 与 `poem_ids` 逐首同序，`keywords` 非空，`source_refs` 含本人 `poem_catalog`。

**完成判据**：人物页、诗页、地点页与诗目表双向逐项对齐。

## Step 5 · 单轮导出、同步与严格验收

诗不占时间线里程碑（ADR 0003），跑单轮导出（连跑两次验证零 diff 幂等）：

```bash
npm --prefix wiki run export:history
npm --prefix site run sync:data
npm --prefix wiki run verify:footprint -- person_<拼音> --strict
```

按 `AGENTS.md` 门禁节奏执行 `wiki test` / `site test` / `site build`（多批串行时全量门禁只在收尾批跑唯一一次），遇错查 [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md)，收工输出三行硬指标。
