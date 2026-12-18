"use client";

import React, { useEffect, useRef, useState } from "react";

import { REGION_GEOJSON_PATH, regionIdForStory } from "../lib/history-regions";
import { buildBasemapAttribution } from "../lib/basemap-attribution";
import {
  clearPolityLayers,
  applyPolityToMap,
  applyCorridorsToMap,
  applyCorridorFilters,
  attachCorridorInteractions,
  scheduleOnIdle,
  CORRIDOR_KINDS,
  CORRIDOR_KIND_COLORS,
  CORRIDOR_KIND_STYLES,
} from "../lib/exploration-map-layers";
import {
  applyStoryRoutes,
  clearStoryRoutes,
  keepStoryRoutesOnTop,
  applyStoryHandDrawn,
  clearStoryHandDrawn,
  storyFocusTarget,
  createStoryMarkerNode,
} from "../lib/story-map-layers.js";
import {
  clearFootprintRoute,
  keepFootprintRouteOnTop,
  footprintPlace,
  applyActiveFootprintLeg,
  clearActiveFootprintLeg,
  groupFootprintStopsByCity,
  createFootprintCityMarkerNode,
} from "../lib/footprint-layers.js";
import { playFootprintRoute, prefersReducedMotion, stopRevealDelays } from "../lib/footprint-anim.js";

// ── 现成矢量底图（与 history-map-stage 一致：CartoDB Positron）─────────
const BASEMAP_STYLE_URL =
  "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";
const FALLBACK_BASEMAP_STYLE = {
  version: 8,
  sources: {},
  layers: [
    { id: "parchment-base", type: "background", paint: { "background-color": "#EFE9DC" } },
  ],
};

async function loadBasemapStyle() {
  try {
    const response = await fetch(BASEMAP_STYLE_URL);
    if (!response.ok) throw new Error(`basemap style HTTP ${response.status}`);
    const style = await response.json();
    return { style, online: true };
  } catch (error) {
    console.warn("[exploration-map] basemap unavailable, fallback:", error);
    return { style: FALLBACK_BASEMAP_STYLE, online: false };
  }
}

function readCamera(map) {
  const center = map.getCenter();
  return {
    center: [center.lng, center.lat],
    zoom: map.getZoom(),
    bearing: typeof map.getBearing === "function" ? map.getBearing() : 0,
    pitch: typeof map.getPitch === "function" ? map.getPitch() : 0,
  };
}

function createPolityLabelNode(props) {
  const isNeighbor = props?.role === "neighbor";
  const wrapper = document.createElement("div");
  wrapper.className = isNeighbor ? "polity-label polity-label--neighbor" : "polity-label";
  const name = document.createElement("span");
  name.className = isNeighbor ? "polity-label__neighbor-name" : "polity-label__name";
  name.textContent = props.title ?? "";
  wrapper.append(name);
  return wrapper;
}

/**
 * 探索状态地图舞台。
 *
 * 图层顺序（§2/§4 护栏，明确图层顺序而非依赖异步完成顺序）：
 *   CartoDB 底图 → 8 大区水彩（探索时淡化，不堆色块）
 *   → 政权快照填色（淡化，display_color 优先回退 tint/安全色）
 *   → 走廊路线（上层）→ 政权锚点标签。
 * 水系未导入（由底图自动提供）；提示「示意／近似」「现代底图参考」。
 *
 * @param {object} snapshot  当前 phase 政权快照 FeatureCollection（已加载）
 * @param {string|null} phaseKey  显式阶段身份（dynasty.key+snapshot+from+to），
 *   用于幂等重建判定（不用字节长度推断）；跨 phase 变化即重建。
 * @param {object|null} corridors  corridors.geojson（常驻）
 * @param {number} selectedYear  当前所选年份（用于走廊过滤）
 * @param {object|null} initialCamera  恢复的视角 {center:[lng,lat], zoom}
 * @param {function|null} onCameraChange  视角变化上报（往返恢复用）
 * @param {string[]|null} enabledKinds  开启的走廊分组（P4 分组开关；
 *   null/undefined = 全开，与旧版行为一致）
 * @param {function|null} onLayersChange  (enabledKinds:string[]) => void
 *   分组开关变化上报（父级可持久化供往返恢复）
 * @param {object|null} apiRef  §7A：命令式相机 API（getCamera / restoreCamera /
 *   focusPlaces），写入 apiRef.current；仅在用户显式操作或退出故事时调用。
 * @param {object|null} storyRoutes  当前故事已有路线 FeatureCollection（无故事 = null）
 * @param {array|null} storyPlaces  当前故事可信地点（trustedStoryPlaces）
 * @param {object|null} storyHandDrawn  审定参考不可用时的既有手绘回退 GeoJSON
 * @param {string|null} storyYearLabel  地点标记上的故事年份标签
 * @param {object|null} highlightStory  故事态：仅以 feature-state 高亮所在大区，不移动相机
 * @param {object|null} footprintRoute  足迹态路线 FeatureCollection（无足迹 = null）
 * @param {array|null} footprintStops  足迹态站点（含 place 坐标）；无效坐标不画点
 * @param {number|null} footprintActiveOrder  当前选中站 order（标记加 is-selected）
 * @param {function|null} onSelectFootprintStop  (stop) => void  点地图标记选站
 */
export function ExplorationMapStage({
  snapshot, phaseKey, corridors, selectedYear, initialCamera, onCameraChange, enabledKinds, onLayersChange,
  apiRef, storyRoutes = null, storyPlaces = null, storyHandDrawn = null, storyYearLabel = null,
  highlightStory = null,
  footprintRoute = null, footprintStops = null, footprintActiveOrder = null,
  footprintActiveLeg = null,
  onSelectFootprintStop = null,
  onMapReady = null,
}) {
  const mapNodeRef = useRef(null);
  const mapRef = useRef(null);
  const maplibreglRef = useRef(null); // init 中保存模块，供 effect createMarker 使用
  const polityLabelsRef = useRef([]);
  // P4 走廊点击/悬停接线句柄（attach 一次；year/kind 变化只 close，不重 attach）
  const interactionsRef = useRef(null);
  // mapReady：map "load" 后置 true，纳入 snapshot/corridors effect deps，
  // 解决 map 异步 init 与 snapshot fetch 竞态——map ready 后重触 effect 应用待挂快照。
  const [mapReady, setMapReady] = useState(false);
  const regionsDataRef = useRef(null);
  const [regionsReady, setRegionsReady] = useState(false);
  const [basemapOnline, setBasemapOnline] = useState(null);
  const [error, setError] = useState(null);
  const cameraCbRef = useRef(onCameraChange);
  cameraCbRef.current = onCameraChange;

  // ── P4 走廊分组开关 ──────────────────────────────────────────────
  // 受控（enabledKinds prop 优先）+ 非受控（内部 state 兜底）双模式：
  // 父级未传 enabledKinds 时由内部 state 管理，行为与旧版（全开）一致。
  const [internalKinds, setInternalKinds] = useState(null);
  const isControlled = Array.isArray(enabledKinds);
  const effectiveKinds = isControlled ? enabledKinds : internalKinds;
  const layersCbRef = useRef(onLayersChange);
  layersCbRef.current = onLayersChange;

  // 图层面板收纳（2026-11-18 UX 重设计，参照 jiangshan-map layers-popover）：
  // 常驻仅一个小「图层」按钮，点开弹出 chip 面板；点外部/ESC 收起。
  const [layersOpen, setLayersOpen] = useState(false);
  const layersBtnRef = useRef(null);
  const layersPanelRef = useRef(null);
  useEffect(() => {
    if (!layersOpen) return undefined;
    const onDocDown = (e) => {
      if (layersPanelRef.current?.contains(e.target)) return;
      if (layersBtnRef.current?.contains(e.target)) return; // 按钮自身由 onClick 切换
      setLayersOpen(false);
    };
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      // 先关闭本面板并阻止冒泡：否则舞台级 Esc 会顺带把足迹态退掉。
      e.stopPropagation();
      setLayersOpen(false);
    };
    document.addEventListener("pointerdown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [layersOpen]);

  const toggleKind = (kind) => {
    const current = effectiveKinds ?? CORRIDOR_KINDS;
    const next = current.includes(kind)
      ? current.filter((k) => k !== kind)
      : [...current, kind];
    // 保持固定顺序（与 CORRIDOR_KINDS 一致），避免开关次序影响表达稳定性
    const ordered = CORRIDOR_KINDS.filter((k) => next.includes(k));
    if (!isControlled) setInternalKinds(ordered);
    layersCbRef.current?.(ordered);
  };

  // ── 初始化底图 + 大区（常驻，淡化）──────────────────────────────
  useEffect(() => {
    let cancelled = false;

    async function init() {
      if (!mapNodeRef.current || mapRef.current) return;
      const maplibregl = (await import("maplibre-gl")).default;
      if (cancelled) return;
      maplibreglRef.current = maplibregl;

      const { style: basemapStyle, online: online } = await loadBasemapStyle();
      if (cancelled) return;
      mapNodeRef.current.classList.toggle("map--basemap-off", !online);
      setBasemapOnline(online);

      const map = new maplibregl.Map({
        container: mapNodeRef.current,
        style: basemapStyle,
        localIdeographFontFamily:
          "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif",
        center: initialCamera?.center ?? [108.5, 35.5],
        zoom: initialCamera?.zoom ?? 3.4,
        bearing: initialCamera?.bearing ?? 0,
        pitch: initialCamera?.pitch ?? 0,
        minZoom: 2.8,
        maxZoom: 7.2,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
      mapRef.current = map;

      // 视角变化上报（往返恢复：进入故事前捕获，返回时恢复）
      const reportCamera = () => {
        if (!mapRef.current) return;
        cameraCbRef.current?.(readCamera(mapRef.current));
      };
      map.on("moveend", reportCamera);
      map.on("zoomend", reportCamera);

      map.on("style.load", () => {
        if (map.getLayer("water")) map.setPaintProperty("water", "fill-color", "#A2C9E6");
        if (map.getLayer("water_shadow")) map.setPaintProperty("water_shadow", "fill-color", "#B4D2E9");
        if (map.getLayer("background")) map.setPaintProperty("background", "background-color", "#F6F3EB");
        if (map.getLayer("waterway")) map.setPaintProperty("waterway", "line-color", "#77A3C7");
        for (const layer of map.getStyle().layers) {
          if (layer.type !== "symbol") continue;
          if (!layer.layout?.["text-field"]) continue;
          map.setLayoutProperty(layer.id, "text-field", [
            "coalesce",
            ["get", "name:zh"],
            ["get", "name:zh-Hans"],
            ["get", "name:latin"],
            ["get", "name"],
          ]);
        }
      });

      map.on("load", () => {
        if (cancelled) return;
        // 8 大区水彩底座（探索时淡化：0.45 → 0.22，不堆色块）
        fetch(REGION_GEOJSON_PATH)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
          .then((regions) => {
            if (cancelled || !mapRef.current || !regions) return;
            map.addSource("history-regions", { type: "geojson", data: regions });
            // 明确图层顺序：大区始终在政权 / 走廊 / 故事层之下（不依赖异步完成顺序）
            const regionsBefore = ["polity-fill", "story-historical-fill", "corridor-line-wall", "story-route-line"]
              .find((id) => map.getLayer(id));
            map.addLayer({
              id: "regions-fill",
              type: "fill",
              source: "history-regions",
              paint: {
                "fill-color": ["get", "color"],
                // 故事所在大区以 feature-state 高亮（不移动相机）
                "fill-opacity": ["case", ["boolean", ["feature-state", "highlight"], false], 0.45, 0.22],
              },
            }, regionsBefore);
            regionsDataRef.current = regions;
            setRegionsReady(true);
          });
        // 标记 map ready：触发 snapshot/corridors effect 重跑，应用待挂数据
        // （解决 fetch 比 init 快、mapRef null 时 effect 早退的竞态）
        setMapReady(true);
        onMapReady?.();
      });
    }

    init().catch((e) => {
      if (cancelled) return; // 卸载后不再 setState（避免 React 19 调度器异步泄漏）
      console.error("[exploration-map] init failed", e);
      setError(String(e?.message ?? e));
    });

    return () => {
      cancelled = true;
      polityLabelsRef.current.forEach((m) => m.remove());
      polityLabelsRef.current = [];
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  // ── §7A 命令式相机 API（同一地图实例；不以 initialCamera 作运行时恢复）──
  // 打开故事不调用任何相机方法；只有退出恢复（restoreCamera）与用户点击
  // 定位按钮（focusPlaces）才移动视角。
  useEffect(() => {
    if (!apiRef) return undefined;
    apiRef.current = {
      getCamera: () => (mapRef.current ? readCamera(mapRef.current) : null),
      restoreCamera: (cam) => {
        const map = mapRef.current;
        if (!map || !cam || !Array.isArray(cam.center)) return false;
        map.jumpTo({ center: cam.center, zoom: cam.zoom, bearing: cam.bearing ?? 0, pitch: cam.pitch ?? 0 });
        return true;
      },
      focusPlaces: (places, paddingOverride = null) => {
        const map = mapRef.current;
        const target = storyFocusTarget(places);
        if (!map || !target) return false;
        if (target.type === "point") {
          map.flyTo({ center: target.center, zoom: Math.max(map.getZoom(), 5.5), duration: 900 });
        } else {
          const padding = paddingOverride ?? { top: 80, right: 80, bottom: 80, left: 80 };
          map.fitBounds(target.bounds, { padding, maxZoom: 6.2, duration: 900 });
        }
        return true;
      },
    };
    return () => { if (apiRef.current) apiRef.current = null; };
  }, [apiRef]);

  // ── §7A 故事路线（最上层）+ 可信地点标记：随故事替换，退出全部移除 ─────
  const storyMarkersRef = useRef([]);
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return undefined;
    const apply = () => {
      if (mapRef.current !== map) return;
      applyStoryRoutes(map, storyRoutes);
      const ml = maplibreglRef.current;
      const containerWidth =
        typeof map.getContainer === "function" ? map.getContainer()?.clientWidth ?? 0 : 0;
      storyMarkersRef.current = ml && Array.isArray(storyPlaces)
        ? storyPlaces.map((place) => {
            const pt =
              containerWidth >= 960 && typeof map.project === "function"
                ? map.project([place.lng, place.lat])
                : null;
            const flipLeft = Boolean(pt && containerWidth - pt.x < 680);
            const element = createStoryMarkerNode(place, storyYearLabel);
            if (flipLeft) element.classList.add("map-marker--flip");
            return new ml.Marker({
              element,
              anchor: flipLeft ? "right" : "left",
            }).setLngLat([place.lng, place.lat]).addTo(map);
          })
        : [];
    };
    const cancel = storyRoutes || storyPlaces ? scheduleOnIdle(map, apply) : () => {};
    return () => {
      cancel();
      storyMarkersRef.current.forEach((m) => m.remove());
      storyMarkersRef.current = [];
      if (mapRef.current === map) clearStoryRoutes(map);
    };
  }, [storyRoutes, storyPlaces, storyYearLabel, mapReady]);

  // ── 足迹态：路线（实/虚线，按时间线逐段生长、长完即静）+ 站点标记；退出全部移除，不留残余 ──
  const footprintMarkersRef = useRef([]);
  const revealTimersRef = useRef([]);
  const activeOrderRef = useRef(footprintActiveOrder);
  activeOrderRef.current = footprintActiveOrder;
  const selectFootprintStopRef = useRef(onSelectFootprintStop);
  selectFootprintStopRef.current = onSelectFootprintStop;
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return undefined;
    const stops = Array.isArray(footprintStops) ? footprintStops : [];
    for (const stop of stops) {
      if (!footprintPlace(stop)) {
        console.warn(
          `[footprint] 站点坐标越界或不完整，已跳过画点：order=${stop?.order ?? "?"} ` +
            `place=${stop?.place?.name ?? "?"} lng=${stop?.place?.lng} lat=${stop?.place?.lat}`,
        );
      }
    }
    const drawable = stops.filter((stop) => footprintPlace(stop));
    const CURVATURE = 0.16;
    let stopReveal = () => {};
    const apply = () => {
      if (mapRef.current !== map) return;
      const ml = maplibreglRef.current;
      const reducedMotion = prefersReducedMotion();
      const animate = !reducedMotion && Boolean(footprintRoute) && drawable.length >= 2;
      stopReveal = playFootprintRoute({
        map,
        route: footprintRoute,
        stops,
        curvature: CURVATURE,
        reducedMotion,
      });
      if (ml) {
        const cityGroups = groupFootprintStopsByCity(drawable);
        footprintMarkersRef.current = cityGroups.map((cityGroup) => {
          const element = createFootprintCityMarkerNode(
            cityGroup,
            activeOrderRef.current,
            (s) => selectFootprintStopRef.current?.(s),
          );
          if (animate) element.classList.add("is-pending");
          return new ml.Marker({ element, anchor: "left" })
            .setLngLat([cityGroup.lng, cityGroup.lat])
            .addTo(map);
        });
      } else {
        footprintMarkersRef.current = [];
      }
      if (animate && ml) {
        for (const { order, ms } of stopRevealDelays(stops, { curvature: CURVATURE })) {
          const timer = setTimeout(() => {
            for (const marker of footprintMarkersRef.current) {
              const el = marker.getElement?.();
              if (!el) continue;
              const orders = (el.dataset?.footprintOrders ?? el.dataset?.footprintOrder ?? "").split(",");
              if (orders.includes(String(order))) {
                el.classList.remove("is-pending");
              }
            }
          }, ms);
          revealTimersRef.current.push(timer);
        }
      }
    };
    const cancel = footprintRoute || drawable.length ? scheduleOnIdle(map, apply) : () => {};
    return () => {
      cancel();
      stopReveal();
      for (const timer of revealTimersRef.current) clearTimeout(timer);
      revealTimersRef.current = [];
      footprintMarkersRef.current.forEach((m) => m.remove());
      footprintMarkersRef.current = [];
      if (mapRef.current === map) clearFootprintRoute(map);
    };
  }, [footprintRoute, footprintStops, mapReady]);

  // 当前航段朱砂聚光层：切换选中站时高亮通往该站的一段弧线，退出自动清理
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return undefined;
    const hasLeg = Array.isArray(footprintActiveLeg?.features) && footprintActiveLeg.features.length > 0;
    if (!hasLeg) {
      clearActiveFootprintLeg(map);
      return undefined;
    }
    const cancel = scheduleOnIdle(map, () => {
      if (mapRef.current !== map) return;
      applyActiveFootprintLeg(map, footprintActiveLeg);
      keepFootprintRouteOnTop(map);
    });
    return () => {
      cancel();
      if (mapRef.current === map) clearActiveFootprintLeg(map);
    };
  }, [footprintActiveLeg, mapReady]);

  // 选中态：切换合并路牌与具体程次徽章的 class，不重建图层
  useEffect(() => {
    const hasSelection = footprintActiveOrder != null;
    const targetOrder = String(footprintActiveOrder ?? "");
    for (const marker of footprintMarkersRef.current) {
      const el = marker.getElement?.();
      if (!el) continue;
      el.dataset.activeOrder = targetOrder;
      const orders = el.dataset?.footprintOrders
        ? el.dataset.footprintOrders.split(",")
        : [String(el.dataset?.footprintOrder ?? "")];
      const selected = hasSelection && orders.includes(targetOrder);
      el.classList.toggle("is-selected", selected);
      el.classList.toggle("is-dimmed", hasSelection && !selected);
      const stepBtns = el.querySelectorAll?.(".footprint-city-marker__step");
      if (stepBtns?.length) {
        stepBtns.forEach((btn) => {
          btn.classList.toggle("is-active", hasSelection && btn.dataset?.stepOrder === targetOrder);
        });
      }
    }
  }, [footprintActiveOrder, footprintStops]);

  // 标签贴右边缘会被裁掉：按屏幕 x 翻到点的左侧。
  // MapLibre 会写 wrapper 的内联 transform，所以只能翻结构顺序（row-reverse），
  // 不去碰 transform——与选中缩放踩过同一个坑。
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || typeof map.project !== "function") return undefined;
    const flip = () => {
      const canvas = map.getCanvas?.();
      const width = canvas?.clientWidth ?? canvas?.width ?? 0;
      if (!width) return;
      for (const marker of footprintMarkersRef.current) {
        const el = marker.getElement?.();
        const lngLat = marker.getLngLat?.();
        if (!el || !lngLat) continue;
        let x = 0;
        try {
          x = map.project(lngLat).x;
        } catch {
          continue;
        }
        el.classList.toggle("is-flipped", x > width - 120);
      }
    };
    flip();
    if (typeof map.on !== "function") return undefined;
    map.on("moveend", flip);
    return () => map.off?.("moveend", flip);
  }, [footprintStops, mapReady]);

  // ── §7A 故事所在大区高亮（显式覆盖表优先，PIP 回退）；只改 feature-state ──
  useEffect(() => {
    const map = mapRef.current;
    const regions = regionsDataRef.current;
    if (!regionsReady || !map || !regions || !highlightStory) return undefined;
    const rid = regionIdForStory(regions, highlightStory);
    const feature = rid ? regions.features.find((f) => f.properties?.id === rid) : null;
    if (!feature || !Number.isInteger(feature.id)) return undefined;
    const target = { source: "history-regions", id: feature.id };
    map.setFeatureState(target, { highlight: true });
    return () => {
      if (mapRef.current === map) map.setFeatureState(target, { highlight: false });
    };
  }, [highlightStory, regionsReady]);

  // ── §7A 既有手绘回退（仅审定参考不可用时由父级传入）──────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !storyHandDrawn) return undefined;
    const cancel = scheduleOnIdle(map, () => {
      if (mapRef.current !== map) return;
      applyStoryHandDrawn(map, storyHandDrawn);
      keepStoryRoutesOnTop(map); keepFootprintRouteOnTop(map);
    });
    return () => {
      cancel();
      if (mapRef.current === map) clearStoryHandDrawn(map);
    };
  }, [storyHandDrawn, mapReady]);

  // ── 政权快照：随 snapshot / phaseKey / mapReady 更新 ───────────────
  // 竞态修复：mapReady 纳入 deps——map 异步 init 完成后重触本 effect，
  // 应用在 map 未就绪期间到达的快照（否则地图无疆域）。
  // 转场修复：snapshot=null（跨 phase 清空）时清除旧 polity 层/标签，不残留旧数据。
  // 幂等：同 phaseKey 且源已存在则跳过重建（不用字节长度推断）。
  // 图层顺序：polity insert before corridor-line（若已存在），走廊保持上层。
  const polityVersionRef = useRef(null);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return undefined;
    // snapshot=null：跨 phase 或无快照年代（< -403）清空，旧 polity 不呈现（§5 / ADR 0018）
    if (!snapshot) {
      clearPolityLayers(map, polityLabelsRef);
      polityVersionRef.current = null;
      return undefined;
    }
    const apply = () => {
      if (mapRef.current !== map) return;
      applyPolityToMap(map, snapshot, phaseKey, {
        versionRef: polityVersionRef,
        labelsRef: polityLabelsRef,
        createMarker: (props, anchor) => {
          const ml = maplibreglRef.current;
          if (!ml) return null;
          const node = createPolityLabelNode(props);
          return new ml.Marker({ element: node, anchor: "center" })
            .setLngLat(anchor)
            .addTo(map);
        },
      });
      keepStoryRoutesOnTop(map);
      keepFootprintRouteOnTop(map);
    };
    return scheduleOnIdle(map, apply);
  }, [snapshot, phaseKey, mapReady]);

  // 走廊层：corridors 常驻，按 selectedYear 过滤（from/to 两端包含；
  // 无 from/to 的走廊按上游定义「一直显示」，与 corridorActiveAt 一致）。
  // P4：叠加分组开关（enabledKinds，null=全开）；mapReady 纳入 deps 以解决竞态。
  const corridorsVersionRef = useRef(null);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !corridors) return;
    const apply = () => {
      const applied = applyCorridorsToMap(map, corridors, "corridors", {
        versionRef: corridorsVersionRef,
      });
      // 无论新建或已存在，都更新过滤（年份 + 分组联合）。
      // R2 修复（2026-11-12）：委托 applyCorridorFilters 同步过滤四类可见线层
      // corridor-line-{kind} + 四类透明命中层 corridor-hit-{kind} + 标签层 +
      // 兼容旧单层。此前只过滤 line/label 漏掉 hit 层 → 不可见线路仍可被点击
      // （幽灵命中）。hit 与 line 同表达式，确保不可见即不可点击。
      // 初始 / 重建 / 切年 / 关组均经此路径；事件监听 target 仍为 corridor-hit-{kind}。
      const m = mapRef.current;
      if (m) applyCorridorFilters(m, selectedYear, effectiveKinds);
      if (applied && m) { keepStoryRoutesOnTop(m); keepFootprintRouteOnTop(m); }
      return applied;
    };
    if (map.isStyleLoaded()) {
      apply();
    } else {
      map.once("idle", () => {
        if (mapRef.current !== map) return;
        apply();
      });
    }
  }, [corridors, selectedYear, effectiveKinds, mapReady]);

  // P4 走廊点击/悬停接线：attach 一次（仅 corridors 数据或 mapReady 变化时重建）。
  // year/kind 变化不重 attach（防注册泄漏），由下方 close-on-change 只关过时 popup。
  // 多实例/重点击防重复 popup：helper 内 close 旧再开新，仅跟踪一个 currentPopup。
  // idle 泄漏修复：scheduleOnIdle 返回 cancel，cleanup 在 idle 未发生时显式取消 once。
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !corridors) return;
    const attach = () => {
      if (mapRef.current !== map) return;
      const ml = maplibreglRef.current;
      // closeOnClick:true → 触屏点击线路外区域自动关闭（MapLibre Popup 内建）
      const createPopup = ml && ml.Popup ? () => new ml.Popup({ closeOnClick: true }) : null;
      interactionsRef.current = attachCorridorInteractions(map, {
        createPopup,
        document: typeof document !== "undefined" ? document : undefined,
      });
    };
    const cancelSchedule = scheduleOnIdle(map, attach);
    return () => {
      cancelSchedule(); // idle 未发生时取消 once(idle)，防监听泄漏
      // 卸载 / corridors 重建：注销全部监听 + 关掉残留/屏幕外 popup
      if (interactionsRef.current) {
        interactionsRef.current.detach();
        interactionsRef.current = null;
      }
    };
  }, [corridors, mapReady]);

  // P4 切年 / 关分组：关掉过时 popup（其线路可能已被过滤掉/移出屏幕），不重 attach、
  // 不影响他人过滤逻辑。
  useEffect(() => {
    interactionsRef.current?.close();
  }, [selectedYear, effectiveKinds]);

  const attributionText = buildBasemapAttribution(basemapOnline === true);

  // P4 分组标签（固定顺序；key → 展示名 + 分组色 + 线样，与 corridor-line-{kind} 一致）
  const KIND_META = {
    wall: { label: "长城", color: CORRIDOR_KIND_COLORS.wall, dash: CORRIDOR_KIND_STYLES.wall.dasharray, width: CORRIDOR_KIND_STYLES.wall.width },
    canal: { label: "运河", color: CORRIDOR_KIND_COLORS.canal, dash: CORRIDOR_KIND_STYLES.canal.dasharray, width: CORRIDOR_KIND_STYLES.canal.width },
    road: { label: "道路", color: CORRIDOR_KIND_COLORS.road, dash: CORRIDOR_KIND_STYLES.road.dasharray, width: CORRIDOR_KIND_STYLES.road.width },
    sea: { label: "海路", color: CORRIDOR_KIND_COLORS.sea, dash: CORRIDOR_KIND_STYLES.sea.dasharray, width: CORRIDOR_KIND_STYLES.sea.width },
  };

  return (
    <div className="exploration-map-canvas" ref={mapNodeRef}>
      {/* 图层面板（2026-11-18 UX 重设计）：常驻一个小「图层」按钮，弹出 chip
          面板（参照 jiangshan-map #layers-popover：小 chip + 勾选态强调，
          替代旧版 4 个 44px 按钮常驻堆叠的笨重面板） */}
      <div className="layer-panel">
        <button
          ref={layersBtnRef}
          type="button"
          className={`layer-panel__trigger${layersOpen ? " is-active" : ""}`}
          aria-expanded={layersOpen}
          aria-haspopup="dialog"
          aria-label="地图图层开关"
          title="展开或收起图层开关"
          onClick={() => setLayersOpen((v) => !v)}
        >
          {/* 三层叠线图标：地图图层语义 */}
          <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 1.8 14.2 5.2 8 8.6 1.8 5.2Z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
            <path d="m3.4 8-1.6.9 6.2 3.4 6.2-3.4-1.6-.9" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" />
            <path d="m3.4 11-1.6.9L8 15.3l6.2-3.4-1.6-.9" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
          图层
          <span className="layer-panel__caret" aria-hidden="true">▾</span>
        </button>
        {layersOpen ? (
          <div ref={layersPanelRef} className="layer-panel__pop" role="dialog" aria-label="走廊图层分组">
            <div className="layer-panel__heading">走廊路线</div>
            <div className="layer-panel__grid">
              {CORRIDOR_KINDS.map((kind) => {
                const on = (effectiveKinds ?? CORRIDOR_KINDS).includes(kind);
                return (
                  <button
                    key={kind}
                    type="button"
                    className={`layer-panel__chip${on ? " is-on" : ""}`}
                    aria-pressed={on}
                    aria-label={`${KIND_META[kind].label}图层`}
                    title={`${KIND_META[kind].label}路线开关`}
                    onClick={() => toggleKind(kind)}
                  >
                    {/* 图例线样与标签对应：SVG 线段 = 本类真实 color + dasharray + width */}
                    <svg
                      className="layer-panel__swatch"
                      width="20"
                      height="8"
                      viewBox="0 0 20 8"
                      aria-hidden="true"
                    >
                      <line
                        x1="0"
                        y1="4"
                        x2="20"
                        y2="4"
                        stroke={KIND_META[kind].color}
                        strokeWidth={Math.max(1.4, KIND_META[kind].width)}
                        strokeDasharray={KIND_META[kind].dash.join(" ")}
                        strokeLinecap="round"
                      />
                    </svg>
                    {KIND_META[kind].label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
      {basemapOnline !== null ? (
        <div className="history-map-attribution" role="contentinfo">
          {attributionText}
        </div>
      ) : null}
      {error ? (
        <div className="exploration-map-error" role="alert">
          地图加载失败：{error}
        </div>
      ) : null}
    </div>
  );
}
