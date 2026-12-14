#!/usr/bin/env node
/**
 * verify-footprint-export.mjs · 人物足迹「Web 数据完整性」验收器（spec 0001 §5.1）
 *
 * 用法：
 *   cd wiki && npm run verify:footprint -- person_li_bai
 *   cd wiki && npm run verify:footprint -- person_li_bai --strict
 *   cd wiki && node scripts/verify-footprint-export.mjs li_bai        # 可省略 person_ 前缀
 *
 * 职责边界：exporter（export-history-data.ts）负责「结构合法性」（frontmatter /
 * 表格 / 年份 / 坐标越界 / id 字符集）；本脚本负责「喂给地图与抽屉的字段是否
 * 真的齐全且自洽」——即渲染器实际读取的 search_keys / stops / poem / route，
 * 以及导出产物与 site/public/data/generated 同步副本是否逐字节一致。
 *
 * 逐条对应 §5.1 与 §10.9 的九项校验：
 *   1 人物产物存在 · search_keys 非空且首项 === name
 *   2 每个 stop 的 place 坐标在 18≤lat≤54 / 73≤lng≤135
 *   3 每个诗文站的 poem_*.json 存在且 author_id === person_id
 *   4 每个诗 lines 非空、无空行、末字带全角标点；base_text 写明底本与核对状态，且
 *     底本外（「非 75+80 底本」）只能写「待逐字核对」，底本内写「已逐字核对」必须带印刷页码 p.N
 *   5 connects=false 的站不出现在 route 任何坐标对里（逐坐标数值比对，MultiLineString 摊平）
 *   6 route 全部 geometry 必须是 MultiLineString（无 Polygon、无裸 LineString）
 *   7 相邻 solid 段的两端站点在 stops 中确实相邻（中间无 connects=false）
 *   8 site/public/data/generated 同名文件与 06_Exports/json 逐字节一致
 *   9 诗目与系年单向机检（§10.9）：由 person.name 定位人物页与诗目页，核对 poem_ids 与诗目表
 *
 * 第 8 项的阶段例外：T4（sync 白名单 + getFootprintData）之前 site 侧根本
 * 不会出现 poem_ 或 person_ 副本。此时「全都没同步」给 warn 且 --strict 不升级
 * （否则 T3 无法通过）；一旦出现「部分同步」或「白名单已含 poem_ 却 0 个副本」，
 * 直接 fail（清了不拷）。逐字节不一致永远是 fail。
 *
 * 退出码：0 全部通过（允许 warn）；1 存在 fail（或 --strict 下存在非容忍提醒）；2 用法错误。
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WIKI_ROOT = path.resolve(__dirname, "..");
const EXPORT_DIR = path.join(WIKI_ROOT, "06_Exports", "json");
const SITE_GENERATED = path.resolve(WIKI_ROOT, "..", "site", "public", "data", "generated");

// 中国范围（经纬度写反的兜底防线）
const BBOX = { latMin: 18, latMax: 54, lngMin: 73, lngMax: 135 };
// 一行一句，句末必须是全角标点（半角标点/无标点说明正文未按契约录入）
const FULL_WIDTH_ENDINGS = ["，", "。", "？", "！"];
// §10.3 诗目与系年表固定 8 列（唯一表头契约）
const POEM_CATALOG_HEADERS = Object.freeze([
  "诗题",
  "poem_id",
  "年份",
  "年份可信度",
  "写作时地",
  "place_id",
  "足迹",
  "依据与异说",
]);

const results = [];
const add = (level, label, detail = "", options = {}) =>
  results.push({ level, label, detail, ...options });
const ok = (label, detail) => add("ok", label, detail);
const warn = (label, detail, options) => add("warn", label, detail, options);
const fail = (label, detail) => add("fail", label, detail);

const isNonEmptyString = (v) => typeof v === "string" && v.trim().length > 0;
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

// 相对仓库根的展示路径（错误信息一律用相对路径，绝对路径只留给人肉排障）
const REPO_ROOT = path.resolve(WIKI_ROOT, "..");
const displayPath = (filePath) => {
  const relative = path.relative(REPO_ROOT, filePath);
  return relative.startsWith("..") ? filePath : relative;
};

// 坏 JSON 也必须以 RESULT: FAIL 收尾（§5.1 要求末行是 RESULT），
// 不能把「可读的验收失败」变成 Node 栈崩溃。
function readJson(filePath) {
  const body = fs.readFileSync(filePath, "utf8");
  try {
    return JSON.parse(body);
  } catch (error) {
    console.error(`\n✗ 产物 JSON 语法错误 — ${displayPath(filePath)}: ${error.message}`);
    console.error("\nRESULT: FAIL — 产物不是合法 JSON\n");
    process.exit(1);
  }
}

function inBbox(lng, lat) {
  return (
    isNum(lng) &&
    isNum(lat) &&
    lat >= BBOX.latMin &&
    lat <= BBOX.latMax &&
    lng >= BBOX.lngMin &&
    lng <= BBOX.lngMax
  );
}

// route 坐标摊平：MultiLineString 摊成点数组；LineString/Polygon 也摊（供第 5 条比对）
function flattenCoordinates(geometry) {
  if (!geometry || !Array.isArray(geometry.coordinates)) return [];
  const points = [];
  const walk = (node) => {
    if (!Array.isArray(node)) return;
    if (
      node.length >= 2 &&
      typeof node[0] === "number" &&
      typeof node[1] === "number"
    ) {
      points.push([node[0], node[1]]);
      return;
    }
    for (const child of node) walk(child);
  };
  walk(geometry.coordinates);
  return points;
}

// ---------------------------------------------------------------- 第 9 项：诗目与系年单向机检（§10.9）

const VALID_CATALOG_FOOTPRINT_VALUES = new Set(["进", "不进", "待考"]);
const GFM_SEPARATOR_CELL = /^:?-+:?$/;

function parseMarkdownSections(markdown) {
  const normalized = markdown.replace(/\r\n/g, "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return null;
  const [, rawFrontmatter, body] = match;
  const sections = new Map();
  let currentHeading = "__intro__";
  let buffer = [];
  for (const line of body.split("\n")) {
    const headingMatch = line.match(/^##\s+(.+)$/);
    if (headingMatch) {
      sections.set(currentHeading, buffer.join("\n").trim());
      currentHeading = headingMatch[1].trim();
      buffer = [];
      continue;
    }
    if (line.startsWith("# ")) continue;
    buffer.push(line);
  }
  sections.set(currentHeading, buffer.join("\n").trim());
  return { rawFrontmatter, sections };
}

function splitTableCells(line) {
  return line
    .slice(1, -1)
    .split(/(?<!\\)\|/)
    .map((cell) => cell.replace(/\\\|/g, "|").trim());
}

// GFM 表格词法解析：只负责切出唯一一张 8 列表格，不混入业务不变量。
function parseCatalogMarkdownTable(markdown, catalogRel) {
  const page = parseMarkdownSections(markdown);
  if (!page) {
    return { ok: false, reason: `${catalogRel} 解析失败：缺少合法 frontmatter 块` };
  }
  if (!page.sections.has("诗目与系年")) {
    return { ok: false, reason: `${catalogRel} 解析失败：缺少「## 诗目与系年」小节` };
  }

  const sectionLines = (page.sections.get("诗目与系年") ?? "")
    .split("\n")
    .map((line) => line.trim());

  const tableBlocks = [];
  let currentBlock = null;
  for (const line of sectionLines) {
    if (line.includes("|")) {
      if (!line.startsWith("|") || !line.endsWith("|") || line.length < 2) {
        return {
          ok: false,
          reason: `${catalogRel}「## 诗目与系年」表格解析失败：表格行缺少首尾 "|"（${line}）`,
        };
      }
      if (!currentBlock) {
        currentBlock = [];
        tableBlocks.push(currentBlock);
      }
      currentBlock.push(line);
    } else if (currentBlock) {
      currentBlock = null;
    }
  }

  if (tableBlocks.length === 0 || tableBlocks[0].length < 3) {
    return {
      ok: false,
      reason: `${catalogRel}「## 诗目与系年」表格解析失败：未找到完整表格（需含表头、分隔行与至少 1 行数据）`,
    };
  }
  if (tableBlocks.length > 1) {
    return {
      ok: false,
      reason: `${catalogRel}「## 诗目与系年」表格解析失败：一位诗人只允许一张表，检测到 ${tableBlocks.length} 段表格（spec §10.3）`,
    };
  }

  const tableLines = tableBlocks[0];
  const actualHeaders = splitTableCells(tableLines[0]);
  const headersMatch =
    actualHeaders.length === POEM_CATALOG_HEADERS.length &&
    POEM_CATALOG_HEADERS.every((header, index) => actualHeaders[index] === header);
  if (!headersMatch) {
    return {
      ok: false,
      reason: `${catalogRel}「## 诗目与系年」表头必须逐字为 [${POEM_CATALOG_HEADERS.join(" | ")}]，实际 [${actualHeaders.join(" | ")}]`,
    };
  }

  const separatorCells = splitTableCells(tableLines[1]);
  if (
    separatorCells.length !== POEM_CATALOG_HEADERS.length ||
    !separatorCells.every((cell) => GFM_SEPARATOR_CELL.test(cell))
  ) {
    return {
      ok: false,
      reason: `${catalogRel}「## 诗目与系年」表格解析失败：第 2 行不是合法的 ${POEM_CATALOG_HEADERS.length} 列 GFM 分隔行`,
    };
  }

  const rows = [];
  const rowErrors = [];
  for (let rowIndex = 0; rowIndex < tableLines.length - 2; rowIndex += 1) {
    const values = splitTableCells(tableLines[rowIndex + 2]);
    const rowLabel = `${catalogRel}「## 诗目与系年」第 ${rowIndex + 1} 行`;
    if (values.length !== POEM_CATALOG_HEADERS.length) {
      rowErrors.push(
        `${rowLabel}表格解析失败：列数为 ${values.length}，应为 ${POEM_CATALOG_HEADERS.length}（单元格内勿含未转义的 "|"）`,
      );
      continue;
    }
    const record = {};
    POEM_CATALOG_HEADERS.forEach((header, col) => {
      record[header] = values[col];
    });
    rows.push({ rowIndex, record });
  }

  if (rowErrors.length > 0) {
    return { ok: false, reason: rowErrors.join("；") };
  }
  return { ok: true, rows };
}

// 诗目行级不变量校验（§10.3 / §10.5）：一次收齐全部行错误，不遇错即停。
function validateCatalogRows(rows, catalogRel) {
  const problems = [];
  const seenPoemIds = new Set();

  for (const { rowIndex, record } of rows) {
    const rowLabel = `${catalogRel}「## 诗目与系年」第 ${rowIndex + 1} 行`;
    const emptyHeader = POEM_CATALOG_HEADERS.find((header) => !record[header]);
    if (emptyHeader) {
      problems.push(`${rowLabel}「${emptyHeader}」列为空（空缺项须写「—」，spec §10.3）`);
      continue;
    }

    if (!VALID_CATALOG_FOOTPRINT_VALUES.has(record["足迹"])) {
      problems.push(
        `${rowLabel}「足迹」列只能是 进 / 不进 / 待考，实际 "${record["足迹"]}"（spec §10.3）`,
      );
    }

    if (record["诗题"] === "—") {
      if (record.poem_id !== "—") {
        problems.push(
          `${rowLabel}骨架站行（诗题为「—」）的 poem_id 必须为「—」，实际 "${record.poem_id}"（spec §10.5）`,
        );
      }
      if (record["足迹"] !== "进") {
        problems.push(
          `${rowLabel}骨架站行（诗题为「—」）的「足迹」必须为「进」，实际 "${record["足迹"]}"（spec §10.5）`,
        );
      }
    } else if (record.poem_id === "—") {
      problems.push(
        `${rowLabel}诗行「${record["诗题"]}」的 poem_id 不能为「—」（仅骨架站行允许写「—」，spec §10.3 / §10.5）`,
      );
    } else if (seenPoemIds.has(record.poem_id)) {
      problems.push(`${rowLabel} poem_id "${record.poem_id}" 重复出现（每首诗只占一行）`);
    } else {
      seenPoemIds.add(record.poem_id);
    }
  }

  return problems;
}

function verifyPoemCatalog({ wikiRoot, person, personRel }) {
  const name = typeof person?.name === "string" ? person.name.trim() : "";
  if (!name || name.includes("/") || name.includes("\\") || name.includes("..")) {
    return [
      {
        level: "fail",
        label: "诗目与系年",
        detail: `${personRel} name 非法（${JSON.stringify(person?.name)}），无法定位人物页与诗目页`,
      },
    ];
  }

  const personPagePath = path.join(wikiRoot, "wiki", "entities", "people", `${name}.md`);
  const personPageRel = displayPath(personPagePath);
  const catalogPagePath = path.join(wikiRoot, "wiki", "sources", `${name}-诗目与系年.md`);
  const catalogRel = displayPath(catalogPagePath);

  if (!fs.existsSync(personPagePath)) {
    return [
      {
        level: "fail",
        label: "诗目与系年",
        detail: `找不到人物页 ${personPageRel}（人物页文件名须为 <name>.md，或导出产物已过期，spec §10.1 / §10.9）`,
      },
    ];
  }

  const personPage = parseMarkdownSections(fs.readFileSync(personPagePath, "utf8"));
  if (!personPage) {
    return [
      {
        level: "fail",
        label: "诗目与系年",
        detail: `${personPageRel} 解析失败：缺少合法 frontmatter 块`,
      },
    ];
  }

  const footprintTableLines = (personPage.sections.get("足迹") ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("|"));
  const personPageHasStops = footprintTableLines.length >= 3;
  const stops = Array.isArray(person?.stops) ? person.stops : [];
  const hasStops = personPageHasStops || Boolean(person?.has_footprint) || stops.length > 0;

  const ownedPoemIds = Array.isArray(person?.poem_ids) ? person.poem_ids : [];

  if (!fs.existsSync(catalogPagePath)) {
    // SPEC 0005：诗目表是诗页系年的唯一权威，**只要录了诗就必须有这张表**。
    // 零站人物不再免检——否则漏建一张表，诗页年份会静默为空，星槎里全部沉底。
    if (hasStops || ownedPoemIds.length > 0) {
      return [
        {
          level: "fail",
          label: "诗目与系年",
          detail:
            `${personPageRel} 名下有 ${ownedPoemIds.length} 首诗、` +
            `${hasStops ? "且有站点" : "虽无站点"}，但找不到诗目页 ${catalogRel}` +
            `（SPEC 0005：每位录诗的诗人必须有一张诗目与系年表）`,
        },
      ];
    }
    return [
      {
        level: "ok",
        label: "诗目与系年",
        detail: `既无站点也无诗，未建 ${catalogRel}`,
      },
    ];
  }

  const parsedCatalog = parseCatalogMarkdownTable(fs.readFileSync(catalogPagePath, "utf8"), catalogRel);
  if (!parsedCatalog.ok) {
    return [{ level: "fail", label: "诗目与系年", detail: parsedCatalog.reason }];
  }

  const rowProblems = validateCatalogRows(parsedCatalog.rows, catalogRel);
  if (rowProblems.length > 0) {
    return [{ level: "fail", label: "诗目与系年", detail: rowProblems.join("；") }];
  }

  const catalogByPoemId = new Map();
  for (const { record } of parsedCatalog.rows) {
    if (record.poem_id !== "—") {
      catalogByPoemId.set(record.poem_id, record);
    }
  }

  const poemIds = Array.isArray(person?.poem_ids) ? person.poem_ids : [];
  const missingFromCatalog = poemIds.filter((poemId) => !catalogByPoemId.has(poemId));
  const pendingInPoemIds = poemIds.filter(
    (poemId) => catalogByPoemId.get(poemId)?.["足迹"] === "待考",
  );

  const problems = [];
  if (missingFromCatalog.length > 0) {
    problems.push(
      `${catalogRel} 缺少 poem_ids 中的 ${missingFromCatalog.length} 首诗：${missingFromCatalog.join("、")}`,
    );
  }
  if (pendingInPoemIds.length > 0) {
    problems.push(
      `${catalogRel} 中 ${pendingInPoemIds.join("、")} 的「足迹」列仍为「待考」（未考订完不得进入 poem_ids，spec §10.3 / §10.9）`,
    );
  }

  const findings = [];
  if (problems.length > 0) {
    findings.push({
      level: "fail",
      label: "诗目与系年",
      detail: problems.join("；"),
    });
  }

  const poemIdSet = new Set(poemIds);
  const extraInCatalog = [...catalogByPoemId.keys()].filter((poemId) => !poemIdSet.has(poemId));
  if (extraInCatalog.length > 0) {
    findings.push({
      level: "warn",
      label: "诗目与系年",
      detail: `${catalogRel} 有 ${extraInCatalog.length} 首诗尚未录入 poem_ids（写了依据没录诗）：${extraInCatalog.join("、")}`,
    });
  }

  if (findings.length > 0) return findings;

  return [
    {
      level: "ok",
      label: "诗目与系年",
      detail: `${personPageRel} + ${catalogRel}（${poemIds.length} 首诗均已登记）`,
    },
  ];
}

// ---------------------------------------------------------------- 主流程

const argv = process.argv.slice(2);
const strict = argv.includes("--strict");
const rawId = argv.find((arg) => !arg.startsWith("--"));

if (!rawId) {
  console.error("用法: node scripts/verify-footprint-export.mjs <person_id> [--strict]");
  console.error("示例: node scripts/verify-footprint-export.mjs person_li_bai --strict");
  process.exit(2);
}

if (!fs.existsSync(EXPORT_DIR)) {
  console.error(`导出目录不存在: ${EXPORT_DIR}（先跑 npm run export:history）`);
  process.exit(2);
}

const personId = rawId.startsWith("person_") ? rawId : `person_${rawId}`;

// 错误信息统一带「文件名相对路径 + 字段路径」，便于直接定位到产物字段。
const personRel = `06_Exports/json/${personId}.json`;
const poemRel = (poemId) => `06_Exports/json/${poemId}.json`;
const siteRel = (name) => `site/public/data/generated/${name}`;

// ---- 1. 人物产物 + search_keys -----------------------------------------

const personFile = `${personId}.json`;
const personPath = path.join(EXPORT_DIR, personFile);

if (!fs.existsSync(personPath)) {
  fail(
    "人物产物存在",
    `${personRel} 不存在（在 ${EXPORT_DIR} 里找不到；先跑 npm run export:history）`,
  );
  report();
  process.exit(1);
}
ok("人物产物存在", personFile);

const person = readJson(personPath);
const searchKeys = Array.isArray(person.search_keys) ? person.search_keys : [];

if (searchKeys.length === 0) {
  fail("search_keys", `${personRel} search_keys 为空（人物页缺 aliases/courtesy_name？检索会永远命不中）`);
} else if (!searchKeys.includes(person.name)) {
  fail("search_keys", `${personRel} search_keys 不含 name "${person.name}"（检索按 search_keys 匹配）`);
} else if (searchKeys[0] !== person.name) {
  fail(
    "search_keys",
    `${personRel} search_keys[0] 必须是 name "${person.name}"，实际 "${searchKeys[0]}"`,
  );
} else {
  ok("search_keys", `${searchKeys.length} 项，首项 = ${person.name}：${searchKeys.join("、")}`);
}

const stops = Array.isArray(person.stops) ? person.stops : [];

if (person.has_footprint !== (stops.length > 0)) {
  fail(
    "has_footprint 与站点数一致",
    `${personRel} has_footprint=${person.has_footprint}，但 stops.length=${stops.length}（§4.4 零站降级判定看这个字段）`,
  );
} else {
  ok("has_footprint 与站点数一致", has_footprintLabel(person.has_footprint, stops.length));
}

function has_footprintLabel(hasFootprint, count) {
  return hasFootprint ? `true（${count} 站）` : "false（零站降级：不锁年、不画线）";
}

// ---- 2. 站点坐标 -------------------------------------------------------

if (stops.length === 0) {
  warn("站点坐标", "0 站（零站降级人物，无坐标可校验）", { toleratedUnderStrict: true });
} else {
  stops.forEach((stop, index) => {
    const place = stop?.place ?? {};
    const field = `${personRel} stops[${index}].place`;
    const label = `站点 ${stop?.year ?? "?"} ${place.name ?? place.place_id ?? `#${index + 1}`} 坐标`;
    if (!isNonEmptyString(place.place_id)) {
      fail(label, `${field}.place_id 缺失`);
      return;
    }
    if (!inBbox(place.lng, place.lat)) {
      fail(
        label,
        `${field}.lng/lat = ${place.lng}/${place.lat} 超出中国范围 73-135 / 18-54（经纬度写反？）`,
      );
      return;
    }
    ok(label, `${place.name} (${place.lng}, ${place.lat})`);
  });
}

// ---- 3. 诗文站的诗页 ---------------------------------------------------

const poemIdsInOrder = [];
const pushPoemId = (id) => {
  if (isNonEmptyString(id) && !poemIdsInOrder.includes(id)) poemIdsInOrder.push(id);
};

stops.forEach((stop, index) => {
  const place = stop?.place ?? {};
  const stopName = `${stop?.year ?? "?"} ${place.name ?? `#${index + 1}`}`;
  const label = `站点 ${stopName} 的诗页`;
  const field = `${personRel} stops[${index}].poem_id`;
  if (stop?.kind === "narrative") {
    if (isNonEmptyString(stop?.poem_id)) {
      fail(`骨架站 ${stopName} 的诗列`, `${field} 不应有值，实际 "${stop.poem_id}"`);
    }
    return;
  }
  if (stop?.kind !== "poem") {
    fail(label, `${personRel} stops[${index}].kind = ${JSON.stringify(stop?.kind)}（应为 poem / narrative）`);
    return;
  }
  if (!isNonEmptyString(stop.poem_id)) {
    fail(label, `${field} 缺失（诗文站必须引用诗页）`);
    return;
  }
  pushPoemId(stop.poem_id);
  const poemPath = path.join(EXPORT_DIR, `${stop.poem_id}.json`);
  if (!fs.existsSync(poemPath)) {
    fail(label, `${field} = ${stop.poem_id}，但 ${poemRel(stop.poem_id)} 不存在（诗页未导出？）`);
    return;
  }
  const poem = readJson(poemPath);
  if (poem.author_id !== personId) {
    fail(
      label,
      `${poemRel(stop.poem_id)} author_id = ${poem.author_id}，应为 ${personId}`,
    );
    return;
  }
  ok(label, `${stop.poem_id} · 作者 ${poem.author_name ?? poem.author_id}`);
});

for (const poemId of Array.isArray(person.poem_ids) ? person.poem_ids : []) pushPoemId(poemId);

// ---- 4. 诗正文（lines 标点 + base_text）--------------------------------

if (poemIdsInOrder.length === 0) {
  warn("诗正文", "该人物没有任何诗页（poem_ids 与站点均为空）", { toleratedUnderStrict: true });
}

for (const poemId of poemIdsInOrder) {
  const poemPath = path.join(EXPORT_DIR, `${poemId}.json`);
  if (!fs.existsSync(poemPath)) {
    fail(`诗正文 ${poemId}`, `${poemRel(poemId)} 不存在（poem_ids 引用了未导出的诗）`);
    continue;
  }
  const poem = readJson(poemPath);
  const rel = poemRel(poemId);
  const lines = Array.isArray(poem.lines) ? poem.lines : [];
  const problems = [];

  if (lines.length === 0) problems.push(`${rel} lines 为空`);
  lines.forEach((line, i) => {
    if (!isNonEmptyString(line)) {
      problems.push(`${rel} lines[${i}]（第 ${i + 1} 行）是空行`);
      return;
    }
    const normalized = line.trim();
    const last = [...normalized].at(-1);
    if (!FULL_WIDTH_ENDINGS.includes(last)) {
      problems.push(`${rel} lines[${i}]（第 ${i + 1} 行）末字 "${last}" 不是全角标点（，。？！）`);
    }
  });

  // base_text 判据不写死具体串（T1 实际值会随底本变化）：
  // 非空 且 写明底本（含「汇编」或「底本」）且 写明核对状态（含「核对」）。
  const baseText = typeof poem.base_text === "string" ? poem.base_text.trim() : "";
  if (baseText.length === 0) {
    problems.push(`${rel} base_text 为空（必须写明底本与核对状态）`);
  } else if (!baseText.includes("汇编") && !baseText.includes("底本")) {
    problems.push(`${rel} base_text 未写明底本（应含「汇编」或「底本」）：${JSON.stringify(baseText)}`);
  } else if (!baseText.includes("核对")) {
    problems.push(`${rel} base_text 未写明核对状态（应含「核对」）：${JSON.stringify(baseText)}`);
  }

  // 诚实状态的双向机检（SPEC 0003「Testing Decisions」唯一新增断言，不新建 seam）：
  // 底本外 ⇒ 必须写「待逐字核对」，且不得冒充「已逐字核对」；
  // 底本内 ⇒ 写「已逐字核对」就必须带印刷页码（p.<数字>），不得用 PDF 页序。
  const isOutsideBaseText = baseText.includes("非 75+80 底本");
  const claimsVerified = baseText.includes("已逐字核对");
  const hasPrintedPage = /p\.\s*\d+/.test(baseText);
  if (isOutsideBaseText) {
    if (!baseText.includes("待逐字核对")) {
      problems.push(
        `${rel} base_text 声明「非 75+80 底本」时必须写「待逐字核对」：${JSON.stringify(baseText)}`,
      );
    }
    if (claimsVerified) {
      problems.push(
        `${rel} base_text 声明「非 75+80 底本」时不得写「已逐字核对」（底本外正文未读图核对）：${JSON.stringify(baseText)}`,
      );
    }
  } else if (claimsVerified && !hasPrintedPage) {
    problems.push(
      `${rel} base_text 写「已逐字核对」时必须带印刷页码（如「p.186」），不得用 PDF 页序：${JSON.stringify(baseText)}`,
    );
  }

  // 只在 poem_ids 里、不出现在任何站点的诗也要过作者校验（零站人物诗单）。
  if (poem.author_id !== personId) {
    problems.push(`${rel} author_id = ${JSON.stringify(poem.author_id)}，应为 ${personId}`);
  }

  if (problems.length > 0) fail(`诗正文 ${poemId}`, problems.join("；"));
  else ok(`诗正文 ${poemId}`, `${lines.length} 行，句末全角标点，base_text 已写明底本与核对`);
}

// ---- 5/6/7. route 几何与站点对齐 ----------------------------------------

const route = person.route ?? {};
const features = Array.isArray(route.features) ? route.features : [];

// 可连线站（connects=false 只进诗单，不参与几何）；保留原 stops 下标做相邻判定。
// 注意：不能用「坐标全局等值」认站点——同一 place 允许被多个站引用，坐标重复。
const connectedEntries = stops
  .map((stop, index) => ({ index, stop }))
  .filter(({ stop }) => stop?.connects !== false);
const excludedEntries = stops
  .map((stop, index) => ({ index, stop }))
  .filter(({ stop }) => stop?.connects === false);
const connectedPoints = connectedEntries.map(({ stop }) => [stop?.place?.lng, stop?.place?.lat]);
const stopLabel = ({ stop }) => `${stop?.year ?? "?"} ${stop?.place?.name ?? ""}`;

if (features.length === 0) {
  if (connectedEntries.length >= 2) {
    fail(
      "route 几何",
      `${personRel} route.features 为空，但有 ${connectedEntries.length} 个可连线站（§3.3：只有可连线站少于 2 时才允许空）`,
    );
  } else {
    ok("route 几何", `${connectedEntries.length} 个可连线站 → 不画线（符合 §3.3）`);
  }
} else {
  const badTypes = features
    .map((feature, index) => ({ index, type: feature?.geometry?.type }))
    .filter(({ type }) => type !== "MultiLineString");
  if (badTypes.length > 0) {
    const detail = badTypes
      .map(({ index, type }) => {
        const field = `${personRel} route.features[${index}].geometry.type`;
        if (type === "Polygon" || type === "MultiPolygon") {
          return `${field} = ${type}（套娃色块事故根因，禁止）`;
        }
        if (type === "LineString") {
          return `${field} = ${type}（必须包一层 MultiLineString，下游客端按 Multi 写死）`;
        }
        return `${field} = ${JSON.stringify(type)}`;
      })
      .join("、");
    fail("route 几何线型", `${badTypes.length} 个 feature 不是 MultiLineString：${detail}`);
  } else {
    ok("route 几何线型", `${features.length} 个 feature 全部是 MultiLineString`);
  }

  // 6b 顶点结构：每条折线 ≥2 个顶点，每个顶点必须是有限数对（坏坐标不得静默丢弃）
  const geometryProblems = [];
  features.forEach((feature, featureIndex) => {
    const geometry = feature?.geometry;
    const position = `${personRel} route.features[${featureIndex}]`;
    if (!geometry || !Array.isArray(geometry.coordinates)) {
      geometryProblems.push(`${position}.geometry.coordinates 缺失`);
      return;
    }
    // 线型错误已由 6a 报出，这里不重复刷屏
    if (geometry.type !== "MultiLineString") return;
    if (geometry.coordinates.length === 0) {
      geometryProblems.push(`${position}.geometry.coordinates 为空数组（没有任何折线）`);
      return;
    }
    geometry.coordinates.forEach((line, lineIndex) => {
      const linePosition = `${position}.geometry.coordinates[${lineIndex}]`;
      if (!Array.isArray(line) || line.length < 2) {
        geometryProblems.push(`${linePosition} 少于 2 个顶点`);
        return;
      }
      line.forEach((vertex, vertexIndex) => {
        if (
          !Array.isArray(vertex) ||
          vertex.length < 2 ||
          !Number.isFinite(vertex[0]) ||
          !Number.isFinite(vertex[1])
        ) {
          geometryProblems.push(
            `${linePosition}[${vertexIndex}] 不是有限数对：${JSON.stringify(vertex)}`,
          );
        }
      });
    });
  });

  if (geometryProblems.length > 0) {
    fail(
      "route 线段结构",
      `${geometryProblems.length} 处问题：${geometryProblems.slice(0, 6).join("；")}`,
    );
  } else {
    ok("route 线段结构", `${features.length} 个 feature 的折线均为 ≥2 个有限数对顶点`);
  }

  const routePoints = features.flatMap((feature) => flattenCoordinates(feature?.geometry));
  const outOfRange = routePoints.filter(([lng, lat]) => !inBbox(lng, lat));
  if (outOfRange.length > 0) {
    fail(
      "route 坐标范围",
      `${personRel} route.features[*].geometry.coordinates 有 ${outOfRange.length} 个坐标超出中国范围：${JSON.stringify(outOfRange.slice(0, 3))}`,
    );
  } else if (routePoints.length > 0) {
    ok("route 坐标范围", `${routePoints.length} 个坐标全部在中国范围内`);
  }
}

// ---- 5. 低可信站不参与连线 ---------------------------------------------

const routePointsAll = features.flatMap((feature) => flattenCoordinates(feature?.geometry));
const connectedPointKeys = new Set(connectedPoints.map(([lng, lat]) => `${lng},${lat}`));

if (excludedEntries.length === 0) {
  ok("低可信站不连线", "未出现 connects=false 的站");
} else {
  const leaked = excludedEntries.filter(({ stop }) => {
    const key = `${stop?.place?.lng},${stop?.place?.lat}`;
    // 与某个可连线站同址时，坐标本身无法区分谁贡献了顶点，交给下面的分段对齐判定
    if (connectedPointKeys.has(key)) return false;
    return routePointsAll.some(([lng, lat]) => `${lng},${lat}` === key);
  });
  if (leaked.length > 0) {
    fail(
      "低可信站不连线",
      `${leaked.length} 个 connects=false 站的坐标出现在 route 里：${leaked
        .map(
          ({ index, stop }) =>
            `${personRel} stops[${index}].place (${stop?.place?.lng}, ${stop?.place?.lat})`,
        )
        .join("、")}（年份不可考的站不得连线，ADR 0002）`,
    );
  } else {
    ok(
      "低可信站不连线",
      `${excludedEntries.length} 个 connects=false 站（${excludedEntries
        .map((entry) => stopLabel(entry))
        .join("、")}）不在 route 任何坐标对里`,
    );
  }
}

// ---- 7. 分段与 stops 对齐 ----------------------------------------------
// 不只查 solid：solid/dashed 的语义、漏画、重复画、坐标不属于任何站点，
// 全部按「route 必须忠实反映 stops」一次查完（M1/M2/m1）。

if (features.length > 0) {
  const typesOk = features.every((feature) => feature?.geometry?.type === "MultiLineString");
  const structureOk = !results.some((r) => r.level === "fail" && r.label === "route 线段结构");

  if (!typesOk || !structureOk) {
    warn("分段与站点对齐", "线型/结构已有硬失败，跳过段比对（先修上面的失败项）");
  } else {
    // 一条折线必须等于 connectedPoints 里的一段连续坐标（允许重复坐标时取未覆盖的那段）。
    const matchConnectedRun = (line) => {
      const matches = [];
      for (let start = 0; start + line.length <= connectedPoints.length; start += 1) {
        const same = line.every(
          (vertex, offset) =>
            vertex[0] === connectedPoints[start + offset][0] &&
            vertex[1] === connectedPoints[start + offset][1],
        );
        if (same) matches.push(start);
      }
      return matches;
    };

    const problems = [];
    const covered = new Map(); // "i-i+1" → "solid" | "dashed"
    let lineCount = 0;

    features.forEach((feature, featureIndex) => {
      const segment = feature?.properties?.segment;
      const featureField = `${personRel} route.features[${featureIndex}]`;
      if (segment !== "solid" && segment !== "dashed") {
        problems.push(
          `${featureField}.properties.segment = ${JSON.stringify(segment)}（应为 solid / dashed）`,
        );
        return;
      }
      (feature?.geometry?.coordinates ?? []).forEach((line, lineIndex) => {
        lineCount += 1;
        const matches = matchConnectedRun(line);
        if (matches.length === 0) {
          problems.push(
            `${featureField}.geometry.coordinates[${lineIndex}] 不是任何连续可连线站的连线：${JSON.stringify(line)}`,
          );
          return;
        }
        const start =
          matches.find((candidate) => !covered.has(`${candidate}-${candidate + 1}`)) ?? matches[0];
        for (let i = start; i < start + line.length - 1; i += 1) {
          const key = `${i}-${i + 1}`;
          if (covered.has(key)) {
            problems.push(
              `${featureField}.geometry.coordinates[${lineIndex}] 重复连线 ${stopLabel(connectedEntries[i])} → ${stopLabel(connectedEntries[i + 1])}（${covered.get(key)} 与 ${segment}）`,
            );
            continue;
          }
          covered.set(key, segment);

          const fromStopsIndex = connectedEntries[i].index;
          const toStopsIndex = connectedEntries[i + 1].index;
          if (segment === "solid" && toStopsIndex !== fromStopsIndex + 1) {
            problems.push(
              `${featureField}.properties.segment = solid，但两端在 stops 中不相邻：${stopLabel(connectedEntries[i])} → ${stopLabel(connectedEntries[i + 1])}，中间夹了 connects=false 的站（应为 dashed）`,
            );
          }
          if (segment === "dashed" && toStopsIndex === fromStopsIndex + 1) {
            problems.push(
              `${featureField}.properties.segment = dashed，但两端之间没有 connects=false 的站：${stopLabel(connectedEntries[i])} → ${stopLabel(connectedEntries[i + 1])}（应为 solid）`,
            );
          }
        }
      });
    });

    const expectedPairs = [];
    for (let i = 0; i + 1 < connectedEntries.length; i += 1) expectedPairs.push(`${i}-${i + 1}`);
    const missingPairs = expectedPairs.filter((key) => !covered.has(key));
    if (missingPairs.length > 0) {
      problems.push(
        `漏画 ${missingPairs.length} 段：${missingPairs
          .map((key) => {
            const [from, to] = key.split("-").map(Number);
            return `${stopLabel(connectedEntries[from])} → ${stopLabel(connectedEntries[to])}`;
          })
          .join("、")}`,
      );
    }

    if (problems.length > 0) {
      fail("分段与站点对齐", problems.join("；"));
    } else {
      const countBy = (segment) => [...covered.values()].filter((value) => value === segment).length;
      ok(
        "分段与站点对齐",
        `${lineCount} 条折线覆盖全部 ${expectedPairs.length} 个相邻站对（solid ${countBy("solid")} / dashed ${countBy("dashed")}）`,
      );
    }
  }
}

// ---- 8. site 同步副本逐字节一致 ----------------------------------------

const syncTargets = [personFile, ...poemIdsInOrder.map((poemId) => `${poemId}.json`)];
const synced = syncTargets.filter((name) => fs.existsSync(path.join(SITE_GENERATED, name)));

// T4 是否已把 poem_/person_ 加进同步白名单：决定「一个副本都没有」是过渡态还是回归。
// 白名单落地后若 site 侧仍然 0 个副本，说明 clearSiteExports 清了没拷，必须 fail
// ——否则 T4 唯一可能引入的回归会被 T3 的过渡容忍永久掩盖（包容忍自动过期）。
const SYNC_SCRIPT = path.resolve(WIKI_ROOT, "..", "site", "scripts", "sync-history-data.mjs");
const syncWhitelistHasFootprint =
  fs.existsSync(SYNC_SCRIPT) && fs.readFileSync(SYNC_SCRIPT, "utf8").includes("poem_");

if (synced.length === 0) {
  if (syncWhitelistHasFootprint) {
    fail(
      "site 同步副本",
      `同步白名单已含 poem_/person_，但 ${siteRel(personFile)} 等足迹副本一个都没有（清了不拷？跑 npm run sync:data）`,
    );
  } else {
    warn(
      "site 同步副本",
      `${siteRel(personFile)} 等 ${syncTargets.length} 个文件尚未同步（T4 同步白名单未加 poem_/person_ 前缀；白名单落地后此项自动转为硬校验）`,
      { toleratedUnderStrict: true },
    );
  }
} else {
  const missing = syncTargets.filter((name) => !synced.includes(name));
  if (missing.length > 0) {
    fail(
      "site 同步副本",
      `只同步了一部分：缺 ${missing.map(siteRel).join("、")}（清了不拷 / 拷了不清，跑 npm run sync:data）`,
    );
  }

  const mismatched = [];
  const exportMissing = [];
  for (const name of synced) {
    const exportPath = path.join(EXPORT_DIR, name);
    if (!fs.existsSync(exportPath)) {
      // site 侧残留旧副本、导出一侧已缺失：不能静默崩栈（末行必须是 RESULT）。
      exportMissing.push(name);
      continue;
    }
    const exported = fs.readFileSync(exportPath);
    const copied = fs.readFileSync(path.join(SITE_GENERATED, name));
    if (!exported.equals(copied)) mismatched.push(name);
  }
  if (exportMissing.length > 0) {
    fail(
      "site 同步副本",
      `导出一侧缺 ${exportMissing.map((name) => `06_Exports/json/${name}`).join("、")}（site 侧残留旧副本，无法比对；先跑 npm run export:history）`,
    );
  }

  if (mismatched.length > 0) {
    fail(
      "site 同步副本",
      `${mismatched.length} 个文件与导出产物不逐字节一致（重新跑 npm run sync:data）：${mismatched
        .map((name) => `${siteRel(name)} ≠ 06_Exports/json/${name}`)
        .join("、")}`,
    );
  } else if (missing.length === 0 && exportMissing.length === 0) {
    ok("site 同步副本", `${synced.length} 个文件逐字节一致`);
  }
}

// ---- 9. 诗目与系年单向机检（§10.9）--------------------------------------

for (const item of verifyPoemCatalog({
  wikiRoot: WIKI_ROOT,
  person,
  personRel,
})) {
  add(item.level, item.label, item.detail, item.options);
}

// ---- 输出 ---------------------------------------------------------------

function report() {
  const icon = { ok: "✓", warn: "!", fail: "✗" };
  const color = (level, text) =>
    process.stdout.isTTY
      ? `\u001b[${level === "ok" ? "32" : level === "warn" ? "33" : "31"}m${text}\u001b[0m`
      : text;

  console.log(`\n人物足迹 Web 数据完整性验收 · ${personId}\n${"─".repeat(56)}`);
  for (const r of results) {
    const head = `${icon[r.level]} ${r.label}`;
    console.log(`${color(r.level, head)}${r.detail ? ` — ${r.detail}` : ""}`);
  }
  const fails = results.filter((r) => r.level === "fail").length;
  const warns = results.filter((r) => r.level === "warn");
  const strictWarns = warns.filter((r) => !r.toleratedUnderStrict);
  console.log("─".repeat(56));
  const tolerated = warns.length - strictWarns.length;
  console.log(
    `通过 ${results.filter((r) => r.level === "ok").length} · 提醒 ${warns.length}${
      tolerated > 0 ? `（其中 ${tolerated} 项 T4 前可接受）` : ""
    } · 失败 ${fails}`,
  );
  if (fails === 0 && (!strict || strictWarns.length === 0)) {
    console.log(color("ok", "\nRESULT: PASS — 地图与抽屉所需数据完整\n"));
  } else {
    console.log(
      color(
        "fail",
        `\nRESULT: FAIL — ${fails} 项硬失败${
          strict && strictWarns.length ? ` + ${strictWarns.length} 项提醒(strict)` : ""
        }\n`,
      ),
    );
  }
}

report();
process.exit(
  results.some((r) => r.level === "fail") ||
    (strict && results.some((r) => r.level === "warn" && !r.toleratedUnderStrict))
    ? 1
    : 0,
);
