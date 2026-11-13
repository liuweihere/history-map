// PLAN §7A 任务 2/3 · 单一常驻地图上的故事图层（路线 / 手绘回退）与可信地点。
// 纯函数 + map-like 操作，便于 fake map 测试；统一添加与移除，退出故事不留残余。
//
// 图层顺序：底图 → 大区 → 政权 → 手绘回退（insert before 走廊）→ 走廊 → 故事路线（最上）。

import { CORRIDOR_KINDS } from "./exploration-map-layers.js";

export const STORY_OVERLAY_SOURCE = "story-overlay";
export const STORY_ROUTE_LAYER = "story-route-line";
export const STORY_HISTORICAL_SOURCE = "story-historical";
export const STORY_HISTORICAL_LAYER = "story-historical-fill";

function validLngLat(lng, lat) {
  return Number.isFinite(lng) && Number.isFinite(lat) && lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90;
}

/**
 * 故事已有的可信地点（仅有效坐标；不生成、不猜测）。
 * 附带 scene.markers 中的副标题；certainty=low 时标「位置近似」。
 */
export function trustedStoryPlaces(story) {
  const markers = new Map((story?.scene?.markers ?? []).map((m) => [m.place_id, m]));
  return (story?.places ?? [])
    .filter((p) => p && validLngLat(p.lng, p.lat))
    .map((p) => ({
      id: p.id,
      lng: p.lng,
      lat: p.lat,
      label: p.map_label ?? p.name ?? "",
      subtitle: markers.get(p.id)?.subtitle ?? "",
      kind: markers.get(p.id)?.kind ?? "place",
      approximate: p.certainty === "low" || p.certainty === "unknown",
    }));
}

/** 故事已有路线（仅 kind=route 的线要素；无路线不虚构）。 */
export function storyRouteCollection(story) {
  const features = (story?.scene?.geojson?.features ?? []).filter((f) =>
    f?.properties?.kind === "route" &&
    (f.geometry?.type === "LineString" || f.geometry?.type === "MultiLineString"));
  return { type: "FeatureCollection", features };
}

/** 显式定位目标：单点 → center；多点 → bounds；无 → null。 */
export function storyFocusTarget(places) {
  if (!Array.isArray(places) || places.length === 0) return null;
  if (places.length === 1) return { type: "point", center: [places[0].lng, places[0].lat] };
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const p of places) {
    w = Math.min(w, p.lng); e = Math.max(e, p.lng);
    s = Math.min(s, p.lat); n = Math.max(n, p.lat);
  }
  return { type: "bounds", bounds: [[w, s], [e, n]] };
}

function corridorBeforeId(map) {
  for (const kind of CORRIDOR_KINDS) {
    if (map.getLayer?.(`corridor-line-${kind}`)) return `corridor-line-${kind}`;
  }
  return undefined;
}

export function clearStoryRoutes(map) {
  if (!map) return;
  if (map.getLayer?.(STORY_ROUTE_LAYER)) map.removeLayer(STORY_ROUTE_LAYER);
  if (map.getSource?.(STORY_OVERLAY_SOURCE)) map.removeSource(STORY_OVERLAY_SOURCE);
}

/** 添加故事路线（最上层）。无路线要素时不添加。 */
export function applyStoryRoutes(map, routes) {
  if (!map) return false;
  clearStoryRoutes(map);
  if (!routes || routes.features.length === 0) return false;
  map.addSource(STORY_OVERLAY_SOURCE, { type: "geojson", data: routes });
  map.addLayer({
    id: STORY_ROUTE_LAYER,
    type: "line",
    source: STORY_OVERLAY_SOURCE,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["coalesce", ["get", "color"], "#8B5A2B"],
      "line-width": 2.5,
      "line-opacity": 0.85,
      "line-dasharray": [2, 2],
    },
  });
  return true;
}

/** 故事路线保持在最上层（政权 / 走廊重建之后调用）。 */
export function keepStoryRoutesOnTop(map) {
  if (map?.getLayer?.(STORY_ROUTE_LAYER) && map.moveLayer) map.moveLayer(STORY_ROUTE_LAYER);
}

export function clearStoryHandDrawn(map) {
  if (!map) return;
  if (map.getLayer?.(STORY_HISTORICAL_LAYER)) map.removeLayer(STORY_HISTORICAL_LAYER);
  if (map.getSource?.(STORY_HISTORICAL_SOURCE)) map.removeSource(STORY_HISTORICAL_SOURCE);
}

/** 既有手绘回退政权层（与 history-map-stage 同款淡色浮层），插在走廊之下。 */
export function applyStoryHandDrawn(map, geojson) {
  if (!map) return false;
  clearStoryHandDrawn(map);
  if (!geojson || !Array.isArray(geojson.features)) return false;
  map.addSource(STORY_HISTORICAL_SOURCE, { type: "geojson", data: geojson });
  map.addLayer(
    {
      id: STORY_HISTORICAL_LAYER,
      type: "fill",
      source: STORY_HISTORICAL_SOURCE,
      paint: { "fill-color": ["get", "color"], "fill-opacity": 0.3 },
    },
    corridorBeforeId(map),
  );
  return true;
}

/** 故事地点标记 DOM（textContent，无 innerHTML 注入）。 */
export function createStoryMarkerNode(place, yearLabel) {
  const wrapper = document.createElement("div");
  wrapper.className = `map-marker map-marker--${place.kind}`;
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
  strong.textContent = place.label;
  const em = document.createElement("em");
  em.textContent = place.approximate ? `${place.subtitle}（位置近似）` : place.subtitle;
  label.append(strong, em);
  if (yearLabel) {
    const small = document.createElement("small");
    small.textContent = yearLabel;
    label.append(small);
  }
  wrapper.append(anchor, label);
  return wrapper;
}
