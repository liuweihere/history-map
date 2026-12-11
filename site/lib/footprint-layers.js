// 足迹路线图层与站点标记（spec 0001 §4.7）。
//
// 纯 map-like 操作，便于 fake map 测试；统一添加与移除，退出足迹态不留残余。
// - 路线：source `footprint-route`，两个 line layer 按 `properties.segment`
//   分别画实线 / 虚线（输出恒为 MultiLineString，绝无 Polygon）。
// - 标记：复用 `map-marker` DOM 契约，class 追加 `map-marker--footprint`。
//
// 图层顺序：与故事路线同层（走廊之上）；两态互斥，无需共存排序。

export const FOOTPRINT_ROUTE_SOURCE = "footprint-route";
export const FOOTPRINT_ROUTE_SOLID_LAYER = "footprint-route-solid";
export const FOOTPRINT_ROUTE_DASHED_LAYER = "footprint-route-dashed";

const LINE_COLOR = "#A33A2B";

/** 足迹坐标必须落在 18–54 / 73–135；越界不画点（不静默画到境外）。 */
export function validFootprintStop(stop) {
  return footprintPlace(stop) != null;
}

/**
 * 单站合法坐标（唯一校验处，供首帧/选站/图层复用）。
 * @returns {{lng:number, lat:number}|null}
 */
export function footprintPlace(stop) {
  const place = stop?.place;
  if (!place) return null;
  const { lng, lat } = place;
  const ok =
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lng >= 73 && lng <= 135 &&
    lat >= 18 && lat <= 54;
  return ok ? { lng, lat } : null;
}

export function clearFootprintRoute(map) {
  if (!map) return;
  if (map.getLayer?.(FOOTPRINT_ROUTE_DASHED_LAYER)) map.removeLayer(FOOTPRINT_ROUTE_DASHED_LAYER);
  if (map.getLayer?.(FOOTPRINT_ROUTE_SOLID_LAYER)) map.removeLayer(FOOTPRINT_ROUTE_SOLID_LAYER);
  if (map.getSource?.(FOOTPRINT_ROUTE_SOURCE)) map.removeSource(FOOTPRINT_ROUTE_SOURCE);
}

/**
 * 添加足迹路线（走廊之上）。
 * @param {object} map
 * @param {object|null} route  person.route（FeatureCollection，properties.segment）
 * @param {{keepEmpty?: boolean}} [options] keepEmpty：空集合也建好 source + layer，
 *   供生长动画逐帧 setData（否则空集合会被当成「无路线」直接跳过）
 * @returns {boolean} 是否实际添加
 */
export function applyFootprintRoute(map, route, { keepEmpty = false } = {}) {
  if (!map) return false;
  clearFootprintRoute(map);
  const features = Array.isArray(route?.features) ? route.features : [];
  if (features.length === 0 && !keepEmpty) return false;
  map.addSource(FOOTPRINT_ROUTE_SOURCE, { type: "geojson", data: route });
  map.addLayer({
    id: FOOTPRINT_ROUTE_SOLID_LAYER,
    type: "line",
    source: FOOTPRINT_ROUTE_SOURCE,
    filter: ["==", ["get", "segment"], "solid"],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": LINE_COLOR,
      "line-width": 2.5,
      "line-opacity": 0.9,
    },
  });
  map.addLayer({
    id: FOOTPRINT_ROUTE_DASHED_LAYER,
    type: "line",
    source: FOOTPRINT_ROUTE_SOURCE,
    filter: ["==", ["get", "segment"], "dashed"],
    layout: { "line-cap": "butt", "line-join": "round" },
    paint: {
      "line-color": LINE_COLOR,
      "line-width": 2,
      "line-opacity": 0.65,
      "line-dasharray": [1.5, 2.5],
    },
  });
  return true;
}

/** 政权 / 走廊重建后把足迹路线提到最上（与故事路线同层）。 */
export function keepFootprintRouteOnTop(map) {
  if (!map?.getLayer?.(FOOTPRINT_ROUTE_SOLID_LAYER) || !map.moveLayer) return;
  map.moveLayer(FOOTPRINT_ROUTE_SOLID_LAYER);
  if (map.getLayer(FOOTPRINT_ROUTE_DASHED_LAYER)) map.moveLayer(FOOTPRINT_ROUTE_DASHED_LAYER);
}

/**
 * 站点标记 DOM：只显示地名（纯 textContent，无 innerHTML 注入）。
 *
 * 地图上不显示年份（2026-12-10 三方案合并裁定）：
 * - 6-7 岁读不懂 `727`，且它与地名同权重会抢地名的位；
 * - 727 本身是 medium 可信度（727/728/730 三说），换成「他 26 岁」等于
 *   把「年份有争议」包装成「年龄确定」，违反 ADR 0002 的诚实原则。
 * 年份与不确定性仍进 aria-label，并在抽屉诗单里逐站显示。
 *
 * 追加 `map-marker--footprint` 与 `data-footprint-order`（选中态用）。
 */
export function createFootprintMarkerNode(stop, index = 0) {
  const wrapper = document.createElement("div");
  wrapper.className = "map-marker map-marker--footprint";
  wrapper.dataset.footprintOrder = String(stop?.order ?? index);
  if (stop?.connects === false) wrapper.dataset.certainty = "low";
  const labelText = [stop?.place?.name, Number.isInteger(stop?.year) ? stop.year : null]
    .filter((v) => v != null && v !== "")
    .join(" ");
  if (labelText) wrapper.setAttribute("aria-label", `${labelText}（足迹站）`);

  const anchor = document.createElement("span");
  anchor.className = "map-marker__anchor";
  for (const cls of ["map-marker__halo", "map-marker__dot", "map-marker__sigil"]) {
    const s = document.createElement("span");
    s.className = cls;
    anchor.append(s);
  }

  const label = document.createElement("span");
  label.className = "map-marker__label";
  const strong = document.createElement("strong");
  strong.textContent = stop?.place?.name ?? "";
  label.append(strong);

  // 只留「不确定性」这类必须说清的信息，且视觉隐藏（空心点已经表达）。
  // 不显示年份、不显示「无诗」以外的内容。
  const meta = [];
  if (stop?.connects === false) meta.push("年份不可考");
  if (stop?.kind === "narrative") meta.push("无诗");
  if (meta.length) {
    const em = document.createElement("em");
    em.className = "map-marker__meta";
    em.textContent = meta.join(" · ");
    label.append(em);
  }

  // 标签挂在锚点盒内部：锚点是 22×22 的 relative 参照，
  // 标签用绝对定位贴在它右侧。挂在外层会让 MapLibre 的 marker 容器
  // 参与宽度计算，标签位置随容器宽度漂移（实测被推到屏幕外）。
  anchor.append(label);
  wrapper.append(anchor);
  return wrapper;
}

/**
 * 路线流光点（纯装饰：不吃点击、无文本，读屏忽略）。
 * 由 footprint-anim 每帧改位置与透明度；opacity 初值 0，没动画时不可见。
 */
export function createFootprintCometNode() {
  const wrapper = document.createElement("div");
  wrapper.className = "footprint-comet";
  wrapper.setAttribute("aria-hidden", "true");
  for (const cls of ["footprint-comet__halo", "footprint-comet__core"]) {
    const span = document.createElement("span");
    span.className = cls;
    wrapper.append(span);
  }
  return wrapper;
}
