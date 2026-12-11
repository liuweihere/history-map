// 足迹路线「按时间线生长」动画 + 沿线流光（spec 0001 §4.7 增强）。
//
// 三条不能省的约束（都是实测得出的）：
// 1. 时间顺序只能从 stops 还原。导出的 route 按 segment 分组（solid 在前、dashed 在后），
//    不是时间顺序；照 feature 顺序动画会把「虚线那一段」画到最后。
// 2. 分段规则必须与 wiki/scripts/footprint-route.mjs 逐条一致：只连 connects === true
//    的站；相邻可考站之间若夹着 connects === false 的站，该段为 dashed。
//    site 不能 import wiki 脚本，由 footprint-anim.test.mjs 交叉比对两边结果防漂移。
// 3. MapLibre 5.24 没有 line-trim-offset，也不支持 line-dasharray 偏移动画，
//    所以「生长」只能每帧 source.setData 裁切几何。fake map（无 setData）直接退回静态整条。
//
// 动画纯属视觉：不改任何数据、不加可点击层、不移动相机。

import {
  FOOTPRINT_ROUTE_SOURCE,
  applyFootprintRoute,
  clearFootprintRoute,
  footprintPlace,
} from "./footprint-layers.js";

/** 每段（相邻两站）的生长时长；段多时总时长封顶，避免长途诗人动画拖到 10s。 */
export const FOOTPRINT_REVEAL_LEG_MS = 900;
export const FOOTPRINT_REVEAL_MAX_MS = 3600;
/** 首帧先等相机停下，再开始画。
 *  相机 flyTo 是 900ms（§4.8），lead 必须盖住它：否则线在用户视线还没落到地图上时
 *  就已经画完一半，观感是「一进来点就已经全在」。 */
export const FOOTPRINT_REVEAL_LEAD_MS = 900;
/** 生长结束后沿线的循环流光周期。 */
export const FOOTPRINT_FLOW_PERIOD_MS = 6000;
/** 帧率上限 30fps：DOM marker 的 setLngLat 本身很轻，没必要每帧算。 */
export const FOOTPRINT_FRAME_MS = 33;
/** 流光两端淡入淡出的相位宽度（避免回绕瞬间「瞬移」）。 */
const FLOW_FADE = 0.08;

const EMPTY_ROUTE = Object.freeze({ type: "FeatureCollection", features: [] });

const emptyRoute = () => ({ type: "FeatureCollection", features: [] });

/** 线段平面长度（按中点纬度压缩经度，中国范围内足够均匀）。 */
function legLength([a, b]) {
  const midLat = ((a[1] + b[1]) / 2) * (Math.PI / 180);
  return Math.hypot((b[0] - a[0]) * Math.cos(midLat), b[1] - a[1]);
}

/**
 * stops（导出器已按年份升序）→ 按时间顺序的线段序列。
 * @param {Array<object>|null} stops
 * @returns {Array<{segment:"solid"|"dashed", coordinates:number[][]}>}
 */
export function buildFootprintLegs(stops) {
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
      legs.push({
        segment: hasUncertainBetween ? "dashed" : "solid",
        coordinates: [
          [previous.lng, previous.lat],
          [current.lng, current.lat],
        ],
      });
    }
    previousIndex = index;
  }
  return legs;
}

/**
 * 每个站点的「线到达它」时刻（毫秒，从播放开始算）。
 *
 * 站点不能一开始就全亮：线在长、点已经全在，孩子读到的是「一堆点 + 一条乱线」。
 * 时刻按线段长度的累计比例换算，与播放用的缓动（ease-out cubic）反解对齐，
 * 所以点是在流光头触到它的那一刻才浮出来的。
 *
 * 年份不可考的站不在线上：跟随前一个可连站同时出现（没有前站则一开始就在）。
 *
 * @param {Array<object>|null} stops
 * @returns {Array<{order:number|string, ms:number}>}
 */
export function stopRevealDelays(stops) {
  if (!Array.isArray(stops)) return [];
  const usable = [];
  for (const stop of stops) {
    const place = footprintPlace(stop);
    if (place) usable.push({ stop, lng: place.lng, lat: place.lat });
  }
  const legs = drawableLegs(buildFootprintLegs(stops));
  if (legs.length === 0) return [];

  const lengths = legs.map((leg) => legLength(leg.coordinates));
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
    // 与生长用同一条时间轴（线性）：点恰好在线头触到它的那一刻浮出。
    out.push({
      order: stop?.order ?? index,
      ms: Math.round(FOOTPRINT_REVEAL_LEAD_MS + fraction * duration),
    });
  }
  return out;
}

/** 有效线段（去掉零长度：同年同坐标的骨架站 + 诗站会退化）。 */function drawableLegs(legs) {
  if (!Array.isArray(legs)) return [];
  return legs.filter((leg) => legLength(leg.coordinates) > 0);
}

/** 生长动画总时长：段数线性、封顶。 */
export function revealDuration(legs) {
  const count = drawableLegs(legs).length;
  if (count === 0) return 0;
  return Math.min(FOOTPRINT_REVEAL_MAX_MS, count * FOOTPRINT_REVEAL_LEG_MS);
}

/**
 * 任意进度下的路线几何（真·裁切，不是靠透明度遮）。
 * 同一段的多条折线合并为一条 MultiLineString，与导出器分组方式一致。
 * @param {Array<{segment:string, coordinates:number[][]}>} legs
 * @param {number} progress 0–1
 */
export function routeAtProgress(legs, progress) {
  const list = drawableLegs(legs);
  const ratio = Number(progress);
  if (list.length === 0 || !Number.isFinite(ratio) || ratio <= 0) return emptyRoute();

  const clamped = Math.min(1, ratio);
  const total = list.reduce((sum, leg) => sum + legLength(leg.coordinates), 0);
  const target = total * clamped;

  /** @type {Record<string, {segment:string, lines:number[][][]}>} */
  const groups = { solid: { segment: "solid", lines: [] }, dashed: { segment: "dashed", lines: [] } };
  let activeLine = null;
  let activeSegment = null;
  let travelled = 0;

  for (const leg of list) {
    if (travelled >= target) break;
    const length = legLength(leg.coordinates);
    const take = Math.min(length, target - travelled);
    const [from, to] = leg.coordinates;
    const end =
      take >= length
        ? to
        : [from[0] + (to[0] - from[0]) * (take / length), from[1] + (to[1] - from[1]) * (take / length)];

    const group = groups[leg.segment];
    if (group) {
      if (leg.segment !== activeSegment) {
        activeLine = [from, end];
        group.lines.push(activeLine);
        activeSegment = leg.segment;
      } else {
        activeLine.push(end);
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

/**
 * 进度 → 坐标（流光用）。
 * @returns {[number, number]|null}
 */
export function pointAtProgress(legs, progress) {
  const list = drawableLegs(legs);
  const ratio = Number(progress);
  if (list.length === 0 || !Number.isFinite(ratio)) return null;
  const clamped = Math.min(1, Math.max(0, ratio));
  const total = list.reduce((sum, leg) => sum + legLength(leg.coordinates), 0);
  if (!(total > 0)) return null;
  let target = total * clamped;

  for (const leg of list) {
    const length = legLength(leg.coordinates);
    if (target <= length) {
      const [from, to] = leg.coordinates;
      const t = length === 0 ? 0 : target / length;
      return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    }
    target -= length;
  }
  const last = list[list.length - 1].coordinates;
  return [last[1][0], last[1][1]];
}

/** 流光不透明度：两端各淡出 FLOW_FADE，回绕时不瞬移。 */
export function flowOpacity(phase) {
  const p = Number(phase);
  if (!Number.isFinite(p)) return 0;
  const wrapped = ((p % 1) + 1) % 1;
  if (wrapped < FLOW_FADE) return wrapped / FLOW_FADE;
  if (wrapped > 1 - FLOW_FADE) return (1 - wrapped) / FLOW_FADE;
  return 1;
}

/** 系统级「减少动态效果」——尊重即不做任何动画（含流光）。 */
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
 * 在地图上播放一次「按时间线生长」，结束后沿路线循环流光。
 *
 * 无法动画的三种情况一律退回静态整条（不静默不画）：
 *   - 没有 route / 没有可连的段；
 *   - prefers-reduced-motion；
 *   - source 不支持 setData（组件测试的 fake map）。
 *
 * @param {object} options
 * @param {object} options.map
 * @param {object|null} options.route  person.route（导出的权威几何，收尾用它，避免与裁切结果不一致）
 * @param {Array|null} options.stops
 * @param {{moveTo?:Function,setOpacity?:Function}|null} options.comet 流光点
 * @param {boolean} [options.reducedMotion]
 * @returns {() => void} 停止函数
 */
export function playFootprintRoute({
  map,
  route,
  stops,
  comet = null,
  reducedMotion = false,
  now = defaultNow,
  raf = defaultRaf,
  caf = defaultCaf,
} = {}) {
  const noop = () => {};
  const full = route && Array.isArray(route.features) && route.features.length > 0 ? route : null;
  const legs = drawableLegs(buildFootprintLegs(stops));

  if (!map || !full || legs.length === 0 || reducedMotion) {
    applyFootprintRoute(map, full ?? EMPTY_ROUTE);
    return noop;
  }

  // 先按零进度建好 source + 两个 layer（applyFootprintRoute 默认会因空集合跳过）。
  applyFootprintRoute(map, EMPTY_ROUTE, { keepEmpty: true });
  const source = map.getSource?.(FOOTPRINT_ROUTE_SOURCE);
  if (typeof source?.setData !== "function") {
    clearFootprintRoute(map);
    applyFootprintRoute(map, full);
    return noop;
  }

  const duration = revealDuration(legs);
  const period = Math.max(FOOTPRINT_FLOW_PERIOD_MS, duration);
  let stopped = false;
  let startedAt = null;
  let lastFrameAt = -Infinity;
  let revealDoneAt = null;
  let handle = null;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (handle != null) caf(handle);
    handle = null;
    comet?.setOpacity?.(0);
  };

  const paint = (progress, opacity) => {
    source.setData(routeAtProgress(legs, progress));
    const tip = pointAtProgress(legs, progress);
    if (tip && comet) {
      comet.moveTo?.(tip);
      comet.setOpacity?.(opacity);
    }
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

    if (revealDoneAt == null) {
      const elapsed = time - startedAt - FOOTPRINT_REVEAL_LEAD_MS;
      const raw = elapsed <= 0 ? 0 : Math.min(1, elapsed / duration);
      // 线性生长（不用 ease-out）。
      // ease-out 前段极快，2 段线里前两个站在 391ms 内接连到达，观感就是「一起来了」；
      // 线性让各站按路程等距到达，站点出现的先后才读得出来。
      const eased = raw;
      if (raw >= 1) {
        // 收尾用导出器给的权威几何，保证最终帧与静态态逐字节一致。
        source.setData(full);
        revealDoneAt = time;
        const tip = pointAtProgress(legs, 1);
        if (tip && comet) comet.moveTo?.(tip);
      } else {
        paint(eased, elapsed <= 0 ? 0 : 1);
      }
      if (revealDoneAt != null && !comet) {
        stopped = true;
        handle = null;
        return;
      }
    } else if (comet) {
      const phase = ((time - revealDoneAt) / period) % 1;
      const tip = pointAtProgress(legs, phase);
      if (tip) {
        comet.moveTo?.(tip);
        comet.setOpacity?.(flowOpacity(phase));
      }
    }

    handle = raf(tick);
  };

  handle = raf(tick);
  return stop;
}
