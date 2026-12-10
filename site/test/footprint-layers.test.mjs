// T6 足迹图层 / marker 纯函数与 map-like 操作测试（spec 0001 §4.7）。
// 运行：cd site && node --test test/footprint-layers.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

import {
  FOOTPRINT_ROUTE_SOURCE,
  FOOTPRINT_ROUTE_SOLID_LAYER,
  FOOTPRINT_ROUTE_DASHED_LAYER,
  validFootprintStop,
  applyFootprintRoute,
  clearFootprintRoute,
  keepFootprintRouteOnTop,
  createFootprintMarkerNode,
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

test("createFootprintMarkerNode：地名 + 年份，class 与 data-footprint-order 正确", () => {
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
  const text = node.textContent;
  assert.match(text, /江夏/);
  assert.match(text, /727/);
  assert.doesNotMatch(text, /年份不可考/);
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
