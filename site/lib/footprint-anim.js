// 足迹路线「按时间线生长」动画（spec 0001 §4.7 增强；SPEC 0004 收敛为「静默生长」；支持微弧折线裁切）。
//
// 三条不能省的约束：
// 1. 时间顺序只能从 stops 还原。导出的 route 按 segment 分组（solid 在前、dashed 在后），
//    不是时间顺序；照 feature 顺序动画会把「虚线那一段」画到最后。
// 2. 分段规则必须与 wiki/scripts/footprint-route.mjs 逐条一致：只连 connects === true
//    的站；相邻可考站之间若夹着 connects === false 的站，该段为 dashed。
//    buildFootprintLegs(stops) 默认 curvature=0 与导出器逐字节对齐（由 footprint-anim.test.mjs 交叉比对）。
// 3. MapLibre 5.24 没有 line-trim-offset，所以「生长」每帧经 source.setData 沿折线顶点精确裁切几何。

import {
  FOOTPRINT_ROUTE_SOURCE,
  applyFootprintRoute,
  clearFootprintRoute,
  footprintPlace,
  sampleFootprintArc,
} from "./footprint-layers.js";

/** 每段（相邻两站）的生长时长；段多时总时长封顶，避免长途诗人动画拖到 10s。 */
export const FOOTPRINT_REVEAL_LEG_MS = 900;
export const FOOTPRINT_REVEAL_MAX_MS = 3600;
/** 首帧先等相机停下，再开始画（相机 fitBounds/flyTo 为 900ms）。 */
export const FOOTPRINT_REVEAL_LEAD_MS = 900;
/** 帧率上限 30fps。 */
export const FOOTPRINT_FRAME_MS = 33;

const EMPTY_ROUTE = Object.freeze({ type: "FeatureCollection", features: [] });
const emptyRoute = () => ({ type: "FeatureCollection", features: [] });

function segmentLength(a, b) {
  const midLat = ((a[1] + b[1]) / 2) * (Math.PI / 180);
  return Math.hypot((b[0] - a[0]) * Math.cos(midLat), b[1] - a[1]);
}

/** 任意多顶点折线（直线 2 点或弧线 N 点）的平面总长。 */
function polylineLength(coords) {
  if (!Array.isArray(coords) || coords.length < 2) return 0;
  let sum = 0;
  for (let i = 1; i < coords.length; i += 1) {
    sum += segmentLength(coords[i - 1], coords[i]);
  }
  return sum;
}

/** 沿多顶点折线截取前 targetLen 长度的子折线。 */
function slicePolyline(coords, targetLen) {
  if (!Array.isArray(coords) || coords.length < 2 || !(targetLen > 0)) return [];
  const out = [coords[0]];
  let remain = targetLen;
  for (let i = 1; i < coords.length; i += 1) {
    const a = coords[i - 1];
    const b = coords[i];
    const seg = segmentLength(a, b);
    if (!(seg > 0)) continue;
    if (remain >= seg - 1e-9) {
      out.push(b);
      remain -= seg;
      if (remain <= 1e-9 && i < coords.length - 1) break;
    } else {
      const ratio = remain / seg;
      out.push([a[0] + (b[0] - a[0]) * ratio, a[1] + (b[1] - a[1]) * ratio]);
      break;
    }
  }
  return out;
}

/**
 * stops（导出器已按年份升序）→ 按时间顺序的线段序列。
 * @param {Array<object>|null} stops
 * @param {{curvature?: number}} [options] curvature=0（默认）产出直线弦以逐字节对齐导出器；>0 产出往返微弧
 * @returns {Array<{segment:"solid"|"dashed", coordinates:number[][]}>}
 */
export function buildFootprintLegs(stops, { curvature = 0 } = {}) {
  if (!Array.isArray(stops)) return [];
  const usable = [];
  for (const stop of stops) {
    const place = footprintPlace(stop);
    if (place) usable.push({ stop, lng: place.lng, lat: place.lat });
  }

  const legs = [];
  let previousIndex = -1;
  for (let index = 0; index < usable.length; index += 1) {
    const current = usable[index];
    if (current.stop?.connects !== true) continue;
    if (previousIndex >= 0) {
      const previous = usable[previousIndex];
      const hasUncertainBetween = usable
        .slice(previousIndex + 1, index)
        .some((inner) => inner.stop?.connects !== true);
      const from = [previous.lng, previous.lat];
      const to = [current.lng, current.lat];
      const coordinates = curvature > 0 ? sampleFootprintArc(from, to, curvature) : [from, to];
      legs.push({
        segment: hasUncertainBetween ? "dashed" : "solid",
        coordinates,
      });
    }
    previousIndex = index;
  }
  return legs;
}

/** 由 stops 直接生成完整弧线 FeatureCollection（供终帧与静态回退使用）。 */
export function buildCurvedFootprintRoute(stops, curvature = 0.16) {
  return routeAtProgress(buildFootprintLegs(stops, { curvature }), 1);
}

/**
 * 每个站点的「线到达它」时刻（毫秒，从播放开始算）。
 */
export function stopRevealDelays(stops, { curvature = 0 } = {}) {
  if (!Array.isArray(stops)) return [];
  const usable = [];
  for (const stop of stops) {
    const place = footprintPlace(stop);
    if (place) usable.push({ stop, lng: place.lng, lat: place.lat });
  }
  const legs = drawableLegs(buildFootprintLegs(stops, { curvature }));
  if (legs.length === 0) return [];

  const lengths = legs.map((leg) => polylineLength(leg.coordinates));
  const total = lengths.reduce((sum, value) => sum + value, 0);
  if (!(total > 0)) return [];
  const duration = revealDuration(legs);

  const out = [];
  let cursor = 0;
  let travelled = 0;
  let previousConnected = false;
  for (let index = 0; index < usable.length; index += 1) {
    const { stop } = usable[index];
    if (stop?.connects === true) {
      if (previousConnected) travelled += lengths[cursor++] ?? 0;
      previousConnected = true;
    }
    const fraction = travelled / total;
    out.push({
      order: stop?.order ?? index,
      ms: Math.round(FOOTPRINT_REVEAL_LEAD_MS + fraction * duration),
    });
  }
  return out;
}

function drawableLegs(legs) {
  if (!Array.isArray(legs)) return [];
  return legs.filter((leg) => polylineLength(leg.coordinates) > 0);
}

/** 生长动画总时长：段数线性、封顶。 */
export function revealDuration(legs) {
  const count = drawableLegs(legs).length;
  if (count === 0) return 0;
  return Math.min(FOOTPRINT_REVEAL_MAX_MS, count * FOOTPRINT_REVEAL_LEG_MS);
}

/**
 * 任意进度下的路线几何（真·裁切）。
 * 同一段的多条连续折线首尾相接合并为一条 MultiLineString 子线，与导出器分组方式一致。
 */
export function routeAtProgress(legs, progress) {
  const list = drawableLegs(legs);
  const ratio = Number(progress);
  if (list.length === 0 || !Number.isFinite(ratio) || ratio <= 0) return emptyRoute();

  const clamped = Math.min(1, ratio);
  const total = list.reduce((sum, leg) => sum + polylineLength(leg.coordinates), 0);
  const target = total * clamped;

  const groups = { solid: { segment: "solid", lines: [] }, dashed: { segment: "dashed", lines: [] } };
  let activeLine = null;
  let activeSegment = null;
  let travelled = 0;

  for (const leg of list) {
    if (travelled >= target - 1e-9) break;
    const length = polylineLength(leg.coordinates);
    const take = Math.min(length, target - travelled);
    const sliced = take >= length - 1e-9 ? leg.coordinates : slicePolyline(leg.coordinates, take);
    if (sliced.length >= 2) {
      const group = groups[leg.segment];
      if (group) {
        if (leg.segment !== activeSegment || !activeLine) {
          activeLine = [...sliced];
          group.lines.push(activeLine);
          activeSegment = leg.segment;
        } else {
          // 同类连续段：接续除起点外的后续顶点，保持与导出器一致的连续折线结构
          for (let k = 1; k < sliced.length; k += 1) activeLine.push(sliced[k]);
        }
      }
    }
    travelled += length;
  }

  const features = ["solid", "dashed"]
    .filter((segment) => groups[segment].lines.length > 0)
    .map((segment) => ({
      type: "Feature",
      properties: { segment },
      geometry: { type: "MultiLineString", coordinates: groups[segment].lines },
    }));

  return { type: "FeatureCollection", features };
}

export function prefersReducedMotion() {
  try {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches === true;
  } catch {
    return false;
  }
}

const defaultNow = () =>
  typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();
const defaultRaf = (cb) =>
  typeof requestAnimationFrame === "function" ? requestAnimationFrame(cb) : setTimeout(() => cb(defaultNow()), 16);
const defaultCaf = (handle) => {
  if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(handle);
  else clearTimeout(handle);
};

/**
 * 在地图上播放一次「按时间线静默生长」，生长结束即停。
 */
export function playFootprintRoute({
  map,
  route,
  stops,
  curvature = 0,
  reducedMotion = false,
  now = defaultNow,
  raf = defaultRaf,
  caf = defaultCaf,
} = {}) {
  const noop = () => {};
  const legs = drawableLegs(buildFootprintLegs(stops, { curvature }));
  const derivedFull = curvature > 0 && legs.length > 0 ? routeAtProgress(legs, 1) : route;
  const full = derivedFull && Array.isArray(derivedFull.features) && derivedFull.features.length > 0
    ? derivedFull
    : null;

  if (!map || !full || legs.length === 0 || reducedMotion) {
    applyFootprintRoute(map, full ?? EMPTY_ROUTE);
    return noop;
  }

  applyFootprintRoute(map, EMPTY_ROUTE, { keepEmpty: true });
  const source = map.getSource?.(FOOTPRINT_ROUTE_SOURCE);
  if (typeof source?.setData !== "function") {
    clearFootprintRoute(map);
    applyFootprintRoute(map, full);
    return noop;
  }

  const duration = revealDuration(legs);
  let stopped = false;
  let startedAt = null;
  let lastFrameAt = -Infinity;
  let handle = null;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (handle != null) caf(handle);
    handle = null;
  };

  const tick = (stamp) => {
    if (stopped) return;
    const time = Number.isFinite(stamp) ? stamp : now();
    if (startedAt == null) {
      startedAt = time;
      lastFrameAt = time - FOOTPRINT_FRAME_MS;
    }
    if (time - lastFrameAt < FOOTPRINT_FRAME_MS) {
      handle = raf(tick);
      return;
    }
    lastFrameAt = time;

    const elapsed = time - startedAt - FOOTPRINT_REVEAL_LEAD_MS;
    const raw = elapsed <= 0 ? 0 : Math.min(1, elapsed / duration);
    if (raw >= 1) {
      source.setData(full);
      stopped = true;
      handle = null;
      return;
    }
    source.setData(routeAtProgress(legs, raw));
    handle = raf(tick);
  };

  handle = raf(tick);
  return stop;
}
