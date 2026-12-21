#!/usr/bin/env node
/**
 * verify-story-export.mjs · 单故事「Web 数据完整性」验收器
 *
 * 用法：
 *   cd wiki && npm run verify:story -- story_017_ma_su_shi_jieting
 *   cd wiki && node scripts/verify-story-export.mjs story_017_ma_su_shi_jieting --strict
 *
 * 职责边界：exporter（export-history-data.ts）负责「结构合法性」（zod / 必备小节 /
 * 映射表 / 时间线年份）；本脚本负责「喂给网站的字段是否真的齐全且自洽」——即
 * 渲染器实际读取的 narration_flow / panel / scene.* / timeline，以及
 * 导出产物与 site/public/data/generated 同步副本是否一致。
 *
 * 退出码：0 全部通过（允许 warn）；1 存在 fail；2 用法错误。
 * --strict：把 warn 也当作失败（发布前建议开）。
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

const results = [];
const add = (level, label, detail = "") => results.push({ level, label, detail });
const ok = (label, detail) => add("ok", label, detail);
const warn = (label, detail) => add("warn", label, detail);
const fail = (label, detail) => add("fail", label, detail);

const isNonEmptyString = (v) => typeof v === "string" && v.trim().length > 0;
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function listJson(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((name) => name.endsWith(".json")).sort();
}

function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ---------------------------------------------------------------- 主流程

const argv = process.argv.slice(2);
const strict = argv.includes("--strict");
const storyId = argv.find((arg) => !arg.startsWith("--"));

if (!storyId) {
  console.error("用法: node scripts/verify-story-export.mjs <story_id> [--strict]");
  console.error("示例: node scripts/verify-story-export.mjs story_005_wang_mei_zhi_ke");
  process.exit(2);
}

if (!fs.existsSync(EXPORT_DIR)) {
  console.error(`导出目录不存在: ${EXPORT_DIR}（先跑 npm run export:history）`);
  process.exit(2);
}

// ---- 1. 定位 story 产物 -------------------------------------------------

const storyFiles = listJson(EXPORT_DIR).filter((name) => /^story-\d+-.+\.json$/.test(name));
let storyFile = null;
let story = null;
for (const name of storyFiles) {
  const candidate = readJson(path.join(EXPORT_DIR, name));
  if (candidate?.story_id === storyId) {
    storyFile = name;
    story = candidate;
    break;
  }
}

if (!story) {
  fail("story 产物存在", `在 ${EXPORT_DIR} 里找不到 story_id = ${storyId} 的 story-*.json`);
  report();
  process.exit(1);
}
ok("story 产物存在", storyFile);

// ---- 2. event 产物 -----------------------------------------------------

const eventId = story?.event?.id;
const eventFiles = listJson(EXPORT_DIR).filter((name) => /^event_.+\.json$/.test(name));
let eventFile = null;
let eventJson = null;
for (const name of eventFiles) {
  const candidate = readJson(path.join(EXPORT_DIR, name));
  if (candidate?.id === eventId) {
    eventFile = name;
    eventJson = candidate;
    break;
  }
}
if (eventFile) ok("event 产物存在", eventFile);
else fail("event 产物存在", `找不到 id = ${eventId} 的 event_*.json`);

// ---- 3. site 同步副本 --------------------------------------------------

for (const name of [storyFile, eventFile].filter(Boolean)) {
  const synced = path.join(SITE_GENERATED, name);
  if (!fs.existsSync(synced)) {
    fail("site 同步副本", `${name} 未同步到 site/public/data/generated（跑 npm run sync:data）`);
    continue;
  }
  if (deepEqual(readJson(synced), readJson(path.join(EXPORT_DIR, name)))) {
    ok("site 同步副本", `${name} 内容一致`);
  } else {
    fail("site 同步副本", `${name} 与导出产物不一致（重新跑 npm run sync:data）`);
  }
}

const railPath = path.join(EXPORT_DIR, "timeline-rail.json");
const siteRailPath = path.join(SITE_GENERATED, "timeline-rail.json");
if (!fs.existsSync(railPath)) {
  fail("timeline-rail 存在", "06_Exports/json/timeline-rail.json 缺失");
} else {
  const rail = readJson(railPath);
  const milestone = (rail.milestones ?? []).find((m) => m?.story_id === storyId);
  if (!milestone) {
    fail("时间线点亮", `timeline-rail 里没有 story_id = ${storyId} 的 milestone（时间线行未填 story_id？）`);
  } else {
    ok("时间线点亮", `${milestone.milestone_id} · ${milestone.year} ${milestone.label}`);
    if (milestone.story_status === "recorded") ok("时间线状态", "story_status = recorded");
    else fail("时间线状态", `story_status = ${milestone.story_status}（应为 recorded）`);

    // 说明：story.timeline.label = event 标题；rail.label = 时间线「事件」列短名，
    // 两者本就允许不同（如「王戎道边苦李」vs「道边苦李」），不比较。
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

  if (fs.existsSync(siteRailPath)) {
    const siteRail = readJson(siteRailPath);
    const siteMilestone = (siteRail.milestones ?? []).find((m) => m?.story_id === storyId);
    if (siteMilestone) ok("site timeline-rail 已同步", siteMilestone.milestone_id);
    else fail("site timeline-rail 已同步", "site 侧 timeline-rail 里找不到该故事（跑 npm run sync:data）");
  }
}

// ---- 4. 渲染器真正读取的字段 -------------------------------------------

// 4a 讲述脉络（site/components/story-mind-map.jsx 读 narration_flow）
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

// 4b 右侧面板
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

// 4c 地图场景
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

// 4d 事件正文
if (isNonEmptyString(story?.event?.result)) ok("事件结果", `${story.event.result.length} 字`);
else fail("事件结果", "为空（event 页 ## 结果）");
if (isNonEmptyString(story?.event?.importance)) ok("事件意义", `${story.event.importance.length} 字`);
else fail("事件意义", "为空（event 页 ## 为什么重要）");

// 4e 来源
const pageIds = story?.sources?.page_ids ?? [];
const rawFiles = story?.sources?.raw_files ?? [];
const bibliography = story?.sources?.bibliography ?? [];
if (pageIds.length === 0) fail("来源页", "sources.page_ids 为空");
else ok("来源页", `${pageIds.length} 页`);
if (rawFiles.length === 0) fail("来源原始文件", "sources.raw_files 为空");
else ok("来源原始文件", `${rawFiles.length} 个`);
if (bibliography.length === 0) fail("主轴原典落款", "sources.bibliography 为空");
else ok("主轴原典落款", bibliography.join("、"));

// ---- 5. 地理自洽 -------------------------------------------------------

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
    fail("场景几何线型", `出现非路线几何 ${[...new Set(badKind)].join(",")}（只允许 LineString/MultiLineString，禁止 Polygon）`);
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

  // bounds 覆盖检查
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

// ---- 6. 口述状态诚实性 -------------------------------------------------

const narration = story.narration_status;
if (narration === "placeholder") {
  ok("口述状态", "placeholder（占位待回填，站点显示「等待真实录音」——这是正确状态）");
} else if (narration === "recorded") {
  ok("口述状态", "recorded（确认已有真实转写，不是代笔内容冒充）");
} else if (narration === "unknown" && storyId === "story_000_xiang_yu_wujiang") {
  // 历史遗留：story_000 早于后续 placeholder/recorded 口述制度，保持 honest unknown。
  ok("口述状态", "unknown（story_000 历史遗留基线：含早期儿童反馈记录，保持 honest unknown）");
} else {
  // 新录入故事必须建占位口述页，不允许停在 unknown。
  warn(
    "口述状态",
    `${narration}（缺小星星讲述 source 页；新录入故事应建成 placeholder）`,
  );
}

// ---- 输出 ---------------------------------------------------------------

function report() {
  const icon = { ok: "✓", warn: "!", fail: "✗" };
  const color = (level, text) =>
    process.stdout.isTTY
      ? `\u001b[${level === "ok" ? "32" : level === "warn" ? "33" : "31"}m${text}\u001b[0m`
      : text;

  console.log(`\n故事 Web 数据完整性验收 · ${storyId}\n${"─".repeat(56)}`);
  for (const r of results) {
    const head = `${icon[r.level]} ${r.label}`;
    console.log(`${color(r.level, head)}${r.detail ? ` — ${r.detail}` : ""}`);
  }
  const fails = results.filter((r) => r.level === "fail").length;
  const warns = results.filter((r) => r.level === "warn").length;
  console.log("─".repeat(56));
  console.log(`通过 ${results.filter((r) => r.level === "ok").length} · 提醒 ${warns} · 失败 ${fails}`);
  if (fails === 0 && (!strict || warns === 0)) {
    console.log(color("ok", "\nRESULT: PASS — 网站所需数据完整\n"));
  } else {
    console.log(color("fail", `\nRESULT: FAIL — ${fails} 项硬失败${strict && warns ? ` + ${warns} 项提醒(strict)` : ""}\n`));
  }
}

report();
process.exit(results.some((r) => r.level === "fail") || (strict && results.some((r) => r.level === "warn")) ? 1 : 0);
