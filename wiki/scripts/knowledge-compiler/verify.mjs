// Unified in-process story & footprint completeness verifier for the Knowledge Compiler.
// Pure ESM (.mjs) so plain `node` CLI adapters and in-process tests call the same seam
// with zero `tsx` startup overhead and zero `process.exit` calls.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BBOX,
  GFM_SEPARATOR_CELL,
  POEM_CATALOG_HEADERS,
  inBbox,
  parseFrontmatter,
  parseMarkdownSections,
  splitTableCells,
} from "./markdown.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_WIKI_ROOT = path.resolve(__dirname, "../..");
const FULL_WIDTH_ENDINGS = ["，", "。", "？", "！"];
const VALID_CATALOG_FOOTPRINT_VALUES = new Set(["进", "不进", "待考"]);

const isNonEmptyString = (v) => typeof v === "string" && v.trim().length > 0;
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

function listJson(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((name) => name.endsWith(".json")).sort();
}

function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function readJsonSafe(filePath) {
  const body = fs.readFileSync(filePath, "utf8");
  try {
    return { ok: true, value: JSON.parse(body) };
  } catch (error) {
    return { ok: false, error };
  }
}

function resolvePaths(opts = {}) {
  const wikiRoot = opts.wikiRoot ?? DEFAULT_WIKI_ROOT;
  const outputDir = opts.outputDir ?? path.join(wikiRoot, "06_Exports", "json");
  const siteDir =
    opts.siteDir === undefined
      ? path.resolve(wikiRoot, "..", "site", "public", "data", "generated")
      : opts.siteDir;
  const repoRoot = path.resolve(wikiRoot, "..");
  return { wikiRoot, outputDir, siteDir, repoRoot };
}

function displayPath(repoRoot, filePath) {
  const relative = path.relative(repoRoot, filePath);
  return relative.startsWith("..") ? filePath : relative;
}

function makeFormatter(title, checks, strict, passTail, options = {}) {
  const { useColor = false, noteTolerated = false } = options;
  return () => {
    const icon = { ok: "✓", warn: "!", fail: "✗" };
    const color = (level, text) =>
      useColor
        ? `\u001b[${level === "ok" ? "32" : level === "warn" ? "33" : "31"}m${text}\u001b[0m`
        : text;

    const lines = [`\n${title}`, "─".repeat(56)];
    for (const r of checks) {
      const head = `${icon[r.level]} ${r.label}`;
      lines.push(`${color(r.level, head)}${r.detail ? ` — ${r.detail}` : ""}`);
    }
    const fails = checks.filter((r) => r.level === "fail").length;
    const warns = checks.filter((r) => r.level === "warn");
    const strictWarns = warns.filter((r) => !r.toleratedUnderStrict);
    const tolerated = warns.length - strictWarns.length;
    lines.push("─".repeat(56));
    lines.push(
      `通过 ${checks.filter((r) => r.level === "ok").length} · 提醒 ${warns.length}${
        noteTolerated && tolerated > 0 ? `（其中 ${tolerated} 项 T4 前可接受）` : ""
      } · 失败 ${fails}`,
    );
    if (fails === 0 && (!strict || strictWarns.length === 0)) {
      lines.push(color("ok", `\nRESULT: PASS — ${passTail}\n`));
    } else {
      lines.push(
        color(
          "fail",
          `\nRESULT: FAIL — ${fails} 项硬失败${
            strict && strictWarns.length ? ` + ${strictWarns.length} 项提醒(strict)` : ""
          }\n`,
        ),
      );
    }
    return lines.join("\n");
  };
}

function finalizeReport(title, checks, strict, passTail, options = {}) {
  const hasFail = checks.some((r) => r.level === "fail");
  const hasStrictWarn =
    strict && checks.some((r) => r.level === "warn" && !r.toleratedUnderStrict);
  const ok = !hasFail && !hasStrictWarn;
  return {
    ok,
    exitCode: ok ? 0 : 1,
    checks,
    format: makeFormatter(title, checks, strict, passTail, options),
  };
}

function usageErrorReport(message) {
  return {
    ok: false,
    exitCode: 2,
    checks: [{ level: "fail", label: "参数/目录", detail: message }],
    format: () => message,
  };
}

// ---------------------------------------------------------------- Story verification

export async function verifyStory(storyId, opts = {}) {
  const strict = Boolean(opts.strict);
  if (!isNonEmptyString(storyId)) {
    return usageErrorReport(
      "用法: node scripts/verify-story-export.mjs <story_id> [--strict]\n示例: node scripts/verify-story-export.mjs story_005_wang_mei_zhi_ke",
    );
  }

  const { outputDir, siteDir } = resolvePaths(opts);
  if (!fs.existsSync(outputDir)) {
    return usageErrorReport(`导出目录不存在: ${outputDir}（先跑 npm run export:history）`);
  }

  const checks = [];
  const add = (level, label, detail = "") => checks.push({ level, label, detail });
  const ok = (label, detail) => add("ok", label, detail);
  const warn = (label, detail) => add("warn", label, detail);
  const fail = (label, detail) => add("fail", label, detail);

  const finish = () =>
    finalizeReport(`故事 Web 数据完整性验收 · ${storyId}`, checks, strict, "网站所需数据完整");

  // 1. Locate story artifact
  const storyFiles = listJson(outputDir).filter((name) => /^story-\d+-.+\.json$/.test(name));
  let storyFile = null;
  let story = null;
  for (const name of storyFiles) {
    const parsed = readJsonSafe(path.join(outputDir, name));
    if (!parsed.ok) {
      fail("story 产物 JSON", `${name} 语法错误: ${parsed.error.message}`);
      return finish();
    }
    if (parsed.value?.story_id === storyId) {
      storyFile = name;
      story = parsed.value;
      break;
    }
  }
  if (!story) {
    fail("story 产物存在", `在 ${outputDir} 里找不到 story_id = ${storyId} 的 story-*.json`);
    return finish();
  }
  ok("story 产物存在", storyFile);

  // 2. Locate event artifact
  const eventId = story?.event?.id;
  const eventFiles = listJson(outputDir).filter((name) => /^event_.+\.json$/.test(name));
  let eventFile = null;
  for (const name of eventFiles) {
    const parsed = readJsonSafe(path.join(outputDir, name));
    if (!parsed.ok) {
      fail("event 产物 JSON", `${name} 语法错误: ${parsed.error.message}`);
      return finish();
    }
    if (parsed.value?.id === eventId) {
      eventFile = name;
      break;
    }
  }
  if (eventFile) ok("event 产物存在", eventFile);
  else fail("event 产物存在", `找不到 id = ${eventId} 的 event_*.json`);

  // 3. Site sync parity & timeline-rail
  if (siteDir !== null) {
    for (const name of [storyFile, eventFile].filter(Boolean)) {
      const synced = path.join(siteDir, name);
      if (!fs.existsSync(synced)) {
        fail("site 同步副本", `${name} 未同步到 site/public/data/generated（跑 npm run sync:data）`);
        continue;
      }
      const syncedParsed = readJsonSafe(synced);
      const srcParsed = readJsonSafe(path.join(outputDir, name));
      if (!syncedParsed.ok || !srcParsed.ok) {
        fail("site 同步副本", `${name} JSON 语法错误`);
      } else if (deepEqual(syncedParsed.value, srcParsed.value)) {
        ok("site 同步副本", `${name} 内容一致`);
      } else {
        fail("site 同步副本", `${name} 与导出产物不一致（重新跑 npm run sync:data）`);
      }
    }
  }

  const railPath = path.join(outputDir, "timeline-rail.json");
  if (!fs.existsSync(railPath)) {
    fail("timeline-rail 存在", "06_Exports/json/timeline-rail.json 缺失");
  } else {
    const railParsed = readJsonSafe(railPath);
    if (!railParsed.ok) {
      fail("timeline-rail JSON", `timeline-rail.json 语法错误: ${railParsed.error.message}`);
      return finish();
    }
    const milestone = (railParsed.value.milestones ?? []).find((m) => m?.story_id === storyId);
    if (!milestone) {
      fail("时间线点亮", `timeline-rail 里没有 story_id = ${storyId} 的 milestone（时间线行未填 story_id？）`);
    } else {
      ok("时间线点亮", `${milestone.milestone_id} · ${milestone.year} ${milestone.label}`);
      if (milestone.story_status === "recorded") ok("时间线状态", "story_status = recorded");
      else fail("时间线状态", `story_status = ${milestone.story_status}（应为 recorded）`);

      if (milestone.lesson === story?.timeline?.lesson) {
        ok("时间线 lesson 一致", milestone.lesson);
      } else {
        fail(
          "时间线 lesson 一致",
          `rail="${milestone.lesson}" ≠ story="${story?.timeline?.lesson}"（时间线「孩子要理解」列与事件页不一致？）`,
        );
      }

      if (milestone.narration_status === story?.narration_status) {
        ok("口述状态一致", milestone.narration_status);
      } else {
        fail(
          "口述状态一致",
          `rail=${milestone.narration_status} ≠ story=${story?.narration_status}`,
        );
      }

      if (milestone.year !== story?.event?.year) {
        fail("时间线年份一致", `rail=${milestone.year} ≠ event=${story?.event?.year}`);
      } else {
        ok("时间线年份一致", String(milestone.year));
      }

      if ((milestone.duplicate_count ?? 1) > 1) {
        warn(
          "同年多故事",
          `同一年有 ${milestone.duplicate_count} 条（duplicate_index=${milestone.duplicate_index}）——检查站点是否按序号并列展示`,
        );
      }
    }

    if (siteDir !== null) {
      const siteRailPath = path.join(siteDir, "timeline-rail.json");
      if (fs.existsSync(siteRailPath)) {
        const siteRailParsed = readJsonSafe(siteRailPath);
        const siteMilestone = siteRailParsed.ok
          ? (siteRailParsed.value.milestones ?? []).find((m) => m?.story_id === storyId)
          : null;
        if (siteMilestone) ok("site timeline-rail 已同步", siteMilestone.milestone_id);
        else fail("site timeline-rail 已同步", "site 侧 timeline-rail 里找不到该故事（跑 npm run sync:data）");
      }
    }
  }

  // 4. Rendered fields
  const flow = story.narration_flow ?? [];
  if (flow.length < 5 || flow.length > 8) {
    fail("讲述脉络行数", `${flow.length} 行（要求 5-8；目标 6-8）`);
  } else if (flow.length < 6) {
    warn("讲述脉络行数", `${flow.length} 行（能渲染，但目标 6-8 更完整）`);
  } else {
    ok("讲述脉络行数", `${flow.length} 行`);
  }
  flow.forEach((step, i) => {
    const label = step?.label;
    const value = step?.value;
    if (!isNonEmptyString(label) || !isNonEmptyString(value)) {
      fail(`讲述脉络第 ${i + 1} 条`, "label/value 为空（检查是否用了半角 | 而非全角 ｜）");
    } else if ([...label].length !== 4) {
      warn(`讲述脉络第 ${i + 1} 条`, `标签 "${label}" 为 ${[...label].length} 字（新故事须为严格四字）`);
    }
  });

  const panel = story.panel ?? {};
  if (isNonEmptyString(panel.child_spotlight)) ok("儿童提示语", "已填");
  else fail("儿童提示语", "panel.child_spotlight 为空（地图页 儿童提示语 小节）");

  const countChecks = [
    ["亲子追问", panel.parent_prompt, 3],
    ["史料性质边界", panel.source_boundary, 1],
    ["记忆锚点", panel.memory_anchors, 1],
    ["阅读抓手", panel.reading_keys, 1],
    ["地图阅读步骤", panel.map_focus, 1],
    ["年度标签", panel.year_tags, 1],
  ];
  for (const [label, arr, min] of countChecks) {
    const n = Array.isArray(arr) ? arr.length : 0;
    if (n < min) fail(label, `${n} 条（至少 ${min}）`);
    else ok(label, `${n} 条`);
  }
  (panel.reading_keys ?? []).forEach((item, i) => {
    if (!isNonEmptyString(item?.label) || !isNonEmptyString(item?.value)) {
      fail(`阅读抓手第 ${i + 1} 条`, "label/value 为空");
    }
  });

  const scene = story.scene ?? {};
  for (const key of ["deck", "map_headline", "map_headline_en", "meta_label", "caption"]) {
    if (isNonEmptyString(scene[key])) ok(`场景 ${key}`, "已填");
    else fail(`场景 ${key}`, "为空（地图计划页对应小节缺失）");
  }
  if (isNonEmptyString(scene.caption) && scene.caption.includes("`")) {
    fail("场景 caption", "地图注脚含裸反引号 `，请移除 Markdown 行内代码标记");
  }

  const markers = scene.markers ?? [];
  if (markers.length === 0) fail("场景标记", "0 个（至少 1 个 capital）");
  else {
    const caps = markers.filter((m) => m?.kind === "capital").length;
    if (caps === 0) warn("场景标记", `${markers.length} 个，但没有 capital 主落点`);
    else ok("场景标记", `${markers.length} 个（capital ${caps}）`);
    markers.forEach((m, i) => {
      if (!isNonEmptyString(m?.subtitle)) fail(`场景标记第 ${i + 1} 个`, "副标题为空");
      if (!["capital", "uprising"].includes(m?.kind)) {
        warn(`场景标记第 ${i + 1} 个`, `kind = ${m?.kind}（现行取值 capital/uprising）`);
      }
    });
  }

  const legend = scene.legend ?? [];
  if (legend.length === 0) fail("图例", "为空");
  else ok("图例", `${legend.length} 项`);
  legend.forEach((item, i) => {
    if (!isNonEmptyString(item?.key) || !isNonEmptyString(item?.label)) {
      fail(`图例第 ${i + 1} 项`, "key/label 为空（格式应为 `- key｜label`）");
    }
  });

  if (isNonEmptyString(story?.event?.result)) ok("事件结果", `${story.event.result.length} 字`);
  else fail("事件结果", "为空（event 页 ## 结果）");
  if (isNonEmptyString(story?.event?.importance)) ok("事件意义", `${story.event.importance.length} 字`);
  else fail("事件意义", "为空（event 页 ## 为什么重要）");

  const pageIds = story?.sources?.page_ids ?? [];
  const rawFiles = story?.sources?.raw_files ?? [];
  const bibliography = story?.sources?.bibliography ?? [];
  if (pageIds.length === 0) fail("来源页", "sources.page_ids 为空");
  else ok("来源页", `${pageIds.length} 页`);
  if (rawFiles.length === 0) fail("来源原始文件", "sources.raw_files 为空");
  else ok("来源原始文件", `${rawFiles.length} 个`);
  if (bibliography.length === 0) fail("主轴原典落款", "sources.bibliography 为空");
  else ok("主轴原典落款", bibliography.join("、"));

  // 5. Geo consistency
  const places = story.places ?? [];
  const placesById = new Map();
  if (places.length === 0) fail("地点", "0 个（至少 1 个）");
  else ok("地点", `${places.length} 个`);

  for (const place of places) {
    const label = `地点 ${place?.name ?? place?.id}`;
    if (!isNonEmptyString(place?.id)) {
      fail(label, "缺 id");
      continue;
    }
    placesById.set(place.id, place);
    if (!isNum(place.lat) || !isNum(place.lng)) {
      fail(label, `lat/lng 非数字（lat=${place.lat} lng=${place.lng}）`);
      continue;
    }
    if (place.lat < BBOX.latMin || place.lat > BBOX.latMax) {
      fail(label, `lat=${place.lat} 超出中国范围 ${BBOX.latMin}-${BBOX.latMax}（经纬度写反？）`);
    }
    if (place.lng < BBOX.lngMin || place.lng > BBOX.lngMax) {
      fail(label, `lng=${place.lng} 超出中国范围 ${BBOX.lngMin}-${BBOX.lngMax}（经纬度写反？）`);
    }
    if (!isNonEmptyString(place.map_label)) warn(label, "map_label 为空");
    if (!["high", "medium", "low"].includes(place.certainty)) {
      warn(label, `certainty=${place.certainty}（应为 high/medium/low）`);
    }
  }

  markers.forEach((m, i) => {
    if (!placesById.has(m?.place_id)) {
      fail(`场景标记第 ${i + 1} 个`, `place_id=${m?.place_id} 不在 story.places（event 页 places 未登记？）`);
    }
  });

  const features = scene?.geojson?.features ?? [];
  if (features.length === 0) {
    fail("场景几何", "0 个 feature");
  } else {
    const kinds = features.map((f) => f?.geometry?.type);
    const badKind = kinds.filter((t) => !["LineString", "MultiLineString"].includes(t));
    if (badKind.length > 0) {
      fail(
        "场景几何线型",
        `出现非路线几何 ${[...new Set(badKind)].join(",")}（只允许 LineString/MultiLineString，禁止 Polygon）`,
      );
    } else {
      ok("场景几何线型", [...new Set(kinds)].join(","));
    }

    const allCoords = [];
    for (const feature of features) {
      const geometry = feature?.geometry;
      const lines =
        geometry?.type === "MultiLineString" ? geometry.coordinates : [geometry?.coordinates];
      for (const line of lines) {
        if (!Array.isArray(line) || line.length < 2) continue;
        if (line.length < 3) warn("场景几何顶点数", `一条线只有 ${line.length} 个顶点（建议 3-6）`);
        for (const pair of line) {
          if (!Array.isArray(pair) || pair.length < 2) continue;
          const [lng, lat] = pair;
          allCoords.push({ lng, lat });
          if (!isNum(lng) || !isNum(lat)) {
            fail("场景几何坐标", `坐标非数字: ${JSON.stringify(pair)}`);
            continue;
          }
          if (lat < BBOX.latMin || lat > BBOX.latMax) {
            fail("场景几何坐标", `纬度 ${lat} 超范围——GeoJSON 是 [lng, lat]，可能写反`);
          }
          if (lng < BBOX.lngMin || lng > BBOX.lngMax) {
            fail("场景几何坐标", `经度 ${lng} 超范围`);
          }
        }
      }
    }

    const bounds = scene.bounds;
    if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(isNum)) {
      fail("map_bounds", `应为 [west, south, east, north] 四个数字，实际 ${JSON.stringify(bounds)}`);
    } else {
      const [west, south, east, north] = bounds;
      const points = [
        ...places.filter((p) => isNum(p.lat) && isNum(p.lng)).map((p) => ({ lng: p.lng, lat: p.lat })),
        ...allCoords,
      ];
      const outside = points.filter(
        (p) => p.lng < west - 0.01 || p.lng > east + 0.01 || p.lat < south - 0.01 || p.lat > north + 0.01,
      );
      if (outside.length > 0) {
        fail("map_bounds 覆盖", `${outside.length} 个落点在 bounds 之外（相机打开会切掉落点）`);
      } else {
        ok("map_bounds 覆盖", `[${bounds.join(", ")}] 覆盖全部 ${points.length} 个点`);
      }
    }
  }

  // 6. Narration status honesty
  const narration = story.narration_status;
  if (narration === "placeholder") {
    ok("口述状态", "placeholder（占位待回填，站点显示「等待真实录音」——这是正确状态）");
  } else if (narration === "recorded") {
    ok("口述状态", "recorded（确认已有真实转写，不是代笔内容冒充）");
  } else if (narration === "unknown" && storyId === "story_000_xiang_yu_wujiang") {
    ok("口述状态", "unknown（story_000 历史遗留基线：含早期儿童反馈记录，保持 honest unknown）");
  } else {
    warn("口述状态", `${narration}（缺小星星讲述 source 页；新录入故事应建成 placeholder）`);
  }

  return finish();
}

// ---------------------------------------------------------------- Footprint verification

function flattenCoordinates(geometry) {
  if (!geometry || !Array.isArray(geometry.coordinates)) return [];
  const points = [];
  const walk = (node) => {
    if (!Array.isArray(node)) return;
    if (node.length >= 2 && typeof node[0] === "number" && typeof node[1] === "number") {
      points.push([node[0], node[1]]);
      return;
    }
    for (const child of node) walk(child);
  };
  walk(geometry.coordinates);
  return points;
}

function parseCatalogMarkdownTable(markdown, catalogRel) {
  let body;
  try {
    ({ body } = parseFrontmatter(markdown));
  } catch {
    return { ok: false, reason: `${catalogRel} 解析失败：缺少合法 frontmatter 块` };
  }
  const sections = parseMarkdownSections(body);
  if (!sections.has("诗目与系年")) {
    return { ok: false, reason: `${catalogRel} 解析失败：缺少「## 诗目与系年」小节` };
  }

  const sectionLines = (sections.get("诗目与系年") ?? "")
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

function verifyPoemCatalog({ wikiRoot, repoRoot, person, personRel }) {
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
  const personPageRel = displayPath(repoRoot, personPagePath);
  const catalogPagePath = path.join(wikiRoot, "wiki", "sources", `${name}-诗目与系年.md`);
  const catalogRel = displayPath(repoRoot, catalogPagePath);

  if (!fs.existsSync(personPagePath)) {
    return [
      {
        level: "fail",
        label: "诗目与系年",
        detail: `找不到人物页 ${personPageRel}（人物页文件名须为 <name>.md，或导出产物已过期，spec §10.1 / §10.9）`,
      },
    ];
  }

  let personBody;
  try {
    ({ body: personBody } = parseFrontmatter(fs.readFileSync(personPagePath, "utf8")));
  } catch {
    return [
      {
        level: "fail",
        label: "诗目与系年",
        detail: `${personPageRel} 解析失败：缺少合法 frontmatter 块`,
      },
    ];
  }
  const personSections = parseMarkdownSections(personBody);
  const footprintTableLines = (personSections.get("足迹") ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("|"));
  const personPageHasStops = footprintTableLines.length >= 3;
  const stops = Array.isArray(person?.stops) ? person.stops : [];
  const hasStops = personPageHasStops || Boolean(person?.has_footprint) || stops.length > 0;
  const ownedPoemIds = Array.isArray(person?.poem_ids) ? person.poem_ids : [];

  if (!fs.existsSync(catalogPagePath)) {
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

function verifySingleFootprint(rawId, ctx) {
  const { strict, wikiRoot, outputDir, siteDir, repoRoot } = ctx;
  const personId = rawId.startsWith("person_") ? rawId : `person_${rawId}`;
  const personRel = `06_Exports/json/${personId}.json`;
  const poemRel = (poemId) => `06_Exports/json/${poemId}.json`;
  const siteRel = (name) => `site/public/data/generated/${name}`;

  const checks = [];
  const add = (level, label, detail = "", options = {}) =>
    checks.push({ level, label, detail, ...options });
  const ok = (label, detail) => add("ok", label, detail);
  const warn = (label, detail, options) => add("warn", label, detail, options);
  const fail = (label, detail) => add("fail", label, detail);

  const finish = () =>
    finalizeReport(
      `人物足迹 Web 数据完整性验收 · ${personId}`,
      checks,
      strict,
      "地图与抽屉所需数据完整",
      { noteTolerated: true },
    );

  // 1. Person artifact + search_keys
  const personFile = `${personId}.json`;
  const personPath = path.join(outputDir, personFile);
  if (!fs.existsSync(personPath)) {
    fail(
      "人物产物存在",
      `${personRel} 不存在（在 ${outputDir} 里找不到；先跑 npm run export:history）`,
    );
    return finish();
  }
  ok("人物产物存在", personFile);

  const personParsed = readJsonSafe(personPath);
  if (!personParsed.ok) {
    fail(
      "产物 JSON 语法错误",
      `${displayPath(repoRoot, personPath)}: ${personParsed.error.message}（产物不是合法 JSON）`,
    );
    return finish();
  }
  const person = personParsed.value;
  const searchKeys = Array.isArray(person.search_keys) ? person.search_keys : [];

  if (searchKeys.length === 0) {
    fail("search_keys", `${personRel} search_keys 为空（人物页缺 aliases/courtesy_name？检索会永远命不中）`);
  } else if (!searchKeys.includes(person.name)) {
    fail("search_keys", `${personRel} search_keys 不含 name "${person.name}"（检索按 search_keys 匹配）`);
  } else if (searchKeys[0] !== person.name) {
    fail("search_keys", `${personRel} search_keys[0] 必须是 name "${person.name}"，实际 "${searchKeys[0]}"`);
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
    ok(
      "has_footprint 与站点数一致",
      person.has_footprint ? `true（${stops.length} 站）` : "false（零站降级：不锁年、不画线）",
    );
  }

  // 2. Stop coordinates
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

  // 3. Poem artifacts referenced by stops
  const poemIdsInOrder = [];
  const pushPoemId = (id) => {
    if (isNonEmptyString(id) && !poemIdsInOrder.includes(id)) poemIdsInOrder.push(id);
  };

  for (let index = 0; index < stops.length; index += 1) {
    const stop = stops[index];
    const place = stop?.place ?? {};
    const stopName = `${stop?.year ?? "?"} ${place.name ?? `#${index + 1}`}`;
    const label = `站点 ${stopName} 的诗页`;
    const field = `${personRel} stops[${index}].poem_id`;
    if (stop?.kind === "narrative") {
      if (isNonEmptyString(stop?.poem_id)) {
        fail(`骨架站 ${stopName} 的诗列`, `${field} 不应有值，实际 "${stop.poem_id}"`);
      }
      continue;
    }
    if (stop?.kind !== "poem") {
      fail(label, `${personRel} stops[${index}].kind = ${JSON.stringify(stop?.kind)}（应为 poem / narrative）`);
      continue;
    }
    if (!isNonEmptyString(stop.poem_id)) {
      fail(label, `${field} 缺失（诗文站必须引用诗页）`);
      continue;
    }
    pushPoemId(stop.poem_id);
    const poemPath = path.join(outputDir, `${stop.poem_id}.json`);
    if (!fs.existsSync(poemPath)) {
      fail(label, `${field} = ${stop.poem_id}，但 ${poemRel(stop.poem_id)} 不存在（诗页未导出？）`);
      continue;
    }
    const poemParsed = readJsonSafe(poemPath);
    if (!poemParsed.ok) {
      fail(
        "产物 JSON 语法错误",
        `${displayPath(repoRoot, poemPath)}: ${poemParsed.error.message}（产物不是合法 JSON）`,
      );
      return finish();
    }
    const poem = poemParsed.value;
    if (poem.author_id !== personId) {
      fail(label, `${poemRel(stop.poem_id)} author_id = ${poem.author_id}，应为 ${personId}`);
      continue;
    }
    ok(label, `${stop.poem_id} · 作者 ${poem.author_name ?? poem.author_id}`);
  }

  for (const poemId of Array.isArray(person.poem_ids) ? person.poem_ids : []) pushPoemId(poemId);

  // 4. Poem lines & base_text
  if (poemIdsInOrder.length === 0) {
    warn("诗正文", "该人物没有任何诗页（poem_ids 与站点均为空）", { toleratedUnderStrict: true });
  }

  for (const poemId of poemIdsInOrder) {
    const poemPath = path.join(outputDir, `${poemId}.json`);
    if (!fs.existsSync(poemPath)) {
      fail(`诗正文 ${poemId}`, `${poemRel(poemId)} 不存在（poem_ids 引用了未导出的诗）`);
      continue;
    }
    const poemParsed = readJsonSafe(poemPath);
    if (!poemParsed.ok) {
      fail(
        "产物 JSON 语法错误",
        `${displayPath(repoRoot, poemPath)}: ${poemParsed.error.message}（产物不是合法 JSON）`,
      );
      return finish();
    }
    const poem = poemParsed.value;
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

    const baseText = typeof poem.base_text === "string" ? poem.base_text.trim() : "";
    if (baseText.length === 0) {
      problems.push(`${rel} base_text 为空（必须写明底本与核对状态）`);
    } else if (!baseText.includes("汇编") && !baseText.includes("底本")) {
      problems.push(`${rel} base_text 未写明底本（应含「汇编」或「底本」）：${JSON.stringify(baseText)}`);
    } else if (!baseText.includes("核对")) {
      problems.push(`${rel} base_text 未写明核对状态（应含「核对」）：${JSON.stringify(baseText)}`);
    }

    const isOutsideBaseText = baseText.includes("非 75+80 底本");
    const claimsVerified = baseText.includes("已逐字核对");
    const hasPrintedPage = /p\.\s*\d+/.test(baseText);
    if (isOutsideBaseText) {
      if (!baseText.includes("待逐字核对")) {
        problems.push(`${rel} base_text 声明「非 75+80 底本」时必须写「待逐字核对」：${JSON.stringify(baseText)}`);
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

    if (poem.author_id !== personId) {
      problems.push(`${rel} author_id = ${JSON.stringify(poem.author_id)}，应为 ${personId}`);
    }

    if (problems.length > 0) fail(`诗正文 ${poemId}`, problems.join("；"));
    else ok(`诗正文 ${poemId}`, `${lines.length} 行，句末全角标点，base_text 已写明底本与核对`);
  }

  // 5/6/7. Route geometry & alignment
  const route = person.route ?? {};
  const features = Array.isArray(route.features) ? route.features : [];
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

    const geometryProblems = [];
    features.forEach((feature, featureIndex) => {
      const geometry = feature?.geometry;
      const position = `${personRel} route.features[${featureIndex}]`;
      if (!geometry || !Array.isArray(geometry.coordinates)) {
        geometryProblems.push(`${position}.geometry.coordinates 缺失`);
        return;
      }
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
            geometryProblems.push(`${linePosition}[${vertexIndex}] 不是有限数对：${JSON.stringify(vertex)}`);
          }
        });
      });
    });

    if (geometryProblems.length > 0) {
      fail("route 线段结构", `${geometryProblems.length} 处问题：${geometryProblems.slice(0, 6).join("；")}`);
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

  const routePointsAll = features.flatMap((feature) => flattenCoordinates(feature?.geometry));
  const connectedPointKeys = new Set(connectedPoints.map(([lng, lat]) => `${lng},${lat}`));
  if (excludedEntries.length === 0) {
    ok("低可信站不连线", "未出现 connects=false 的站");
  } else {
    const leaked = excludedEntries.filter(({ stop }) => {
      const key = `${stop?.place?.lng},${stop?.place?.lat}`;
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

  if (features.length > 0) {
    const typesOk = features.every((feature) => feature?.geometry?.type === "MultiLineString");
    const structureOk = !checks.some((r) => r.level === "fail" && r.label === "route 线段结构");

    if (!typesOk || !structureOk) {
      warn("分段与站点对齐", "线型/结构已有硬失败，跳过段比对（先修上面的失败项）");
    } else {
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
      const covered = new Map();
      let lineCount = 0;

      features.forEach((feature, featureIndex) => {
        const segment = feature?.properties?.segment;
        const featureField = `${personRel} route.features[${featureIndex}]`;
        if (segment !== "solid" && segment !== "dashed") {
          problems.push(`${featureField}.properties.segment = ${JSON.stringify(segment)}（应为 solid / dashed）`);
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

  // 8. Site sync parity (skippable via siteDir: null)
  if (siteDir !== null) {
    const syncTargets = [personFile, ...poemIdsInOrder.map((poemId) => `${poemId}.json`)];
    const synced = syncTargets.filter((name) => fs.existsSync(path.join(siteDir, name)));
    const syncScript = path.resolve(wikiRoot, "..", "site", "scripts", "sync-history-data.mjs");
    const syncWhitelistHasFootprint =
      fs.existsSync(syncScript) && fs.readFileSync(syncScript, "utf8").includes("poem_");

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
        const exportPath = path.join(outputDir, name);
        if (!fs.existsSync(exportPath)) {
          exportMissing.push(name);
          continue;
        }
        const exported = fs.readFileSync(exportPath);
        const copied = fs.readFileSync(path.join(siteDir, name));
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
  }

  // 9. Poem catalog check (§10.9)
  for (const item of verifyPoemCatalog({ wikiRoot, repoRoot, person, personRel })) {
    add(item.level, item.label, item.detail, item.options);
  }

  return finish();
}

export async function verifyFootprint(personId, opts = {}) {
  const strict = Boolean(opts.strict);
  const resolved = resolvePaths(opts);
  if (!fs.existsSync(resolved.outputDir)) {
    return usageErrorReport(`导出目录不存在: ${resolved.outputDir}（先跑 npm run export:history）`);
  }

  const ctx = { strict, ...resolved };

  if (isNonEmptyString(personId)) {
    return verifySingleFootprint(personId.trim(), ctx);
  }

  // No-arg batch verification: check every exported person_*.json with has_footprint === true.
  const personFiles = listJson(resolved.outputDir).filter((name) => /^person_.+\.json$/.test(name));
  const targets = [];
  const loadErrors = [];

  for (const name of personFiles) {
    const parsed = readJsonSafe(path.join(resolved.outputDir, name));
    if (!parsed.ok) {
      loadErrors.push({
        level: "fail",
        label: `产物 JSON ${name}`,
        detail: `${displayPath(resolved.repoRoot, path.join(resolved.outputDir, name))}: ${parsed.error.message}`,
      });
      continue;
    }
    if (parsed.value?.has_footprint === true) {
      targets.push(parsed.value.person_id ?? name.replace(/\.json$/, ""));
    }
  }

  targets.sort();
  const checks = [...loadErrors];
  const reports = [];
  for (const targetId of targets) {
    const rep = verifySingleFootprint(targetId, ctx);
    reports.push({ id: targetId, rep });
    if (rep.ok) {
      checks.push({ level: "ok", label: targetId, detail: "PASS" });
    } else {
      const bad = rep.checks
        .filter((c) => c.level === "fail" || (strict && c.level === "warn" && !c.toleratedUnderStrict))
        .map((c) => `${c.label}: ${c.detail}`);
      checks.push({ level: "fail", label: targetId, detail: bad.join("；") });
    }
  }

  if (targets.length === 0 && loadErrors.length === 0) {
    checks.push({ level: "warn", label: "足迹人物", detail: "未发现 has_footprint=true 的人物产物" });
  }

  return finalizeReport(
    `人物足迹全量完整性验收 · ${targets.length} 位有足迹诗人`,
    checks,
    strict,
    `全部 ${targets.length} 位有足迹诗人数据完整`,
  );
}
