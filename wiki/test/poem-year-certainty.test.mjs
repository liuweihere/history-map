// 数据契约（SPEC 0005「系年取值口径」，2026-12-13 用户确认，自 T19.5 起生效）：
// 年份的口气必须写在数据里，不能只写在录入者的脑子里。
//
// 新口径把系年分三档：high 坐实 / medium 通行说 / low 代表年。low 是**代表年**——
// 按作者活动期、生平阶段或朝代取一个年份用于时间轴定位，**不主张确曾作于此年**。
// 所以 low 行的「依据与异说」必须写明这个年份的口气与推定依据，不能只丢一个 low：
// 否则等于把代表年伪装成史实，比留空更糟（T19.7 还要据此把年份票与可信度同显）。
// T19.7（2026-12-13）已把全库 low 统一成「代表年」口径：旧写法「异说里择一说」也补上了
// 「代表年」三字，所以这里的正则收紧为「代表年 / 推定」——再说「异说」而不说这是代表年
// 的 low 行，等于把推定藏在异说后面。
//
// 条数一律从真实诗目页与诗页现取，不写死——每加一批诗，断言自动覆盖新数据。
// 钉住两条跨页不变量：
//   1. 标 low 的行必须在「依据与异说」里写明年份的口气（代表年 / 异说 / 无单一确年）；
//   2. 诗目表「依据与异说」声明的题材，必须与诗页 tags 里的题材逐词一致——
//      两边各说各话时导出与站点都不报错，筛「送别」就会漏掉写了送别的诗
//      （T19.0b 的题材判定口径此前只有人工核对）。

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const POEMS_DIR = path.join(REPO_ROOT, "wiki/wiki/entities/poems");
const SOURCES_DIR = path.join(REPO_ROOT, "wiki/wiki/sources");

// 题材闭集（SPEC 0005 / ADR 0016 Amendment）。
const THEME_TAGS = [
  "山水", "送别", "思乡", "边塞", "咏物", "田园",
  "怀古", "讽喻", "羁旅", "节日", "哲理", "爱国",
];

// low 年份只允许一种口气：这是**代表年**（T19.7 已把全库 85 行 low 统一到「代表年」，
// 「推定」作为同义措辞一并允许，免得换个说法就被判违规）。
const LOW_YEAR_BASIS = /代表年|推定/;

function parseFrontmatter(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return {};
  const fields = {};
match[1].split("\n").forEach((line) => {
    const field = line.match(/^([A-Za-z_]+):\s*(.*)$/);
    if (field) fields[field[1]] = field[2].trim();
  });
  return fields;
}

async function readPoemTags() {
  const names = (await readdir(POEMS_DIR)).filter((name) => name.endsWith(".md"));
  const tagsById = new Map();
  for (const name of names) {
    const fields = parseFrontmatter(await readFile(path.join(POEMS_DIR, name), "utf8"));
    if (fields.type !== "poem" || !fields.id) continue;
    const raw = (fields.tags ?? "").replace(/^\[|\]$/g, "");
    tagsById.set(
      fields.id,
      new Set(raw.split(",").map((tag) => tag.trim()).filter(Boolean)),
    );
  }
  return tagsById;
}

async function readCatalogRows() {
  const names = (await readdir(SOURCES_DIR)).filter((name) => name.endsWith("-诗目与系年.md"));
  const rows = [];
  for (const name of names) {
    const lines = (await readFile(path.join(SOURCES_DIR, name), "utf8"))
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("|"));
    if (lines.length < 2) continue;
    const header = lines[0].split("|").slice(1, -1).map((cell) => cell.trim());
    for (const line of lines.slice(2)) {
      const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
      if (cells.length !== header.length) continue;
      rows.push({
        ...Object.fromEntries(header.map((key, index) => [key, cells[index]])),
        file: name,
      });
    }
  }
  return rows;
}

// 「依据与异说」里的题材声明：写作「题材：送别、咏物——…」或「题材留空：…」。
// 取词到破折号或括注为止，容忍「题材留空」与「题材：留空」两种写法。
function declaredThemes(evidence) {
  const index = evidence.indexOf("题材");
  if (index < 0) return null;
  let rest = evidence.slice(index + "题材".length);
  rest = rest.replace(/^[：:是判定的\s]*/, "");
  rest = rest.split(/——|（|\(/)[0];
  if (rest.startsWith("留空")) return new Set();
  return new Set(
    rest.split(/[、,，/]/).map((token) => token.trim()).filter((token) => THEME_TAGS.includes(token)),
  );
}

test("标 low 的年份必须在「依据与异说」里写明它是代表年还是异说", async () => {
  const rows = await readCatalogRows();
  const offenders = [];
  for (const row of rows) {
    if (row.poem_id === "—" || !row.poem_id) continue;
    if ((row["年份可信度"] ?? "").trim() !== "low") continue;
    const evidence = row["依据与异说"] ?? "";
    if (!LOW_YEAR_BASIS.test(evidence)) {
      offenders.push(
        row.file + " / " + row.poem_id + "（" + row["年份"] + " 年，low）：依据列只说 low，没有说明年份的口气",
      );
    }
  }
  assert.deepEqual(
    offenders,
    [],
    "low 的年份必须写明口气（代表年 / 异说 / 无单一确年），否则等同于把推定当成史实：\n" +
      offenders.join("\n"),
  );
});

test("诗目表声明的题材与诗页 tags 逐词一致", async () => {
  const [rows, tagsById] = await Promise.all([readCatalogRows(), readPoemTags()]);
  const problems = [];
  for (const row of rows) {
    const poemId = row.poem_id;
    if (!poemId || poemId === "—") continue;
    const declared = declaredThemes(row["依据与异说"] ?? "");
    if (declared === null) {
      problems.push(row.file + " / " + poemId + "：依据列没有题材判定（判不清也要写明留空理由）");
      continue;
    }
    const tags = tagsById.get(poemId);
    if (!tags) {
      problems.push(row.file + " / " + poemId + "：找不到诗页");
      continue;
    }
    const actual = new Set([...tags].filter((tag) => THEME_TAGS.includes(tag)));
    const same = declared.size === actual.size && [...declared].every((tag) => actual.has(tag));
    if (!same) {
      problems.push(
        row.file + " / " + poemId + "：依据列写 [" + ([...declared].join("、") || "（留空）") + "]，" +
          "诗页 tags 是 [" + ([...actual].join("、") || "（无题材）") + "]",
      );
    }
  }
  assert.deepEqual(problems, [], problems.join("；\n"));
});
