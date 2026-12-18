// 朝代带（dynasty bands）纯逻辑 —— 江山时序（jiangshan-map）上游时间轴
// 分段线性映射的对照移植（js/app.js _initTimelineBands / _yearToProgress /
// _progressToYear），在本站序号空间（无零年）上实现：
//
// - 每个朝代带宽权重 = max(实际序号跨度, MIN_SPAN=60)：短朝代保底可点读，
//   不做全量线性真值（上游同款取舍：2400 年压进一条轨道，秦/隋等短朝代
//   真按比例只剩几像素，无法点击）；
// - 朝代内按序号比例线性，朝代间按权重拼接（offset 累计归一）；
// - 边界年份属于后一个朝代（findBandIndex 从尾部找 yearOrd >= fromOrd）；
// - 序号空间天然无零年：progressToYearOrd 的任何返回值经 ordinalToYear
//   还原都不是公元 0 年（ord(-1)=0 → year -1，ord(1)=1 → year 1）。
//
// 本模块不依赖 DOM/React，供 dynasty-timeline.jsx 与测试共用。

import {
  JIANGSHAN_MIN_YEAR,
  isValidYear,
  yearToOrdinal,
} from "./jiangshan-time.js";

// 上游 minSpan = 60（_initTimelineBands）：短朝代带宽保底 60 年等效宽度。
export const BAND_MIN_SPAN = 60;

// 无朝代疆域快照的先秦朝代带紧凑上限（ADR 0018）：每条封顶 135 年等效宽度，
// 让上古/夏/商/西周/春秋易点击，同时不挤扁秦汉唐宋。
export const BAND_NO_SNAPSHOT_MAX_SPAN = 135;

/**
 * 战国（-403）之前的五条无快照静态朝代带（对齐《史记·五帝本纪》起点 -2697）。
 * 莫兰迪低饱和配色与 index.json 既有朝代色板协调。
 */
export const PRE_403_DYNASTIES = Object.freeze([
  Object.freeze({
    key: "shanggu",
    title: "上古（五帝）",
    shortTitle: "上古",
    tint: "#8b7b6b",
    from: -2697,
    to: -2071,
    hasSnapshot: false,
    phases: Object.freeze([]),
    overview: "前 2697 — 前 2071 · 黄帝、尧、舜、禹禅让与华夏早期文明（暂无朝代疆域快照，以大区底衬示意）",
  }),
  Object.freeze({
    key: "xia",
    title: "夏",
    tint: "#7a8468",
    from: -2070,
    to: -1601,
    hasSnapshot: false,
    phases: Object.freeze([]),
    overview: "前 2070 — 前 1601 · 大禹治水与夏王朝开启（暂无朝代疆域快照，以大区底衬示意）",
  }),
  Object.freeze({
    key: "shang",
    title: "商",
    tint: "#5e7378",
    from: -1600,
    to: -1047,
    hasSnapshot: false,
    phases: Object.freeze([]),
    overview: "前 1600 — 前 1047 · 成汤立商、盘庚迁殷与甲骨青铜文明（暂无朝代疆域快照，以大区底衬示意）",
  }),
  Object.freeze({
    key: "xizhou",
    title: "西周",
    tint: "#766a85",
    from: -1046,
    to: -771,
    hasSnapshot: false,
    phases: Object.freeze([]),
    overview: "前 1046 — 前 771 · 武王伐纣、周公制礼作乐与分封天下（暂无朝代疆域快照，以大区底衬示意）",
  }),
  Object.freeze({
    key: "chunqiu",
    title: "春秋",
    tint: "#946b54",
    from: -770,
    to: -404,
    hasSnapshot: false,
    phases: Object.freeze([]),
    overview: "前 770 — 前 404 · 平王东迁、诸侯争霸与百家思想萌兴（暂无朝代疆域快照，以大区底衬示意）",
  }),
]);

/**
 * 在战国（-403）起点索引左侧前置五条先秦无快照朝代带（幂等；非 -403 起点局部夹具保持原样）。
 */
export function withPre403Dynasties(dynasties) {
  if (!Array.isArray(dynasties) || dynasties.length === 0) return [];
  if (dynasties[0].from < JIANGSHAN_MIN_YEAR) return dynasties;
  if (dynasties[0].from === JIANGSHAN_MIN_YEAR) {
    return [...PRE_403_DYNASTIES, ...dynasties];
  }
  return dynasties;
}

/**
 * 按长河时间轴解析导航朝代（包含前 403 之前五条无快照朝代，供时间轴与抽屉导航用；
 * 疆域快照加载仍须走 resolveDynasty，对 < -403 返回 null）。
 */
export function resolveTimelineDynasty(index, year) {
  if (!index || !Array.isArray(index.dynasties) || !isValidYear(year)) return null;
  const full = withPre403Dynasties(index.dynasties);
  for (const d of full) {
    if (year >= d.from && year <= d.to) return d;
  }
  return null;
}

// 标签分级阈值（按带宽占比）：上游用实测像素宽度动态判定
// （_refreshBandLabels），本站用占比近似——在常见轨道宽度（≥900px）下
// 等效：占比 <3.5% ≈ <32px 放不下 12px 字号标签 → compact（10.5px）；
// <1.5% ≈ <14px → narrow（隐藏文字，保留色带可点）。
export const LABEL_COMPACT_FRAC = 0.035;
export const LABEL_NARROW_FRAC = 0.015;

/**
 * 由朝代列表构建带模型。
 * @param {array} dynasties  [{key,title,tint,from,to,phases?}]
 * @returns {{bands: array, totalWeight: number}}
 *   bands[i] = {key,title,tint,from,to,fromOrd,toOrd,weight,offset}
 */
export function buildBands(dynasties) {
  const bands = (Array.isArray(dynasties) ? dynasties : []).map((d) => {
    const fromOrd = yearToOrdinal(d.from);
    const toOrd = yearToOrdinal(d.to);
    const rawSpan = toOrd - fromOrd;
    const isSnapshotFree =
      d.hasSnapshot === false || (Array.isArray(d.phases) && d.phases.length === 0);
    const cappedSpan = isSnapshotFree
      ? Math.min(rawSpan, BAND_NO_SNAPSHOT_MAX_SPAN)
      : rawSpan;
    return {
      key: d.key,
      title: d.title,
      shortTitle: d.shortTitle ?? null,
      tint: d.tint,
      from: d.from,
      to: d.to,
      hasSnapshot: !isSnapshotFree,
      phases: Array.isArray(d.phases) ? d.phases : [],
      overview: d.overview ?? null,
      fromOrd,
      toOrd,
      weight: Math.max(cappedSpan, BAND_MIN_SPAN),
    };
  });
  const totalWeight = bands.reduce((acc, b) => acc + b.weight, 0) || 1;
  let acc = 0;
  for (const b of bands) {
    b.offset = acc / totalWeight;
    acc += b.weight;
  }
  return { bands, totalWeight };
}

/**
 * 年份序号 → 所属带下标。边界年份属于后一个朝代（上游 _findDynastyIndex 语义）。
 */
export function findBandIndex(bands, yearOrd) {
  for (let i = bands.length - 1; i >= 0; i--) {
    if (yearOrd >= bands[i].fromOrd) return i;
  }
  return 0;
}

/**
 * 年份序号 → 轨道进度 0..1（分段线性：带内按序号比例）。
 */
export function yearToProgress(model, yearOrd) {
  const { bands, totalWeight } = model;
  if (!bands.length) return 0;
  const i = findBandIndex(bands, yearOrd);
  const b = bands[i];
  const span = Math.max(1, b.toOrd - b.fromOrd);
  const local = Math.min(1, Math.max(0, (yearOrd - b.fromOrd) / span));
  return b.offset + local * (b.weight / totalWeight);
}

/**
 * 轨道进度 0..1 → 年份序号（分段线性反解；越界钳制到首末带端点）。
 * 返回值是序号：经 ordinalToYear 还原永不为公元 0 年。
 */
export function progressToYearOrd(model, frac) {
  const { bands, totalWeight } = model;
  if (!bands.length) return 0;
  const clamped = Math.min(0.999999, Math.max(0, frac));
  let i = bands.length - 1;
  while (i > 0 && bands[i].offset > clamped) i--;
  const b = bands[i];
  const weightFrac = b.weight / totalWeight;
  if (!weightFrac) return b.fromOrd;
  const local = (clamped - b.offset) / weightFrac;
  return Math.round(b.fromOrd + local * (b.toOrd - b.fromOrd));
}

/**
 * 带标签分级："" | "is-compact" | "is-narrow"（上游实测像素判定的占比近似）。
 * @param {number} frac  带宽占比 weight/totalWeight
 */
export function bandLabelClass(frac) {
  if (frac < LABEL_NARROW_FRAC) return "is-narrow";
  if (frac < LABEL_COMPACT_FRAC) return "is-compact";
  return "";
}
