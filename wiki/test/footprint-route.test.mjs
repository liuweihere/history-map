// 足迹连线分段算法（spec 0001 §3.3）纯函数测试。
//
// 契约：
//   - 输入已按年份升序的 stops，每项 { year, connects, lng, lat }；
//   - 只连 connects=true 的站；相邻两站之间若夹着 connects=false 的站 → dashed；
//   - 同类 segment 合并为一条 MultiLineString（最多 2 个 feature，solid 在前）；
//   - connected 站少于 2 个 → features 为空；
//   - 坐标顺序固定 [lng, lat]，禁止 Polygon。
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFootprintRoute } from "../scripts/footprint-route.mjs";

function stop(year, connects, lng, lat) {
  return { year, connects, lng, lat };
}

test("3 站全 connected → 1 个 solid MultiLineString", () => {
  const route = buildFootprintRoute([
    stop(724, true, 106.55, 29.56),
    stop(727, true, 114.3, 30.59),
    stop(759, true, 109.57, 31.04),
  ]);

  assert.equal(route.type, "FeatureCollection");
  assert.equal(route.features.length, 1);

  const [feature] = route.features;
  assert.equal(feature.type, "Feature");
  assert.deepEqual(feature.properties, { segment: "solid" });
  assert.equal(feature.geometry.type, "MultiLineString");
  // 连续同段合并为一条连续折线（3 站 = 3 个坐标点）。
  assert.deepEqual(feature.geometry.coordinates, [
    [
      [106.55, 29.56],
      [114.3, 30.59],
      [109.57, 31.04],
    ],
  ]);
});

test("中间插入 1 个 connects:false → solid + dashed 两个 feature，坐标正确", () => {
  const route = buildFootprintRoute([
    stop(724, true, 106.55, 29.56), // A
    stop(725, false, 110.0, 30.0), // X：年份不可考，只进诗单
    stop(727, true, 114.3, 30.59), // B
    stop(759, true, 109.57, 31.04), // C
  ]);

  assert.equal(route.features.length, 2);
  const [solid, dashed] = route.features;

  assert.equal(solid.properties.segment, "solid");
  assert.equal(solid.geometry.type, "MultiLineString");
  assert.deepEqual(solid.geometry.coordinates, [
    [
      [114.3, 30.59],
      [109.57, 31.04],
    ],
  ]);

  assert.equal(dashed.properties.segment, "dashed");
  assert.equal(dashed.geometry.type, "MultiLineString");
  // 虚线跨过被排除的站，直接连 A→B（不经过 X）。
  assert.deepEqual(dashed.geometry.coordinates, [
    [
      [106.55, 29.56],
      [114.3, 30.59],
    ],
  ]);
});

test("0 站 / 1 站 → features 为空", () => {
  assert.deepEqual(buildFootprintRoute([]), { type: "FeatureCollection", features: [] });
  assert.deepEqual(buildFootprintRoute([stop(724, true, 106.55, 29.56)]), {
    type: "FeatureCollection",
    features: [],
  });
});

test("2 站且第一个 connects:false → features 为空", () => {
  assert.deepEqual(
    buildFootprintRoute([stop(724, false, 106.55, 29.56), stop(727, true, 114.3, 30.59)]),
    { type: "FeatureCollection", features: [] },
  );
});

test("连续多个可考站合并为一条折线，虚线段也合并", () => {
  const route = buildFootprintRoute([
    stop(700, true, 100.0, 30.0), // A
    stop(710, false, 101.0, 31.0), // X
    stop(720, false, 102.0, 32.0), // Y
    stop(730, true, 103.0, 33.0), // B
    stop(740, true, 104.0, 34.0), // C
  ]);

  assert.equal(route.features.length, 2);
  const [solid, dashed] = route.features;

  assert.equal(solid.properties.segment, "solid");
  assert.deepEqual(solid.geometry.coordinates, [
    [
      [103.0, 33.0],
      [104.0, 34.0],
    ],
  ]);

  assert.equal(dashed.properties.segment, "dashed");
  assert.deepEqual(dashed.geometry.coordinates, [
    [
      [100.0, 30.0],
      [103.0, 33.0],
    ],
  ]);
});

test("只输出 MultiLineString，绝不输出 Polygon", () => {
  const route = buildFootprintRoute([
    stop(724, true, 106.55, 29.56),
    stop(725, false, 110.0, 30.0),
    stop(727, true, 114.3, 30.59),
    stop(759, true, 109.57, 31.04),
  ]);

  for (const feature of route.features) {
    assert.notEqual(feature.geometry.type, "Polygon");
    assert.notEqual(feature.geometry.type, "MultiPolygon");
  }
});
