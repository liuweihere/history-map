// T6 足迹图层 / marker 纯函数与 map-like 操作测试（spec 0001 §4.7）。
// 运行：cd site && node --test test/footprint-layers.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

import {
  FOOTPRINT_ROUTE_SOURCE,
  FOOTPRINT_ROUTE_SOLID_LAYER,
  FOOTPRINT_ROUTE_DASHED_LAYER,
  FOOTPRINT_ACTIVE_LEG_SOURCE,
  FOOTPRINT_ACTIVE_LEG_HALO_LAYER,
  FOOTPRINT_ACTIVE_LEG_LINE_LAYER,
  validFootprintStop,
  sampleFootprintArc,
  buildActiveFootprintLeg,
  applyActiveFootprintLeg,
  clearActiveFootprintLeg,
  applyFootprintRoute,
  clearFootprintRoute,
  keepFootprintRouteOnTop,
  createFootprintMarkerNode,
  groupFootprintStopsByCity,
  createFootprintCityMarkerNode,
} from "../lib/footprint-layers.js";

const dom = new JSDOM("<!DOCTYPE html><html><body></body></html>");
globalThis.document = dom.window.document;

function fakeMap() {
  const layers = [];
  const sources = new Map();
  return {
    layers,
    sources,
    getLayer: (id) => layers.find((l) => l.id === id) ?? null,
    getSource: (id) => sources.get(id) ?? null,
    addSource: (id, def) => sources.set(id, def),
    removeSource: (id) => sources.delete(id),
    addLayer: (def) => { layers.push(def); },
    removeLayer: (id) => {
      const i = layers.findIndex((l) => l.id === id);
      if (i >= 0) layers.splice(i, 1);
    },
    moveLayer: (id) => {
      const i = layers.findIndex((l) => l.id === id);
      if (i >= 0) layers.push(layers.splice(i, 1)[0]);
    },
  };
}

const route = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: { segment: "solid" }, geometry: { type: "MultiLineString", coordinates: [[[106.55, 29.56], [114.3, 30.59]]] } },
    { type: "Feature", properties: { segment: "dashed" }, geometry: { type: "MultiLineString", coordinates: [[[114.3, 30.59], [109.57, 31.04]]] } },
  ],
};

test("validFootprintStop：18–54 / 73–135 边界内通过，越界或缺失返回 false", () => {
  assert.equal(validFootprintStop({ place: { lng: 73, lat: 18 } }), true);
  assert.equal(validFootprintStop({ place: { lng: 135, lat: 54 } }), true);
  assert.equal(validFootprintStop({ place: { lng: 72.9, lat: 30 } }), false);
  assert.equal(validFootprintStop({ place: { lng: 110, lat: 54.1 } }), false);
  assert.equal(validFootprintStop({ place: { lng: NaN, lat: 30 } }), false);
  assert.equal(validFootprintStop({}), false);
  assert.equal(validFootprintStop(null), false);
});

test("applyFootprintRoute：加 source + 实/虚两个 line layer，按 segment 过滤", () => {
  const map = fakeMap();
  assert.equal(applyFootprintRoute(map, route), true);
  assert.equal(map.sources.get(FOOTPRINT_ROUTE_SOURCE)?.type, "geojson");
  const solid = map.layers.find((l) => l.id === FOOTPRINT_ROUTE_SOLID_LAYER);
  const dashed = map.layers.find((l) => l.id === FOOTPRINT_ROUTE_DASHED_LAYER);
  assert.ok(solid && dashed, "两个图层都存在");
  assert.deepEqual(solid.filter, ["==", ["get", "segment"], "solid"]);
  assert.deepEqual(dashed.filter, ["==", ["get", "segment"], "dashed"]);
  assert.equal(solid.paint["line-color"], "#A33A2B");
  assert.equal(solid.paint["line-width"], 2.5);
  assert.equal(dashed.paint["line-width"], 2);
  assert.deepEqual(dashed.paint["line-dasharray"], [1.5, 2.5]);
});

test("applyFootprintRoute：空路线不加图层；重复调用先清理再添加（幂等）", () => {
  const map = fakeMap();
  assert.equal(applyFootprintRoute(map, { type: "FeatureCollection", features: [] }), false);
  assert.equal(map.layers.length, 0);
  applyFootprintRoute(map, route);
  applyFootprintRoute(map, route);
  assert.equal(map.layers.filter((l) => l.id.startsWith("footprint-route-")).length, 2, "不叠加图层");
});

test("clearFootprintRoute：移除 source 与两个图层，无残留", () => {
  const map = fakeMap();
  applyFootprintRoute(map, route);
  clearFootprintRoute(map);
  assert.equal(map.getSource(FOOTPRINT_ROUTE_SOURCE), null);
  assert.equal(map.getLayer(FOOTPRINT_ROUTE_SOLID_LAYER), null);
  assert.equal(map.getLayer(FOOTPRINT_ROUTE_DASHED_LAYER), null);
});

test("keepFootprintRouteOnTop：把实/虚图层提到最上（存在才提）", () => {
  const map = fakeMap();
  applyFootprintRoute(map, route);
  map.addLayer({ id: "later-layer" });
  keepFootprintRouteOnTop(map);
  const ids = map.layers.map((l) => l.id);
  assert.equal(ids.at(-1), FOOTPRINT_ROUTE_DASHED_LAYER);
  assert.equal(ids.at(-2), FOOTPRINT_ROUTE_SOLID_LAYER);
});

test("createFootprintMarkerNode：地图上只显地名，年份进 aria-label", () => {
  const node = createFootprintMarkerNode({
    order: 2,
    year: 727,
    connects: true,
    kind: "poem",
    place: { name: "江夏" },
  });
  assert.match(node.className, /map-marker/);
  assert.match(node.className, /map-marker--footprint/);
  assert.equal(node.dataset.footprintOrder, "2");
  const label = node.querySelector(".map-marker__label");
  assert.match(label.textContent, /江夏/);
  assert.doesNotMatch(label.textContent, /727/, "年份不上地图（6-7 岁读不懂，且会抢地名的位）");
  assert.match(node.getAttribute("aria-label"), /江夏/);
  assert.match(node.getAttribute("aria-label"), /727/, "年份仍进读屏");
  assert.doesNotMatch(node.textContent, /年份不可考/);
});

test("createFootprintMarkerNode：low 站标「年份不可考」并带 data-certainty=low", () => {
  const node = createFootprintMarkerNode({
    order: 1,
    year: 700,
    connects: false,
    kind: "narrative",
    place: { name: "某地" },
  });
  assert.equal(node.dataset.certainty, "low");
  assert.match(node.textContent, /年份不可考/);
  assert.match(node.textContent, /无诗/);
});

test("createFootprintMarkerNode：标签挂在锚点盒内部（否则容器宽度漂移、标签飞出屏幕）", () => {
  const node = createFootprintMarkerNode({ order: 1, place: { name: "渝州" }, connects: true, kind: "poem" }, 0);
  const anchor = node.querySelector(".map-marker__anchor");
  const label = node.querySelector(".map-marker__label");
  assert.equal(label.parentElement, anchor, "label 必须是 anchor 的子节点");
  assert.equal(node.children.length, 1, "wrapper 只包一层锚点盒");
});

test("globals.css：足迹 marker 不得写 position，且必须做 11px 水平对齐补偿", async () => {
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const css = await readFile(
    fileURLToPath(new URL("../app/globals.css", import.meta.url)),
    "utf8",
  );
  const block = css.match(/\.map-marker--footprint \{[^}]*\}/)?.[0] ?? "";
  assert.ok(block, "找到 .map-marker--footprint 基础规则");
  assert.doesNotMatch(
    block,
    /(^|\s)position\s*:/,
    "写 position 会覆盖 .maplibregl-marker 的 absolute，让容器变成整图宽",
  );
  assert.match(
    block,
    /translate:\s*-11px\s+0/,
    "anchor:left 让圆点偏右 11px，必须水平补偿；垂直不要补（MapLibre 已 -50%）",
  );
});

test("createFootprintMarkerNode：纯 textContent，不注入 HTML", () => {
  const node = createFootprintMarkerNode({
    order: 1,
    year: 700,
    connects: true,
    kind: "poem",
    place: { name: "<img src=x onerror=alert(1)>" },
  });
  assert.equal(node.querySelector("img"), null, "不产生元素注入");
  assert.match(node.textContent, /<img src=x onerror=alert\(1\)>/);
});

test("sampleFootprintArc：往返同城自动向两侧分弧成环，curvature=0 退回直线弦", () => {
  const changan = [108.94, 34.26];
  const liangzhou = [102.64, 37.93];
  const straight = sampleFootprintArc(changan, liangzhou, 0);
  assert.deepEqual(straight, [changan, liangzhou]);

  const outbound = sampleFootprintArc(changan, liangzhou, 0.16, 20);
  const inbound = sampleFootprintArc(liangzhou, changan, 0.16, 20);
  assert.equal(outbound.length, 21);
  assert.deepEqual(outbound[0], changan);
  assert.deepEqual(outbound.at(-1), liangzhou);

  // 去程中点与返程中点必须分居直线弦两侧（不重合）
  const midChord = [(changan[0] + liangzhou[0]) / 2, (changan[1] + liangzhou[1]) / 2];
  const outMid = outbound[10];
  const inMid = inbound[10];
  const dot =
    (outMid[0] - midChord[0]) * (inMid[0] - midChord[0]) +
    (outMid[1] - midChord[1]) * (inMid[1] - midChord[1]);
  assert.ok(dot < 0, "往返弧中点向法线相反两侧偏移，形成可见往返环");
});

test("buildActiveFootprintLeg + applyActiveFootprintLeg：首站/不可连站为空，后续可连站高亮单段 MultiLineString", () => {
  const stops = [
    { order: 1, year: 724, connects: true, place: { name: "渝州", lng: 106.55, lat: 29.56 } },
    { order: 2, year: null, connects: false, place: { name: "金陵", lng: 118.78, lat: 32.06 } },
    { order: 3, year: 759, connects: true, place: { name: "白帝城", lng: 109.57, lat: 31.04 } },
  ];
  assert.equal(buildActiveFootprintLeg(stops, 1).features.length, 0, "首站无前序航段");
  assert.equal(buildActiveFootprintLeg(stops, 2).features.length, 0, "不可连站不画聚光航段");

  const leg3 = buildActiveFootprintLeg(stops, 3, 0.16);
  assert.equal(leg3.features.length, 1);
  assert.equal(leg3.features[0].geometry.type, "MultiLineString", "绝不输出 Polygon");
  assert.ok(leg3.features[0].geometry.coordinates[0].length > 2, "采样微弧点列");

  const map = fakeMap();
  applyFootprintRoute(map, route);
  assert.equal(applyActiveFootprintLeg(map, leg3), true);
  assert.ok(map.getLayer(FOOTPRINT_ACTIVE_LEG_HALO_LAYER));
  assert.ok(map.getLayer(FOOTPRINT_ACTIVE_LEG_LINE_LAYER));

  map.addLayer({ id: "later-polity-layer" });
  keepFootprintRouteOnTop(map);
  assert.equal(map.layers.at(-1).id, FOOTPRINT_ACTIVE_LEG_LINE_LAYER, "聚光航段始终置于最顶层");

  clearActiveFootprintLeg(map);
  assert.equal(map.getSource(FOOTPRINT_ACTIVE_LEG_SOURCE), null);
  assert.equal(map.getLayer(FOOTPRINT_ACTIVE_LEG_LINE_LAYER), null);
});

test("groupFootprintStopsByCity + createFootprintCityMarkerNode：同城重访合并路牌并支持逐程直达与轮转", () => {
  const stops = [
    { order: 1, year: 717, connects: true, place: { place_id: "p_ty", name: "太原", lng: 112.55, lat: 37.87 } },
    { order: 2, year: 728, connects: true, place: { place_id: "p_ca", name: "长安", lng: 108.94, lat: 34.26 } },
    { order: 3, year: 737, connects: true, place: { place_id: "p_lz", name: "凉州", lng: 102.64, lat: 37.93 } },
    { order: 4, year: 740, connects: false, place: { place_id: "p_ca", name: "长安", lng: 108.94, lat: 34.26 } },
  ];
  const groups = groupFootprintStopsByCity(stops);
  assert.equal(groups.length, 3, "4 站中长安到访 2 次 → 合并为 3 枚城市路牌");
  const changanGroup = groups.find((g) => g.name === "长安");
  assert.equal(changanGroup.visits.length, 2);
  assert.equal(changanGroup.visits[1].isLast, true);

  const picked = [];
  const node = createFootprintCityMarkerNode(changanGroup, 2, (s) => picked.push(s.order));
  assert.ok(node.classList.contains("is-selected"), "含当前程次时城市路牌处于选中态");
  const steps = [...node.querySelectorAll(".footprint-city-marker__step")];
  assert.deepEqual(steps.map((b) => b.textContent), ["2", "终4"]);
  assert.ok(steps[0].classList.contains("is-active"));
  assert.ok(steps[1].classList.contains("is-low"), "不可连程次标空心虚线态");

  steps[1].click();
  assert.deepEqual(picked, [4], "点击具体程次徽章直达第 4 程");

  node.querySelector(".footprint-city-marker__name").click();
  assert.deepEqual(picked, [4, 4], "当前为第 2 程时点城名轮转到同城下一程（第 4 程）");
});
