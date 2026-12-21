import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildPre403MilestonesGeoJson,
  validatePre403Frontmatter,
} from "../scripts/pre403-milestone-parser.mjs";
import { exportHistory } from "../scripts/knowledge-compiler/index.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WIKI_ROOT = path.resolve(__dirname, "..");

function validRow(overrides = {}) {
  return {
    dynasty: "chunqiu",
    "年份": "-770",
    source_key: "chunqiu:-770:1",
    "事件摘要": "周平王东迁洛邑，东周与春秋时期开启；秦襄公护送有功始列为诸侯",
    headline_en: "King Ping of Zhou moves the capital east to Luoyi, beginning the Eastern Zhou and Spring and Autumn period; Duke Xiang of Qin is elevated to feudal lord.",
    "古地名": "洛邑（洛阳）",
    site_en: "Luoyi (Luoyang)",
    lng: "112.45",
    lat: "34.62",
    "考据备注": "东周王城故址，今河南洛阳",
    ...overrides,
  };
}

test("正常解析 chunqiu 与预留 sandai 行：输出与上游 milestones.geojson 同构且按年与 source_key 升序", () => {
  const result = buildPre403MilestonesGeoJson([
    validRow({
      dynasty: "chunqiu",
      "年份": "-632",
      source_key: "chunqiu:-632:2",
      "事件摘要": "同年第二条示例",
      headline_en: "Second event in the same year",
      "古地名": "城濮（鄄城）",
      site_en: "Chengpu (Juancheng)",
      lng: "115.39",
      lat: "35.45",
    }),
    validRow({
      dynasty: "chunqiu",
      "年份": "-632",
      source_key: "chunqiu:-632:1",
      "事件摘要": "城濮之战：晋文公退避三舍大破楚军",
      headline_en: "Battle of Chengpu",
      "古地名": "城濮（鄄城）",
      site_en: "Chengpu (Juancheng)",
      lng: "115.39",
      lat: "35.45",
    }),
    validRow({
      dynasty: "sandai",
      "年份": "-1046",
      source_key: "sandai:-1046:1",
      "事件摘要": "武王伐纣，牧野之战灭商建周",
      headline_en: "Battle of Muye",
      "古地名": "牧野",
      site_en: "Muye",
      lng: "114.28",
      lat: "35.33",
    }),
  ]);

  assert.equal(result.type, "FeatureCollection");
  assert.equal(result.features.length, 3);
  assert.deepEqual(
    result.features.map((f) => f.properties.source_key),
    ["sandai:-1046:1", "chunqiu:-632:1", "chunqiu:-632:2"],
  );
  assert.deepEqual(result.features[1], {
    type: "Feature",
    geometry: { type: "Point", coordinates: [115.39, 35.45] },
    properties: {
      dynasty: "chunqiu",
      headline: "城濮之战：晋文公退避三舍大破楚军",
      headline_en: "Battle of Chengpu",
      site: "城濮（鄄城）",
      site_en: "Chengpu (Juancheng)",
      source_key: "chunqiu:-632:1",
      year: -632,
    },
  });
  assert.equal("考据备注" in result.features[1].properties, false);
});

test("lng 与 lat 均为 — 或留空时输出 geometry: null（无定论诚实降级）", () => {
  const result = buildPre403MilestonesGeoJson([
    validRow({ source_key: "chunqiu:-770:1", lng: "—", lat: "—" }),
    validRow({ source_key: "chunqiu:-770:2", lng: "", lat: "" }),
  ]);
  assert.equal(result.features[0].geometry, null);
  assert.equal(result.features[1].geometry, null);
});

test("lng 或 lat 仅填一列时抛错", () => {
  assert.throws(
    () => buildPre403MilestonesGeoJson([validRow({ lng: "112.45", lat: "" })]),
    /经纬度/,
  );
  assert.throws(
    () => buildPre403MilestonesGeoJson([validRow({ lng: "—", lat: "34.62" })]),
    /经纬度/,
  );
});

test("非法 dynasty（如 zhanguo）抛错", () => {
  assert.throws(
    () => buildPre403MilestonesGeoJson([validRow({ dynasty: "zhanguo", source_key: "zhanguo:-403:1", "年份": "-403" })]),
    /dynasty/,
  );
});

test("年份非整数、为 0 或超出对应朝代带范围抛错", () => {
  assert.throws(() => buildPre403MilestonesGeoJson([validRow({ "年份": "-770.5" })]), /年份/);
  assert.throws(() => buildPre403MilestonesGeoJson([validRow({ "年份": "0" })]), /年份/);
  assert.throws(
    () => buildPre403MilestonesGeoJson([validRow({ dynasty: "chunqiu", "年份": "-771", source_key: "chunqiu:-771:1" })]),
    /范围/,
  );
  assert.throws(
    () => buildPre403MilestonesGeoJson([validRow({ dynasty: "chunqiu", "年份": "-403", source_key: "chunqiu:-403:1" })]),
    /范围/,
  );
  assert.throws(
    () => buildPre403MilestonesGeoJson([validRow({ dynasty: "sandai", "年份": "-770", source_key: "sandai:-770:1" })]),
    /范围/,
  );
});

test("source_key 缺失、格式不符或重复抛错", () => {
  assert.throws(() => buildPre403MilestonesGeoJson([validRow({ source_key: "" })]), /source_key/);
  assert.throws(() => buildPre403MilestonesGeoJson([validRow({ source_key: "chunqiu:-771:1" })]), /source_key/);
  assert.throws(() => buildPre403MilestonesGeoJson([validRow({ source_key: "chunqiu:-770:0" })]), /source_key/);
  assert.throws(
    () => buildPre403MilestonesGeoJson([validRow(), validRow()]),
    /重复/,
  );
});

test("必填文本字段为空抛错", () => {
  for (const field of ["事件摘要", "headline_en", "古地名", "site_en"]) {
    assert.throws(
      () => buildPre403MilestonesGeoJson([validRow({ [field]: "  " })]),
      new RegExp(field),
    );
  }
});

test("经纬度越界或写反抛错（须满足 18<=lat<=54 且 73<=lng<=135）", () => {
  assert.throws(() => buildPre403MilestonesGeoJson([validRow({ lng: "34.62", lat: "112.45" })]), /越界/);
  assert.throws(() => buildPre403MilestonesGeoJson([validRow({ lng: "140", lat: "34.62" })]), /越界/);
  assert.throws(() => buildPre403MilestonesGeoJson([validRow({ lng: "112.45", lat: "12" })]), /越界/);
});

test("validatePre403Frontmatter：仅接受 draft / ai_generated / human_reviewed 闭集", () => {
  for (const status of ["draft", "ai_generated", "human_reviewed"]) {
    assert.equal(validatePre403Frontmatter({ review_status: status }), status);
  }
  for (const bad of ["reviewed", "published", "", undefined]) {
    assert.throws(() => validatePre403Frontmatter({ review_status: bad }), /review_status/);
  }
});

test("端到端：runExport 对真实 wiki 产出 pre403-milestones.geojson（32 条 chunqiu 事件）", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "pre403-export-"));
  try {
    await exportHistory({ wikiRoot: WIKI_ROOT, outputDir: tmpDir, scope: "stories" });
    const raw = await readFile(path.join(tmpDir, "pre403-milestones.geojson"), "utf8");
    const fc = JSON.parse(raw);

    assert.equal(fc.type, "FeatureCollection");
    assert.equal(fc.features.length, 32);
    assert.equal(fc.features[0].properties.year, -770);
    assert.equal(fc.features[0].properties.source_key, "chunqiu:-770:1");
    assert.equal(fc.features[31].properties.year, -453);
    assert.equal(fc.features[31].properties.source_key, "chunqiu:-453:1");

    const seen = new Set();
    for (const f of fc.features) {
      assert.equal(f.type, "Feature");
      assert.equal(f.properties.dynasty, "chunqiu");
      assert.ok(Number.isInteger(f.properties.year));
      assert.ok(f.properties.year >= -770 && f.properties.year <= -404);
      assert.ok(f.properties.headline.length > 0);
      assert.ok(f.properties.headline_en.length > 0);
      assert.ok(f.properties.site.length > 0);
      assert.ok(f.properties.site_en.length > 0);
      assert.ok(!seen.has(f.properties.source_key));
      seen.add(f.properties.source_key);
      assert.equal(f.geometry.type, "Point");
      const [lng, lat] = f.geometry.coordinates;
      assert.ok(lng >= 73 && lng <= 135, `lng out of range for ${f.properties.source_key}: ${lng}`);
      assert.ok(lat >= 18 && lat <= 54, `lat out of range for ${f.properties.source_key}: ${lat}`);
    }
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});
