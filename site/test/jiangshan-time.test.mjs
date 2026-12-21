// Phase 3 · 时间逻辑与阶段解析测试（原 PLAN.md V3 §3 / §5 验收门槛；PLAN.md 已删，见 docs/adr/0012）。
//
// 覆盖：
// - -1 ↔ 1 不出现 0 年（连续序号无零）；
// - 边界年 -203/-202、219/220、1948/1949 按 index 规则验证；
// - 前后年份切换跨零跳过 0；
// - clampYear 永不产生 0；
// - parseYear 接受「前403」「-403」「403」「公元220」等；
// - resolveDynasty / resolvePhase 区间包含（两端包含）；
// - corridor / milestone 过滤；
// - 桥接表仅返回 approved 条目；
// - 政权渲染色优先 display_color 回退 tint 再回退安全色。

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  TIMELINE_MIN_YEAR,
  JIANGSHAN_MIN_YEAR,
  JIANGSHAN_MAX_YEAR,
  isValidYear,
  hasSnapshotCoverage,
  yearToOrdinal,
  ordinalToYear,
  nextYear,
  prevYear,
  clampYear,
  formatYear,
  parseYear,
} from "../lib/jiangshan-time.js";
import {
  inRange,
  resolveDynasty,
  resolvePhase,
  phaseCacheKey,
  corridorActiveAt,
  milestonesForDynasty,
  milestonesAtYear,
  milestoneSourceKey,
  milestoneSiteCoordinate,
  bridgeStoryIds,
  polityColor,
  polityAnchor,
  createSnapshotCache,
  neighborPhases,
} from "../lib/jiangshan-data.js";

test("双边界时间模型：长河覆盖前2070—1948，疆域快照覆盖前403—1948，无 0 年", () => {
  assert.equal(TIMELINE_MIN_YEAR, -2070);
  assert.equal(JIANGSHAN_MIN_YEAR, -403);
  assert.equal(JIANGSHAN_MAX_YEAR, 1948);
  assert.ok(isValidYear(-2070));
  assert.ok(isValidYear(-404));
  assert.ok(isValidYear(-403));
  assert.ok(isValidYear(1948));
  assert.ok(!isValidYear(0), "0 年必须非法");
  assert.ok(!isValidYear(-2071), "早于前2070 不可选");
  assert.ok(!isValidYear(1949), "晚于1948 不可选");
  assert.ok(!hasSnapshotCoverage(-2070), "前2070 无朝代疆域快照");
  assert.ok(!hasSnapshotCoverage(-404), "前404 无朝代疆域快照");
  assert.ok(hasSnapshotCoverage(-403), "前403 起有朝代疆域快照");
  assert.ok(hasSnapshotCoverage(1948));
});

test("-1 ↔ 1 不出现 0 年：序号连续无零", () => {
  assert.equal(yearToOrdinal(-1), 0);
  assert.equal(yearToOrdinal(1), 1);
  assert.equal(ordinalToYear(0), -1);
  assert.equal(ordinalToYear(1), 1);
  // nextYear: -1 → 1（跳过 0）
  assert.equal(nextYear(-1), 1);
  // prevYear: 1 → -1（跳过 0）
  assert.equal(prevYear(1), -1);
  // 任何步进都不经过 0
  let y = -3;
  const seq = [y];
  for (let i = 0; i < 6; i++) { y = nextYear(y); seq.push(y); }
  assert.deepEqual(seq, [-3, -2, -1, 1, 2, 3, 4], "步进序列不含 0");
});

test("边界年 -203/-202、219/220 按区间包含（两端包含）", () => {
  // 模拟 index：楚汉 from=-203 to=-202；三国 from=220 to=265
  const index = {
    dynasties: [
      { key: "chuhan", title: "楚汉相争", from: -203, to: -202, phases: [
        { snapshot: "chuhan", from: -203, to: -202, file: "snapshots/chuhan.geojson", overview: "楚汉" },
      ] },
      { key: "sanguo", title: "三国", from: 220, to: 265, phases: [
        { snapshot: "sanguo", from: 220, to: 265, file: "snapshots/sanguo.geojson", overview: "三国鼎立" },
      ] },
    ],
  };
  // -203 与 -202 都属楚汉（两端包含）
  assert.equal(resolveDynasty(index, -203)?.key, "chuhan");
  assert.equal(resolveDynasty(index, -202)?.key, "chuhan");
  // 219 不属任何朝代（西汉/东汉未在此 mock，返回 null）
  assert.equal(resolveDynasty(index, 219), null);
  // 220 属三国
  assert.equal(resolveDynasty(index, 220)?.key, "sanguo");
  // phase 解析同样两端包含
  const d = resolveDynasty(index, -203);
  assert.equal(resolvePhase(d, -203)?.snapshot, "chuhan");
  assert.equal(resolvePhase(d, -202)?.snapshot, "chuhan");
});

test("1948/1949 边界：1948 可选、1949 非法（不假装有数据）", () => {
  assert.ok(isValidYear(1948));
  assert.ok(!isValidYear(1949));
  assert.equal(nextYear(1948), null, "1948 之后无下一年");
  assert.equal(prevYear(1948), 1947);
});

test("clampYear 永不产生 0 年，且允许先秦长河下探至前2070", () => {
  assert.equal(clampYear(0), TIMELINE_MIN_YEAR, "0 钳制到长河下限");
  assert.equal(clampYear(5000), JIANGSHAN_MAX_YEAR);
  assert.equal(clampYear(-5000), TIMELINE_MIN_YEAR);
  assert.equal(clampYear(null), TIMELINE_MIN_YEAR);
  assert.equal(clampYear(220), 220);
  assert.equal(clampYear(-403), -403);
  assert.equal(clampYear(-404), -404);
  assert.equal(clampYear(-2070), -2070);
});

test("formatYear 标签：负数→前N，正数→N", () => {
  assert.equal(formatYear(-403), "前403");
  assert.equal(formatYear(-1), "前1");
  assert.equal(formatYear(220), "220");
  assert.equal(formatYear(1948), "1948");
});

test("parseYear 接受多种写法", () => {
  assert.equal(parseYear("前403"), -403);
  assert.equal(parseYear("公元前202"), -202);
  assert.equal(parseYear("-203"), -203);
  assert.equal(parseYear("220"), 220);
  assert.equal(parseYear("公元220"), 220);
  assert.equal(parseYear("ce 67"), 67);
  assert.equal(parseYear("bce 403"), -403);
  assert.equal(parseYear(199), 199);
  assert.equal(parseYear("不是年份"), null);
  assert.equal(parseYear(""), null);
});

test("prevYear/nextYear 在区间端点返回 null（不越界），跨 -403/-404 连续", () => {
  assert.equal(prevYear(-403), -404, "前403 之前可步进至前404");
  assert.equal(nextYear(-404), -403, "前404 之后可步进至前403");
  assert.equal(prevYear(-2070), null, "前2070 之前无年份");
  assert.equal(nextYear(1948), null, "1948 之后无年份");
});

test("resolveDynasty / resolvePhase 对小于 -403 年份一律返回 null（绝不钳制到战国）", () => {
  const indexWithPre403 = {
    dynasties: [
      { key: "chunqiu", title: "春秋", from: -770, to: -404, phases: [{ snapshot: "fake", from: -770, to: -404 }] },
      { key: "zhanguo", title: "战国", from: -403, to: -222, phases: [{ snapshot: "s_zhanguo_a", from: -403, to: -341 }] },
    ],
  };
  assert.equal(resolveDynasty(indexWithPre403, -2070), null);
  assert.equal(resolveDynasty(indexWithPre403, -770), null);
  assert.equal(resolveDynasty(indexWithPre403, -404), null);
  assert.equal(resolvePhase(indexWithPre403.dynasties[0], -770), null);
  assert.equal(resolvePhase(indexWithPre403.dynasties[1], -404), null);
  assert.equal(resolveDynasty(indexWithPre403, -403)?.key, "zhanguo");
  assert.equal(resolvePhase(indexWithPre403.dynasties[1], -403)?.snapshot, "s_zhanguo_a");
});

test("phaseCacheKey 同 phase 键相同、跨 phase 键不同（含 from/to 身份）", () => {
  const d = { key: "sanguo" };
  const p1 = { snapshot: "sanguo", from: 220, to: 265, file: "snapshots/sanguo.geojson" };
  const p2 = { snapshot: "chuhan", from: -203, to: -202, file: "snapshots/chuhan.geojson" };
  assert.equal(phaseCacheKey(d, p1), phaseCacheKey(d, p1));
  assert.notEqual(phaseCacheKey(d, p1), phaseCacheKey(d, p2));
  // 同 snapshot 不同区间 → 不同键（coordinator 修正）
  const p1b = { snapshot: "sanguo", from: 220, to: 230, file: "snapshots/sanguo.geojson" };
  assert.notEqual(phaseCacheKey(d, p1), phaseCacheKey(d, p1b), "同 snapshot 不同区间须区分");
});

test("corridorActiveAt 两端包含，无 span 一直显示", () => {
  const f = { properties: { from: -130, to: -100 } };
  assert.ok(corridorActiveAt(f, -130), "from 端包含");
  assert.ok(corridorActiveAt(f, -100), "to 端包含");
  assert.ok(corridorActiveAt(f, -115));
  assert.ok(!corridorActiveAt(f, -131));
  assert.ok(!corridorActiveAt(f, -99));
  // 无 span（from/to 缺失）→ 一直显示
  const always = { properties: {} };
  assert.ok(corridorActiveAt(always, 220), "无 span 一直显示（220）");
  assert.ok(corridorActiveAt(always, -202), "无 span 一直显示（前202）");
});

test("milestonesForDynasty 仅当前朝代", () => {
  const ms = { features: [
    { properties: { dynasty: "sanguo", year: 220, headline: "三国鼎立" } },
    { properties: { dynasty: "chuhan", year: -202, headline: "项羽乌江" } },
    { properties: { dynasty: "sanguo", year: 245, headline: "某事" } },
  ] };
  const sanguo = milestonesForDynasty(ms, "sanguo");
  assert.equal(sanguo.length, 2);
  const at220 = milestonesAtYear(sanguo, 220);
  assert.equal(at220.length, 1);
  assert.equal(at220[0].properties.headline, "三国鼎立");
});

test("milestoneSourceKey 读取 source_key，无则 null", () => {
  assert.equal(milestoneSourceKey({ properties: { source_key: "sk_001" } }), "sk_001");
  assert.equal(milestoneSourceKey({ properties: {} }), null);
});

test("milestoneSiteCoordinate 从 geometry(Point).coordinates 取，无则 null", () => {
  assert.deepEqual(
    milestoneSiteCoordinate({ geometry: { type: "Point", coordinates: [110, 30] } }),
    [110, 30],
  );
  assert.equal(milestoneSiteCoordinate({ geometry: { type: "Point", coordinates: [110] } }), null);
  assert.equal(milestoneSiteCoordinate({ geometry: null }), null);
  assert.equal(milestoneSiteCoordinate({}), null);
  // properties.site 是地名字符串，不是坐标
  assert.equal(
    milestoneSiteCoordinate({ properties: { site: "洛阳" }, geometry: null }),
    null,
    "site 为地名时不当作坐标",
  );
});

test("bridgeStoryIds 仅返回 approved 条目", () => {
  const bridge = { entries: [
    { source_key: "sk_001", story_ids: ["story_004"], status: "approved" },
    { source_key: "sk_002", story_ids: ["story_005"], status: "proposed" },
    { source_key: "sk_003", story_ids: ["story_006"], status: "approved" },
  ] };
  assert.deepEqual(bridgeStoryIds(bridge, "sk_001"), ["story_004"]);
  assert.deepEqual(bridgeStoryIds(bridge, "sk_002"), [], "proposed 不返回");
  assert.deepEqual(bridgeStoryIds(bridge, "sk_003"), ["story_006"]);
  assert.deepEqual(bridgeStoryIds(bridge, "sk_none"), []);
  assert.deepEqual(bridgeStoryIds(null, "sk_001"), []);
  assert.deepEqual(bridgeStoryIds(bridge, null), []);
});

test("polityColor 优先 display_color 回退 tint 再回退安全色", () => {
  assert.equal(polityColor({ display_color: "#ABC", tint: "#DEF" }), "#ABC");
  assert.equal(polityColor({ tint: "#DEF" }), "#DEF");
  assert.ok(polityColor({}).length > 0, "无字段回退安全色");
});

test("polityAnchor 支持 [lng,lat] 与 {lng,lat}，无则 null", () => {
  assert.deepEqual(polityAnchor({ anchor: [110, 30] }), [110, 30]);
  assert.deepEqual(polityAnchor({ anchor: { lng: 110, lat: 30 } }), [110, 30]);
  assert.equal(polityAnchor({}), null);
});

test("createSnapshotCache：同 key 复用、失败不缓存、cancelOthers 取消在途", async () => {
  const cache = createSnapshotCache(3);
  let loadCount = 0;
  const loader = async (signal) => {
    loadCount++;
    // 模拟异步
    await new Promise((r) => setTimeout(r, 5));
    if (signal?.aborted) throw new Error("aborted");
    return { ok: true };
  };
  const a1 = cache.load("k1", loader);
  const a2 = cache.load("k1", loader); // 在途复用，不重复 load
  const r1 = await a1;
  await a2;
  assert.equal(loadCount, 1, "同 key 在途只 load 一次");
  assert.deepEqual(r1, { ok: true });
  // 命中缓存不再 load
  await cache.load("k1", loader);
  assert.equal(loadCount, 1, "命中缓存不 load");
});

test("createSnapshotCache：失败不缓存，下次重试", async () => {
  const cache = createSnapshotCache(3);
  let attempt = 0;
  const loader = async () => {
    attempt++;
    if (attempt === 1) throw new Error("boom");
    return { ok: true };
  };
  await assert.rejects(() => cache.load("k1", loader), /boom/);
  const r = await cache.load("k1", loader);
  assert.deepEqual(r, { ok: true }, "失败后可重试");
});

test("createSnapshotCache：cancelOthers 取消在途并拒绝，保留 keepKey", async () => {
  const cache = createSnapshotCache(5);
  const settle = {};
  const slowLoader = (key) => (signal) =>
    new Promise((resolve, reject) => {
      settle[key] = { resolve, reject };
      signal?.addEventListener("abort", () => reject(new Error("aborted:" + key)), { once: true });
    });
  const stale = cache.load("stale", slowLoader("stale"));
  const keepP = cache.load("keep", slowLoader("keep"));
  // 切换 phase：只保留 keep，stale 在途被取消
  cache.cancelOthers("keep");
  await assert.rejects(() => stale, /aborted:stale/, "stale 在途请求被 abort");
  settle.keep.resolve({ ok: "keep" });
  assert.deepEqual(await keepP, { ok: "keep" }, "keepKey 请求不受影响");
  // stale 失败后不缓存，可重试
  const retry = cache.load("stale", async () => ({ ok: "retry" }));
  assert.deepEqual(await retry, { ok: "retry" }, "被取消的 key 不缓存、可重试");
});

test("createSnapshotCache：LRU 超上限逐出最旧（完成后逐出，缓存有界）", async () => {
  const cache = createSnapshotCache(2);
  const loader = async () => ({ ok: true });
  await cache.load("a", loader);
  await cache.load("b", loader);
  assert.equal(cache._cache.size, 2);
  // touch("a") 使 b 变为最旧 → 载入 c 时静默逐出 b
  await cache.load("a", loader);
  await cache.load("c", loader);
  assert.equal(cache._cache.size, 2, "缓存条目不超过 maxEntries");
  assert.ok(cache._cache.has("a"), "最近使用的 a 保留");
  assert.ok(cache._cache.has("c"), "新载入的 c 保留");
  assert.equal(cache._cache.has("b"), false, "最旧的 b 被逐出");
  // 被逐出后再次 load 同 key 会重新执行 loader（不残留旧值）
  let reloads = 0;
  const counting = async () => { reloads++; return { ok: "fresh" }; };
  const r = await cache.load("b", counting);
  assert.equal(reloads, 1, "逐出后的 key 重新 load");
  assert.deepEqual(r, { ok: "fresh" });
});

test("neighborPhases：同朝代相邻与跨朝代首尾（拖拽预取邻居解析）", () => {
  const index = {
    dynasties: [
      { key: "qin", title: "秦", from: -221, to: -202, phases: [
        { snapshot: "s_qin_b", from: -210, to: -203, file: "snapshots/s_qin_b.geojson" },
        { snapshot: "s_qin_chuhan", from: -203, to: -202, file: "snapshots/s_qin_chuhan.geojson" },
      ] },
      { key: "xihan", title: "西汉", from: -202, to: 8, phases: [
        { snapshot: "s_xihan_a", from: -202, to: -141, file: "snapshots/s_xihan_a.geojson" },
        { snapshot: "s_xihan_b", from: -140, to: -87, file: "snapshots/s_xihan_b.geojson" },
      ] },
    ],
  };
  // 朝代中段：邻居是同朝代前后 phase
  const mid = neighborPhases(index, index.dynasties[1], index.dynasties[1].phases[0]);
  assert.deepEqual(
    mid.map((n) => n.phase.snapshot),
    ["s_xihan_b", "s_qin_chuhan"],
    "西汉首 phase：next=同朝代 b，prev=跨朝代秦末 phase",
  );
  assert.equal(mid[1].dynasty.key, "qin", "prev 邻居携带所属朝代");
  // 朝代末 phase：next 跨到下一朝代首 phase（此例已是最后朝代则无）
  const last = neighborPhases(index, index.dynasties[1], index.dynasties[1].phases[1]);
  assert.deepEqual(
    last.map((n) => n.phase.snapshot),
    ["s_xihan_a"],
    "最后一个 phase 无 next，只有 prev",
  );
  // 首朝代首 phase：无 prev
  const first = neighborPhases(index, index.dynasties[0], index.dynasties[0].phases[0]);
  assert.deepEqual(
    first.map((n) => n.phase.snapshot),
    ["s_qin_chuhan"],
    "首个 phase 无 prev，只有 next",
  );
  // 容错：index/dynasty/phase 缺失返回空数组
  assert.deepEqual(neighborPhases(null, index.dynasties[0], index.dynasties[0].phases[0]), []);
  assert.deepEqual(neighborPhases(index, null, index.dynasties[0].phases[0]), []);
  assert.deepEqual(neighborPhases(index, index.dynasties[0], null), []);
  assert.deepEqual(neighborPhases(index, { key: "unknown" }, { snapshot: "x", from: 1, to: 2 }), []);
});

test("neighborPhases + createSnapshotCache：预取命中缓存不可被 cancelOthers abort", async () => {
  // 拖拽场景复现：主 effect cancelOthers(当前 key) 会 abort 其它在途请求；
  // 已完成（命中缓存）的邻居不受影响 —— 这是疆域即时上屏的关键性质。
  const index = {
    dynasties: [
      { key: "a", title: "A", from: 1, to: 20, phases: [
        { snapshot: "p1", from: 1, to: 10, file: "snapshots/p1.geojson" },
        { snapshot: "p2", from: 11, to: 20, file: "snapshots/p2.geojson" },
      ] },
    ],
  };
  const cache = createSnapshotCache(5);
  const loader = async () => ({ features: [] });
  // 模拟预取完成
  await cache.load("a::p2::11::20", loader);
  // 快速拖拽经过 p1：主 effect cancelOthers(p1) 不影响已缓存的 p2
  cache.cancelOthers("a::p1::1::10");
  const hit = await cache.load("a::p2::11::20", loader);
  assert.deepEqual(hit, { features: [] }, "缓存命中的邻居快照在 cancelOthers 后仍可用");
});

test("inRange 两端包含且拒绝非整数", () => {
  assert.ok(inRange(220, 220, 265));
  assert.ok(inRange(265, 220, 265));
  assert.ok(!inRange(219, 220, 265));
  assert.ok(!inRange(2.5, 220, 265), "非整数年份拒绝");
});
