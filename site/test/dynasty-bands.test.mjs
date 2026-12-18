// 朝代带（dynasty bands）纯逻辑测试 —— 江山时序上游实现的对照移植。
//
// 上游语义（jiangshan-map js/app.js _initTimelineBands / _yearToProgress /
// _progressToYear）：
// - 每个朝代带宽 = max(实际年跨, minSpan=60)，短朝代保底可点；
// - 分段线性映射：朝代内按年份比例，朝代间按带宽权重；
// - 边界年份属于后一个朝代（如 -202 → 西汉）；
// - 无零年：拖动取年永远不产出公元 0 年（本站用序号空间天然规避）。
//
// 运行：npm test（tsx loader）

import { test } from "node:test";
import assert from "node:assert/strict";

import { readFileSync } from "node:fs";
import {
  BAND_MIN_SPAN,
  BAND_NO_SNAPSHOT_MAX_SPAN,
  PRE_403_DYNASTIES,
  withPre403Dynasties,
  resolveTimelineDynasty,
  buildBands,
  findBandIndex,
  yearToProgress,
  progressToYearOrd,
  bandLabelClass,
} from "../lib/dynasty-bands.js";
import { yearToOrdinal, ordinalToYear } from "../lib/jiangshan-time.js";
import { resolveDynasty } from "../lib/jiangshan-data.js";

const DYNASTIES = [
  { key: "zhanguo", title: "战国", tint: "#7c5338", from: -403, to: -222 },
  { key: "qin", title: "秦", tint: "#5a554f", from: -221, to: -203 },
  { key: "xihan", title: "西汉", tint: "#b5452f", from: -202, to: 24 },
  { key: "donghan", title: "东汉", tint: "#a4432c", from: 25, to: 219 },
];

test("buildBands：短朝代带宽保底 minSpan=60（上游 minSpan 语义）", () => {
  const { bands } = buildBands(DYNASTIES);
  const qin = bands.find((b) => b.key === "qin");
  // 秦实际跨度：ord(-203)-ord(-220)... from=-221→ord -220, to=-203→ord -202，跨 18 → 保底 60
  assert.equal(qin.weight, BAND_MIN_SPAN);
  // 长朝代按实际年跨：西汉 ord(-201)..ord(24) = 225
  const xihan = bands.find((b) => b.key === "xihan");
  assert.equal(xihan.weight, 225);
});

test("buildBands：offset 累计归一、携带 tint/title 供 band-cell 渲染", () => {
  const { bands, totalWeight } = buildBands(DYNASTIES);
  assert.equal(totalWeight, 181 + 60 + 225 + 194);
  let acc = 0;
  for (const b of bands) {
    assert.ok(Math.abs(b.offset - acc / totalWeight) < 1e-12, `${b.key} offset 应累计归一`);
    acc += b.weight;
    assert.ok(b.tint.startsWith("#"), "携带 tint（上游 cell.style.background = d.tint）");
    assert.ok(b.title, "携带朝代名");
  }
});

test("findBandIndex：边界年份属于后一个朝代（-202 → 西汉，非秦）", () => {
  const { bands } = buildBands(DYNASTIES);
  assert.equal(bands[findBandIndex(bands, yearToOrdinal(-203))].key, "qin");
  assert.equal(bands[findBandIndex(bands, yearToOrdinal(-202))].key, "xihan");
  assert.equal(bands[findBandIndex(bands, yearToOrdinal(-403))].key, "zhanguo");
  assert.equal(bands[findBandIndex(bands, yearToOrdinal(219))].key, "donghan");
});

test("yearToProgress：朝代起止精确映射到带边界", () => {
  const model = buildBands(DYNASTIES);
  const { bands, totalWeight } = model;
  for (const b of bands) {
    const pStart = yearToProgress(model, b.fromOrd);
    const pEnd = yearToProgress(model, b.toOrd);
    assert.ok(Math.abs(pStart - b.offset) < 1e-9, `${b.key} 起点应在带左缘`);
    assert.ok(Math.abs(pEnd - (b.offset + b.weight / totalWeight)) < 1e-9, `${b.key} 终点应在带右缘`);
  }
});

test("progressToYearOrd：与 yearToProgress 在朝代边界互逆", () => {
  const model = buildBands(DYNASTIES);
  for (const b of model.bands) {
    assert.equal(progressToYearOrd(model, b.offset), b.fromOrd, `${b.key} 带左缘 → from`);
    assert.equal(
      progressToYearOrd(model, b.offset + b.weight / model.totalWeight - 1e-9),
      b.toOrd,
      `${b.key} 带右缘内侧 → to`,
    );
  }
});

test("progressToYearOrd：拖动跨越零年区间永不产出公元 0 年", () => {
  const model = buildBands(DYNASTIES);
  // 西汉带跨越 -1/1（无零年）：在带内密采 500 点（开区间——右缝按上游语义
  // 属于东汉起点 25，与「边界归后朝」一致），全部应还原为合法非零年份
  const xihan = model.bands.find((b) => b.key === "xihan");
  const wFrac = xihan.weight / model.totalWeight;
  for (let i = 0; i < 500; i++) {
    const frac = xihan.offset + (i / 500) * wFrac;
    const year = ordinalToYear(progressToYearOrd(model, frac));
    assert.notEqual(year, 0, `frac=${frac} 不得产出公元 0 年`);
    assert.ok(year >= -202 && year <= 24, `应落在西汉区间内，实际 ${year}`);
  }
  // 右缝边界点 → 下一朝代起点（与 findBandIndex 边界语义自洽）
  assert.equal(ordinalToYear(progressToYearOrd(model, xihan.offset + wFrac)), 25);
});

test("progressToYearOrd：frac 越界钳制到首末朝代端点", () => {
  const model = buildBands(DYNASTIES);
  assert.equal(progressToYearOrd(model, -0.5), model.bands[0].fromOrd);
  assert.equal(ordinalToYear(progressToYearOrd(model, 1.5)), 219);
});

test("bandLabelClass：按带宽占比分级（上游 is-compact / is-narrow 的近似）", () => {
  assert.equal(bandLabelClass(0.1), "");
  assert.equal(bandLabelClass(0.03), "is-compact");
  assert.equal(bandLabelClass(0.01), "is-narrow");
});

test("PRE_403_DYNASTIES + withPre403Dynasties：战国左侧前置五条无快照先秦朝代带且不重复拼接", () => {
  const realIndex = JSON.parse(
    readFileSync(new URL("../public/data/jiangshan/index.json", import.meta.url), "utf8"),
  );
  const full = withPre403Dynasties(realIndex.dynasties);
  assert.equal(full.length, 5 + realIndex.dynasties.length);
  assert.deepEqual(
    full.slice(0, 6).map((d) => [d.key, d.title, d.from, d.to]),
    [
      ["shanggu", "上古（五帝）", -2697, -2071],
      ["xia", "夏", -2070, -1601],
      ["shang", "商", -1600, -1047],
      ["xizhou", "西周", -1046, -771],
      ["chunqiu", "春秋", -770, -404],
      ["zhanguo", "战国", -403, -222],
    ],
  );
  for (const d of PRE_403_DYNASTIES) {
    assert.match(d.tint, /^#[0-9a-fA-F]{6}$/, `${d.title} 需配莫兰迪十六进制色号`);
    assert.equal(d.hasSnapshot, false);
    assert.ok(typeof d.overview === "string" && d.overview.length > 0, `${d.title} 需有简洁时代概览`);
  }
  // 幂等：已含先秦时不重复前置
  assert.equal(withPre403Dynasties(full).length, full.length);
});

test("buildBands：无快照先秦带施加紧凑上限权重，不挤扁秦汉唐宋", () => {
  const realIndex = JSON.parse(
    readFileSync(new URL("../public/data/jiangshan/index.json", import.meta.url), "utf8"),
  );
  assert.ok(
    BAND_NO_SNAPSHOT_MAX_SPAN >= 120 && BAND_NO_SNAPSHOT_MAX_SPAN <= 150,
    `无快照上限应在 120–150 年等效宽度内，实际 ${BAND_NO_SNAPSHOT_MAX_SPAN}`,
  );
  const model = buildBands(withPre403Dynasties(realIndex.dynasties));
  const preBands = model.bands.slice(0, 5);
  for (const b of preBands) {
    assert.equal(b.weight, BAND_NO_SNAPSHOT_MAX_SPAN, `${b.title} 权重封顶为 ${BAND_NO_SNAPSHOT_MAX_SPAN}`);
    assert.equal(b.hasSnapshot, false);
  }
  const preShare = preBands.reduce((s, b) => s + b.weight, 0) / model.totalWeight;
  assert.ok(preShare < 0.25, `五条先秦带合计占比应紧凑（<25%），实际 ${(preShare * 100).toFixed(1)}%`);

  // 秦/西汉/唐/北宋仍保有可读占比
  const qin = model.bands.find((b) => b.key === "qin");
  const xihan = model.bands.find((b) => b.key === "xihan");
  const tang = model.bands.find((b) => b.key === "tang");
  assert.equal(qin.weight, BAND_MIN_SPAN);
  assert.equal(xihan.weight, 225);
  assert.equal(tang.weight, 288);
  assert.ok(qin.weight / model.totalWeight > 0.015, "秦带不被挤成 narrow");

  // 边界与反解：-404 属春秋、-403 属战国；全轨道反解永不产 0 年
  assert.equal(model.bands[findBandIndex(model.bands, yearToOrdinal(-404))].key, "chunqiu");
  assert.equal(model.bands[findBandIndex(model.bands, yearToOrdinal(-403))].key, "zhanguo");
  assert.equal(ordinalToYear(progressToYearOrd(model, 0)), -2697);
  const midShanggu = yearToProgress(model, yearToOrdinal(-2400));
  assert.equal(ordinalToYear(progressToYearOrd(model, midShanggu)), -2400);
});

test("resolveTimelineDynasty 解析先秦导航朝代，而 resolveDynasty 仍对 < -403 返回 null", () => {
  const realIndex = JSON.parse(
    readFileSync(new URL("../public/data/jiangshan/index.json", import.meta.url), "utf8"),
  );
  assert.equal(resolveTimelineDynasty(realIndex, -2697)?.key, "shanggu");
  assert.equal(resolveTimelineDynasty(realIndex, -1600)?.key, "shang");
  assert.equal(resolveTimelineDynasty(realIndex, -770)?.key, "chunqiu");
  assert.equal(resolveTimelineDynasty(realIndex, -404)?.key, "chunqiu");
  assert.equal(resolveTimelineDynasty(realIndex, -403)?.key, "zhanguo");
  assert.equal(resolveDynasty(realIndex, -2697), null);
  assert.equal(resolveDynasty(realIndex, -404), null);
});
