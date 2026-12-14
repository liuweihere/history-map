// 足迹路线图层、往返弧线、当前航段聚光与同城合并路牌（spec 0001 §4.7 + 2026-12-14 Variant C 定稿）。
//
// 纯 map-like 操作，便于 fake map 测试；统一添加与移除，退出足迹态不留残余。
// - 路线：source `footprint-route`，两个 line layer 按 `properties.segment`
//   分别画实线 / 虚线（输出恒为 MultiLineString，绝无 Polygon）。
// - 当前航段聚光：source `footprint-active-leg`，暖白底晕 + 朱砂高亮线，突出通往当前选中站的一程。
// - 标记：同城多次到访（如长安×2、山阴×3）合并为一枚路牌，并列可独立点击的程次徽章。

export const FOOTPRINT_ROUTE_SOURCE = "footprint-route";
export const FOOTPRINT_ROUTE_SOLID_LAYER = "footprint-route-solid";
export const FOOTPRINT_ROUTE_DASHED_LAYER = "footprint-route-dashed";

export const FOOTPRINT_ACTIVE_LEG_SOURCE = "footprint-active-leg";
export const FOOTPRINT_ACTIVE_LEG_HALO_LAYER = "footprint-active-leg-halo";
export const FOOTPRINT_ACTIVE_LEG_LINE_LAYER = "footprint-active-leg-line";

const LINE_COLOR = "#A33A2B";
const ACTIVE_HALO_COLOR = "#FFF6E6";
const ACTIVE_LINE_COLOR = "#D13620";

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

/**
 * 将相邻站直线弦采样为地理二次贝塞尔微弧（输出恒为坐标点列，构成 MultiLineString）。
 * 右手法向量使往返同城（A→B 与 B→A）自动分居两侧成环，消除折返线重叠。
 */
export function sampleFootprintArc(from, to, curvature = 0.16, steps = 22) {
  if (!Array.isArray(from) || !Array.isArray(to)) return [];
  if (!(curvature > 0)) return [from, to];
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dist = Math.hypot(dx, dy);
  if (!(dist > 1e-5)) return [from, to];

  const nx = -dy / dist;
  const ny = dx / dist;
  const offset = Math.min(2.2, Math.max(0.18, dist * curvature));
  const cx = (from[0] + to[0]) / 2 + nx * offset;
  const cy = (from[1] + to[1]) / 2 + ny * offset;

  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const inv = 1 - t;
    points.push([
      inv * inv * from[0] + 2 * inv * t * cx + t * t * to[0],
      inv * inv * from[1] + 2 * inv * t * cy + t * t * to[1],
    ]);
  }
  return points;
}

/**
 * 计算通往当前选中站（activeOrder）的单一可连线航段几何（MultiLineString）。
 * 首站、低可信站（connects !== true）或不足两站时返回空 FeatureCollection。
 */
export function buildActiveFootprintLeg(stops, activeOrder, curvature = 0.16) {
  const empty = { type: "FeatureCollection", features: [] };
  if (!Array.isArray(stops) || activeOrder == null) return empty;
  const connected = stops.filter((s) => s?.connects === true && footprintPlace(s));
  const idx = connected.findIndex((s) => String(s.order) === String(activeOrder));
  if (idx <= 0) return empty;
  const prev = footprintPlace(connected[idx - 1]);
  const curr = footprintPlace(connected[idx]);
  if (!prev || !curr) return empty;
  const coords = sampleFootprintArc([prev.lng, prev.lat], [curr.lng, curr.lat], curvature);
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { segment: "active" },
        geometry: { type: "MultiLineString", coordinates: [coords] },
      },
    ],
  };
}

export function clearActiveFootprintLeg(map) {
  if (!map) return;
  if (map.getLayer?.(FOOTPRINT_ACTIVE_LEG_LINE_LAYER)) map.removeLayer(FOOTPRINT_ACTIVE_LEG_LINE_LAYER);
  if (map.getLayer?.(FOOTPRINT_ACTIVE_LEG_HALO_LAYER)) map.removeLayer(FOOTPRINT_ACTIVE_LEG_HALO_LAYER);
  if (map.getSource?.(FOOTPRINT_ACTIVE_LEG_SOURCE)) map.removeSource(FOOTPRINT_ACTIVE_LEG_SOURCE);
}

export function applyActiveFootprintLeg(map, featureCollection) {
  if (!map || typeof map.addSource !== "function") return false;
  clearActiveFootprintLeg(map);
  const features = Array.isArray(featureCollection?.features) ? featureCollection.features : [];
  if (features.length === 0) return false;
  map.addSource(FOOTPRINT_ACTIVE_LEG_SOURCE, { type: "geojson", data: featureCollection });
  map.addLayer({
    id: FOOTPRINT_ACTIVE_LEG_HALO_LAYER,
    type: "line",
    source: FOOTPRINT_ACTIVE_LEG_SOURCE,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ACTIVE_HALO_COLOR,
      "line-width": 7,
      "line-opacity": 0.88,
    },
  });
  map.addLayer({
    id: FOOTPRINT_ACTIVE_LEG_LINE_LAYER,
    type: "line",
    source: FOOTPRINT_ACTIVE_LEG_SOURCE,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ACTIVE_LINE_COLOR,
      "line-width": 3.8,
      "line-opacity": 1,
    },
  });
  return true;
}

export function clearFootprintRoute(map) {
  if (!map) return;
  clearActiveFootprintLeg(map);
  if (map.getLayer?.(FOOTPRINT_ROUTE_DASHED_LAYER)) map.removeLayer(FOOTPRINT_ROUTE_DASHED_LAYER);
  if (map.getLayer?.(FOOTPRINT_ROUTE_SOLID_LAYER)) map.removeLayer(FOOTPRINT_ROUTE_SOLID_LAYER);
  if (map.getSource?.(FOOTPRINT_ROUTE_SOURCE)) map.removeSource(FOOTPRINT_ROUTE_SOURCE);
}

/**
 * 添加足迹路线（走廊之上）。
 * @param {object} map
 * @param {object|null} route  FeatureCollection（properties.segment）
 * @param {{keepEmpty?: boolean}} [options]
 * @returns {boolean}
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

/** 政权 / 走廊重建后把足迹路线及聚光层提到最上（与故事路线同层）。 */
export function keepFootprintRouteOnTop(map) {
  if (!map?.getLayer?.(FOOTPRINT_ROUTE_SOLID_LAYER) || !map.moveLayer) return;
  map.moveLayer(FOOTPRINT_ROUTE_SOLID_LAYER);
  if (map.getLayer(FOOTPRINT_ROUTE_DASHED_LAYER)) map.moveLayer(FOOTPRINT_ROUTE_DASHED_LAYER);
  if (map.getLayer(FOOTPRINT_ACTIVE_LEG_HALO_LAYER)) map.moveLayer(FOOTPRINT_ACTIVE_LEG_HALO_LAYER);
  if (map.getLayer(FOOTPRINT_ACTIVE_LEG_LINE_LAYER)) map.moveLayer(FOOTPRINT_ACTIVE_LEG_LINE_LAYER);
}

/**
 * 单站标记 DOM（兼容既有契约：只显示地名，纯 textContent，年份进 aria-label）。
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

  const meta = [];
  if (stop?.connects === false) meta.push("年份不可考");
  if (stop?.kind === "narrative") meta.push("无诗");
  if (meta.length) {
    const em = document.createElement("em");
    em.className = "map-marker__meta";
    em.textContent = meta.join(" · ");
    label.append(em);
  }

  anchor.append(label);
  wrapper.append(anchor);
  return wrapper;
}

/**
 * 同城重访分组（如王维/杜甫/杜牧/高适 2 次长安、陆游 3 次山阴、杨万里 3 次吉水）：
 * 同一坐标城市只立一枚路牌，避免多个 DOM 标记在同像素互相遮盖。
 */
export function groupFootprintStopsByCity(stops) {
  if (!Array.isArray(stops)) return [];
  const groups = [];
  const byKey = new Map();
  stops.forEach((stop, idx) => {
    const place = footprintPlace(stop);
    if (!place) return;
    const key = stop?.place?.place_id || `${place.lng.toFixed(2)},${place.lat.toFixed(2)}`;
    let group = byKey.get(key);
    if (!group) {
      group = {
        key,
        name: stop?.place?.name ?? "",
        lng: place.lng,
        lat: place.lat,
        visits: [],
      };
      byKey.set(key, group);
      groups.push(group);
    }
    group.visits.push({
      stop,
      isFirst: idx === 0,
      isLast: idx === stops.length - 1 && stops.length > 1,
    });
  });
  return groups;
}

/**
 * 城市合并路牌 DOM（纯 textContent，无 innerHTML）：
 * 并列展示各次到访的程次胶囊（如 `起1`、`2 · 终5`），点击具体程次直达该程，点击地名在同城多次到访间轮转。
 */
export function createFootprintCityMarkerNode(cityGroup, activeOrder = null, onSelectStop = null) {
  const visits = Array.isArray(cityGroup?.visits) ? cityGroup.visits : [];
  const orders = visits.map((v) => String(v.stop?.order ?? ""));
  const wrapper = document.createElement("div");
  wrapper.className = "map-marker map-marker--footprint footprint-city-marker";
  wrapper.dataset.footprintOrder = orders[0] ?? "1";
  wrapper.dataset.footprintOrders = orders.join(",");

  const allLow = visits.length > 0 && visits.every((v) => v.stop?.connects === false);
  if (allLow) wrapper.dataset.certainty = "low";

  const years = visits
    .map((v) => (Number.isInteger(v.stop?.year) ? v.stop.year : null))
    .filter((y) => y != null);
  const ariaParts = [cityGroup?.name, ...years].filter((v) => v != null && v !== "");
  if (ariaParts.length) wrapper.setAttribute("aria-label", `${ariaParts.join(" ")}（足迹站）`);

  const targetStr = String(activeOrder ?? "");
  const isSelected = activeOrder != null && orders.includes(targetStr);
  if (isSelected) wrapper.classList.add("is-selected");
  else if (activeOrder != null) wrapper.classList.add("is-dimmed");

  const cycleVisit = () => {
    if (!visits.length) return;
    const curIdx = visits.findIndex((v) => String(v.stop?.order ?? "") === String(wrapper.dataset.activeOrder ?? targetStr));
    const next = curIdx >= 0 ? visits[(curIdx + 1) % visits.length] : visits[0];
    onSelectStop?.(next.stop);
  };
  wrapper.dataset.activeOrder = targetStr;

  // 外层兜底点击（兼容直接 click(marker.getElement()) 的调用）
  wrapper.addEventListener("click", () => {
    cycleVisit();
  });

  const anchor = document.createElement("span");
  anchor.className = "map-marker__anchor";
  const dot = document.createElement("span");
  dot.className = "map-marker__dot";
  anchor.append(dot);

  const plate = document.createElement("div");
  plate.className = "footprint-city-marker__plate";

  const badges = document.createElement("span");
  badges.className = "footprint-city-marker__badges";

  for (const visit of visits) {
    const { stop, isFirst, isLast } = visit;
    const orderStr = String(stop?.order ?? "");
    const stepBtn = document.createElement("button");
    stepBtn.type = "button";
    stepBtn.dataset.stepOrder = orderStr;
    const stepActive = activeOrder != null && orderStr === targetStr;
    stepBtn.className = `footprint-city-marker__step${stepActive ? " is-active" : ""}${
      stop?.connects === false ? " is-low" : ""
    }`;
    const prefix = isFirst ? "起" : isLast ? "终" : "";
    stepBtn.textContent = `${prefix}${orderStr}`;
    stepBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      onSelectStop?.(stop);
    });
    badges.append(stepBtn);
  }

  const nameBtn = document.createElement("button");
  nameBtn.type = "button";
  nameBtn.className = "footprint-city-marker__name";
  nameBtn.textContent = cityGroup?.name ?? "";
  nameBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    cycleVisit();
  });

  plate.append(badges, nameBtn);
  anchor.append(plate);
  wrapper.append(anchor);
  return wrapper;
}
