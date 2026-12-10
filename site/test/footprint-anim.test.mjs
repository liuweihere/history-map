// 足迹路线动画（时间线生长 + 流光）纯函数与驱动测试。
// 运行：cd site && node --test test/footprint-anim.test.mjs
//
// 有一处刻意的跨包比对：分段规则必须与 wiki/scripts/footprint-route.mjs 一致，
// site 生产代码不能 import wiki 脚本，只能在这里把两边结果拉平对比，防止规则漂移。

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  buildFootprintLegs,
  stopRevealDelays,
  routeAtProgress,
  pointAtProgress,
  revealDuration,
  flowOpacity,
  playFootprintRoute,
  FOOTPRINT_REVEAL_LEG_MS,
  FOOTPRINT_REVEAL_MAX_MS,
  FOOTPRINT_REVEAL_LEAD_MS,
  FOOTPRINT_FRAME_MS,
} from "../lib/footprint-anim.js";
import {
  FOOTPRINT_ROUTE_SOURCE,
  FOOTPRINT_ROUTE_SOLID_LAYER,
  FOOTPRINT_ROUTE_DASHED_LAYER,
} from "../lib/footprint-layers.js";
import { buildFootprintRoute } from "../../wiki/scripts/footprint-route.mjs";

// 渝州 724 → 江夏 727 → 白帝城 759，中间夹一个写作年份不可考的站。
function stopsFixture() {
  return [
    { order: 1, year: 724, connects: true, kind: "poem", place: { name: "渝州", lng: 106.55, lat: 29.56 } },
    { order: 2, year: 727, connects: true, kind: "poem", place: { name: "江夏", lng: 114.3, lat: 30.59 } },
    { order: 3, year: null, connects: false, kind: "poem", place: { name: "金陵", lng: 118.78, lat: 32.06 } },
    { order: 4, year: 759, connects: true, kind: "poem", place: { name: "白帝城", lng: 109.57, lat: 31.04 } },
  ];
}

function flatStops(stops) {
  return stops.map((stop) => ({
    year: stop.year,
    connects: stop.connects,
    lng: stop.place.lng,
    lat: stop.place.lat,
  }));
}

/** 记录 setData 的 map-like；mutable=false 时模拟无 setData 的 fake map。 */
function fakeMap({ mutable = true } = {}) {
  const layers = [];
  const sources = new Map();
  const calls = [];
  const map = {
    layers,
    sources,
    calls,
    getLayer: (id) => layers.find((layer) => layer.id === id) ?? null,
    getSource: (id) => sources.get(id) ?? null,
    addSource: (id, spec) => {
      const source = mutable
        ? { ...spec, setData: (data) => calls.push(data) }
        : { ...spec };
      sources.set(id, source);
    },
    removeSource: (id) => sources.delete(id),
    addLayer: (def) => layers.push(def),
    removeLayer: (id) => {
      const index = layers.findIndex((layer) => layer.id === id);
      if (index >= 0) layers.splice(index, 1);
    },
  };
  return map;
}

function fakeClock() {
  const queue = new Map();
  let nextId = 0;
  return {
    raf(cb) {
      nextId += 1;
      queue.set(nextId, cb);
      return nextId;
    },
    caf(handle) {
      queue.delete(handle);
    },
    get pending() {
      return queue.size;
    },
    step(time) {
      const callbacks = [...queue.values()];
      queue.clear();
      for (const cb of callbacks) cb(time);
    },
  };
}

test("legs 按时间顺序还原：solid/dashed 与导出器逐条一致（跨包比对）", () => {
  const stops = stopsFixture();
  const legs = buildFootprintLegs(stops);

  assert.equal(legs.length, 2, "3 个可考站 → 2 段");
  assert.equal(legs[0].segment, "solid", "渝州→江夏 中间无不可考站");
  assert.equal(legs[1].segment, "dashed", "江夏→白帝城 中间夹着不可考站");
  assert.deepEqual(legs[1].coordinates[0], [114.3, 30.59], "第二段从江夏起，不是从金陵起");

  const expected = buildFootprintRoute(flatStops(stops));
  assert.deepEqual(routeAtProgress(legs, 1), expected, "100% 进度必须逐字节等于导出器几何");
});

test("legs 跳过连接不可考的站与越界坐标", () => {
  const stops = [
    { order: 1, year: 724, connects: true, place: { name: "A", lng: 106.55, lat: 29.56 } },
    { order: 2, year: 727, connects: false, place: { name: "B", lng: 114.3, lat: 30.59 } },
    { order: 3, year: 730, connects: true, place: { name: "越界", lng: 200, lat: 10 } },
    { order: 4, year: 731, connects: true, place: { name: "C", lng: 109.57, lat: 31.04 } },
  ];
  const legs = buildFootprintLegs(stops);
  assert.equal(legs.length, 1, "越界站不参与连线；只剩 A→C");
  assert.equal(legs[0].segment, "dashed", "中间有 connects=false");
});

test("routeAtProgress：0 为空、中途单调增长、1 为全量", () => {
  const legs = buildFootprintLegs(stopsFixture());
  assert.deepEqual(routeAtProgress(legs, 0).features, [], "0 进度无 feature");
  assert.deepEqual(routeAtProgress(legs, Number.NaN).features, [], "非法进度不画");

  const quarter = routeAtProgress(legs, 0.25);
  const half = routeAtProgress(legs, 0.5);
  const vertices = (route) =>
    route.features.reduce((sum, f) => sum + f.geometry.coordinates.reduce((n, line) => n + line.length, 0), 0);

  assert.ok(vertices(quarter) > 0, "25% 已有几何");
  assert.ok(vertices(half) >= vertices(quarter), "进度增加，顶点不减");

  const full = routeAtProgress(legs, 1);
  assert.deepEqual(
    full.features.map((f) => f.properties.segment),
    ["solid", "dashed"],
    "分组顺序与导出器一致（solid 在前）",
  );
  for (const feature of full.features) {
    assert.equal(feature.geometry.type, "MultiLineString", "绝不输出 LineString/Polygon");
  }
});

test("pointAtProgress：起点 / 终点 / 单调前进", () => {
  const legs = buildFootprintLegs(stopsFixture());
  assert.deepEqual(pointAtProgress(legs, 0), [106.55, 29.56], "0 在首站");
  const end = pointAtProgress(legs, 1);
  assert.deepEqual(end, [109.57, 31.04], "1 在末站");
  const mid = pointAtProgress(legs, 0.5);
  // 半程按「长度」算，落在第一段（渝州→江夏）上：经度应大于起点、且不超过江夏。
  assert.ok(mid[0] > 106.55 && mid[0] <= 114.3, `半程应在第一段上，实际 ${mid[0]}`);
});

test("stopRevealDelays：点等线到才亮——单调递增、首站最早、末站最晚", () => {
  const stops = [
    { order: 1, year: 724, connects: true, place: { lng: 106.55, lat: 29.56 } },
    { order: 2, year: 727, connects: true, place: { lng: 114.3, lat: 30.59 } },
    { order: 3, year: 759, connects: true, place: { lng: 109.57, lat: 31.05 } },
  ];
  const delays = stopRevealDelays(stops);
  assert.equal(delays.length, 3);
  assert.deepEqual(delays.map((d) => d.order), [1, 2, 3]);
  for (let i = 1; i < delays.length; i += 1) {
    assert.ok(delays[i].ms >= delays[i - 1].ms, "各站到达时刻不倒退");
  }
  assert.ok(delays[0].ms >= FOOTPRINT_REVEAL_LEAD_MS, "首站不早于 lead");
  const duration = revealDuration(buildFootprintLegs(stops));
  assert.ok(
    delays.at(-1).ms <= FOOTPRINT_REVEAL_LEAD_MS + duration + 1,
    "末站不晚于线画完",
  );
});

test("stopRevealDelays：年份不可考的站随前一站出现；无可连段返回空", () => {
  const delays = stopRevealDelays([
    { order: 1, year: 724, connects: true, place: { lng: 106.55, lat: 29.56 } },
    { order: 2, connects: false, place: { lng: 110.5, lat: 30.2 } },
    { order: 3, year: 759, connects: true, place: { lng: 114.3, lat: 30.59 } },
  ]);
  assert.equal(delays.length, 3);
  assert.equal(delays[1].ms, delays[0].ms, "不可连站跟随前一个可连站");
  assert.ok(delays[2].ms > delays[0].ms, "末站等虚线画到才亮");
  assert.deepEqual(stopRevealDelays([{ order: 1, connects: true, place: { lng: 114.3, lat: 30.59 } }]), []);
  assert.deepEqual(stopRevealDelays(null), []);
});

test("revealDuration：段数线性、封顶；flowOpacity 两端淡出", () => {  assert.equal(revealDuration([]), 0);
  assert.equal(revealDuration(buildFootprintLegs(stopsFixture())), 2 * FOOTPRINT_REVEAL_LEG_MS);
  const many = Array.from({ length: 20 }, (_, i) => ({
    segment: "solid",
    coordinates: [[100 + i, 30], [101 + i, 30]],
  }));
  assert.equal(revealDuration(many), FOOTPRINT_REVEAL_MAX_MS, "长途诗人封顶，不拖到 14s");

  assert.equal(flowOpacity(0), 0, "回绕点透明");
  assert.equal(flowOpacity(0.5), 1, "中段全亮");
  assert.ok(flowOpacity(0.99) < 0.2, "末尾淡出");
});

test("驱动：逐帧裁切几何，收尾用权威 route，stop() 后不再排帧", () => {
  const map = fakeMap();
  const route = buildFootprintRoute(flatStops(stopsFixture()));
  const clock = fakeClock();
  const comet = { positions: [], opacities: [], moveTo: (p) => comet.positions.push(p), setOpacity: (v) => comet.opacities.push(v) };

  const stop = playFootprintRoute({
    map,
    route,
    stops: stopsFixture(),
    comet,
    now: () => 0,
    raf: clock.raf,
    caf: clock.caf,
  });

  assert.ok(map.getSource(FOOTPRINT_ROUTE_SOURCE), "source 已建");
  assert.ok(map.getLayer(FOOTPRINT_ROUTE_SOLID_LAYER), "实线层已建");
  assert.ok(map.getLayer(FOOTPRINT_ROUTE_DASHED_LAYER), "虚线层已建");
  assert.equal(map.calls.length, 0, "rAF 还没跑，未 setData");

  const revealEnd = FOOTPRINT_REVEAL_LEAD_MS + revealDuration(buildFootprintLegs(stopsFixture()));

  clock.step(0);
  assert.equal(map.calls.length, 1, "首帧写入（0 进度 = 空集合）");
  assert.deepEqual(map.calls[0].features, [], "首帧为空");
  assert.equal(comet.opacities.at(-1), 0, "引导期流光不亮");

  for (let time = 40; time < revealEnd; time += 40) clock.step(time);
  const midway = map.calls.at(-1);
  assert.ok(midway.features.length > 0, "中途已画出部分路线");
  assert.equal(comet.opacities.at(-1), 1, "描绘期流光在笔尖");

  clock.step(revealEnd + 80);
  assert.deepEqual(map.calls.at(-1), route, "收尾与权威几何完全一致");
  const callsAtEnd = map.calls.length;

  // 收尾后只剩流光：继续排帧，但不再 setData（几何已定型，不该反复重传）。
  for (let time = revealEnd + 160; time < revealEnd + 2000; time += 40) clock.step(time);
  assert.equal(map.calls.length, callsAtEnd, "收尾后不再 setData");
  assert.ok(comet.positions.length > 3, "流光继续沿路线移动");
  assert.ok(clock.pending > 0, "仍在排帧");

  stop();
  assert.equal(clock.pending, 0, "stop() 取消所有帧");
  assert.equal(comet.opacities.at(-1), 0, "停止后流光隐藏");
});

test("驱动：无 setData 的 fake map / 减弱动态效果 / 无可连段 → 静态整条", () => {
  const stops = stopsFixture();
  const route = buildFootprintRoute(flatStops(stops));

  const immutable = fakeMap({ mutable: false });
  const idle = fakeClock();
  playFootprintRoute({ map: immutable, route, stops, raf: idle.raf, caf: idle.caf });
  assert.deepEqual(immutable.getSource(FOOTPRINT_ROUTE_SOURCE).data, route, "静态整条已挂");
  assert.equal(idle.pending, 0, "不排帧");

  const reduced = fakeMap();
  const reducedClock = fakeClock();
  playFootprintRoute({
    map: reduced,
    route,
    stops,
    reducedMotion: true,
    raf: reducedClock.raf,
    caf: reducedClock.caf,
  });
  assert.deepEqual(reduced.getSource(FOOTPRINT_ROUTE_SOURCE).data, route, "一次性挂整条");
  assert.equal(reducedClock.pending, 0, "不排帧");

  const single = fakeMap();
  const singleClock = fakeClock();
  playFootprintRoute({
    map: single,
    route,
    stops: [{ order: 1, year: 724, connects: true, place: { name: "渝州", lng: 106.55, lat: 29.56 } }],
    now: () => 0,
    raf: singleClock.raf,
    caf: singleClock.caf,
  });
  assert.deepEqual(single.getSource(FOOTPRINT_ROUTE_SOURCE).data, route, "单站退回静态整条，不吞掉路线");
  assert.equal(singleClock.pending, 0, "不排帧");
});

test("无流光点时收尾即停（不给纯动画跑空转 rAF）", () => {
  const map = fakeMap();
  const route = buildFootprintRoute(flatStops(stopsFixture()));
  const clock = fakeClock();
  playFootprintRoute({ map, route, stops: stopsFixture(), now: () => 0, raf: clock.raf, caf: clock.caf });

  const revealEnd = FOOTPRINT_REVEAL_LEAD_MS + revealDuration(buildFootprintLegs(stopsFixture()));
  clock.step(0);
  for (let time = 40; time <= revealEnd + 120; time += FOOTPRINT_FRAME_MS) clock.step(time);
  assert.deepEqual(map.calls.at(-1), route, "已收尾");
  assert.equal(clock.pending, 0, "无流光时不继续排帧");
});
