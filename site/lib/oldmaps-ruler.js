/**
 * 精密年份标尺纯函数模块（OldMapsOnline Discover History 风格双段自适应比例尺）。
 *
 * 将全部有效历史年份（前2070—1948，无公元 0 年）单调映射到 [0, 1]：
 * - 第一段（先秦：前2070—前403）占 [0, 0.24]，保证早期跨度紧凑不挤扁秦汉唐宋；
 * - 第二段（战国至现代：前403—1948）占 [0.24, 1]，刻度精细、单步易控；
 * 两端（0% = 前2070、100% = 1948）单次拖拽即可完整触达。
 */

import {
  TIMELINE_MIN_YEAR,
  JIANGSHAN_MAX_YEAR,
  yearToOrdinal,
  ordinalToYear,
  clampYear,
} from "./jiangshan-time.js";

export const RULER_SPLIT_YEAR = -403;
export const RULER_SPLIT_FRAC = 0.24;

const MIN_ORD = yearToOrdinal(TIMELINE_MIN_YEAR);
const SPLIT_ORD = yearToOrdinal(RULER_SPLIT_YEAR);
const MAX_ORD = yearToOrdinal(JIANGSHAN_MAX_YEAR);

function formatTickLabel(year) {
  if (year < 0) return `前${-year}`;
  if (year === 1) return "公元1";
  return String(year);
}

/**
 * 年份 -> 标尺归一化进度 [0, 1]。
 */
export function yearToRulerProgress(year) {
  const clamped = clampYear(year);
  if (clamped === null) return 0;
  const ord = yearToOrdinal(clamped);
  if (ord <= MIN_ORD) return 0;
  if (ord >= MAX_ORD) return 1;
  if (ord <= SPLIT_ORD) {
    return ((ord - MIN_ORD) / (SPLIT_ORD - MIN_ORD)) * RULER_SPLIT_FRAC;
  }
  return RULER_SPLIT_FRAC + ((ord - SPLIT_ORD) / (MAX_ORD - SPLIT_ORD)) * (1 - RULER_SPLIT_FRAC);
}

/**
 * 标尺归一化进度 [0, 1] -> 合法整数年份（严格无零年，两端精确命中 TIMELINE_MIN_YEAR 与 JIANGSHAN_MAX_YEAR）。
 */
export function rulerProgressToYear(frac) {
  if (!Number.isFinite(frac)) return TIMELINE_MIN_YEAR;
  if (frac <= 0) return TIMELINE_MIN_YEAR;
  if (frac >= 1) return JIANGSHAN_MAX_YEAR;
  const ord =
    frac <= RULER_SPLIT_FRAC
      ? MIN_ORD + (frac / RULER_SPLIT_FRAC) * (SPLIT_ORD - MIN_ORD)
      : SPLIT_ORD + ((frac - RULER_SPLIT_FRAC) / (1 - RULER_SPLIT_FRAC)) * (MAX_ORD - SPLIT_ORD);
  return clampYear(ordinalToYear(Math.round(ord))) ?? TIMELINE_MIN_YEAR;
}

/**
 * 按序数年份步进（严格跳过公元 0 年并钳制在合法范围）。
 */
export function stepRulerYear(year, delta) {
  const clamped = clampYear(year);
  if (clamped === null || !Number.isInteger(delta)) return clamped ?? TIMELINE_MIN_YEAR;
  const targetOrd = Math.max(MIN_ORD, Math.min(MAX_ORD, yearToOrdinal(clamped) + delta));
  return clampYear(ordinalToYear(targetOrd)) ?? clamped;
}

/**
 * 生成确定性三级刻度列表（major 带数字标签 / medium / minor），不含公元 0 年。
 */
export function buildRulerTicks() {
  const majorSet = new Set([
    TIMELINE_MIN_YEAR, -1500, -1000, RULER_SPLIT_YEAR,
    -200, 1, 200, 400, 600, 800, 1000, 1200, 1400, 1600, 1800, JIANGSHAN_MAX_YEAR,
  ]);
  const mediumSet = new Set([
    -1800, -1200, -770, -600,
    -300, -100, 100, 300, 500, 700, 900, 1100, 1300, 1500, 1700, 1900,
  ]);

  const byYear = new Map();
  const put = (year, tier) => {
    if (!Number.isInteger(year) || year === 0) return;
    if (year < TIMELINE_MIN_YEAR || year > JIANGSHAN_MAX_YEAR) return;
    if (byYear.has(year)) return;
    byYear.set(year, {
      year,
      pct: yearToRulerProgress(year) * 100,
      tier,
      label: tier === "major" ? formatTickLabel(year) : null,
    });
  };

  for (const y of majorSet) put(y, "major");
  for (const y of mediumSet) put(y, "medium");

  // 第一段（先秦）：每 100 年一条细刻度
  for (let y = -2000; y <= -500; y += 100) put(y, "minor");

  // 第二段（战国至1948）：每 20 年一条细刻度（跳过 0 年）
  for (let y = -380; y <= JIANGSHAN_MAX_YEAR; y += 20) {
    if (y !== 0) put(y, "minor");
  }

  return [...byYear.values()].sort((a, b) => a.year - b.year);
}
