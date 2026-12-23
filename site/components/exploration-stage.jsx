"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { ExplorationMapStage } from "./exploration-map-stage";
import { DynastyTimeline } from "./dynasty-timeline";
import { ExplorationDrawer } from "./exploration-drawer";
import { PersonSearch } from "./person-search";
import { FootprintJourneyPlayer } from "./footprint-journey-player";
import {
  JIANGSHAN_MIN_YEAR,
  formatYear,
} from "../lib/jiangshan-time";
import { resolveTimelineDynasty } from "../lib/dynasty-bands";
import {
  fetchJiangshanIndex,
  fetchCorridors,
  fetchMilestones,
  fetchBridge,
  resolveDynasty,
  resolvePhase,
  phaseCacheKey,
  neighborPhases,
  snapshotUrlForPhase,
  milestonesForDynasty,
  createSnapshotCache,
} from "../lib/jiangshan-data.js";
import { loadStoryMapReference, storyMapStatusText } from "../lib/story-map-reference.js";
import { trustedStoryPlaces, storyRouteCollection } from "../lib/story-map-layers.js";
import { buildActiveFootprintLeg } from "../lib/footprint-layers.js";
import { createStageSession } from "../lib/stage-session";
import { OldMapsTimeline } from "./oldmaps-timeline";

/** 「公元220年」/「公元前202年」：阶段信息一行用语。 */
function formatYearCN(year) {
  if (!Number.isInteger(year)) return "";
  return year < 0 ? `公元前${-year}年` : `公元${year}年`;
}

const PHASE_SOURCE_NOTE = "来源：江山时序（jiangshan-map）/ historical-basemaps 社区导出；示意复原，未经法律与发布合规审核。";
const PHASE_APPROX_NOTE = "示意 · 近似：地图按参考阶段概略复原，阶段内并非每日相同。";
const FOOTPRINT_FIT_PADDING = { top: 76, right: 528, bottom: 68, left: 64 };

/**
 * 统一地图舞台编排（ADR 0021 舞台会话）。
 *
 * - 唯一常驻 ExplorationMapStage：探索态 / 故事态 / 足迹态共用同一地图实例，
 *   切换时只替换图层与数据，不卸载地图。
 * - 三态流转、探索现场保存恢复、足迹首帧派生、自动漫游与时间轴锁语均托管于
 *   `createStageSession`；本组件只承担异步舆图数据加载与命令式 MapLibre / DOM 桥接。
 * - 未传入外置 `session` 时（如独立 UI 单测），内部自持同一舞台会话模块，零兼容壳。
 */
export function ExplorationStage({
  session: externalSession = null,
  entries = [],
  footprintIndex = [],
  poemsById = null,
  timelineLeading = null,
  onGoToStories,
  onCameraChange,
  restoredState = null,
  onStateChange = null,
}) {
  const [ownedSession] = useState(() =>
    externalSession
      ? null
      : createStageSession({ entries, poemsById }, { initial: restoredState }),
  );
  const session = externalSession ?? ownedSession;

  useEffect(() => {
    if (!externalSession && ownedSession) {
      ownedSession.syncCatalog({ entries, poemsById });
    }
  }, [externalSession, ownedSession, entries, poemsById]);

  const snap = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot,
  );

  const [index, setIndex] = useState(null);
  const [indexError, setIndexError] = useState(null);
  const [corridors, setCorridors] = useState(null);
  // R2 修复（2026-11-12）：走廊获取失败须向用户显示明确降级提示，不再静默 null。
  const [corridorsError, setCorridorsError] = useState(null);
  const [milestones, setMilestones] = useState(null);
  const [bridge, setBridge] = useState({ entries: [] });

  // 快照与其 phase key 成对保存（stale 修复：key 不匹配不呈现）
  const [snapState, setSnapState] = useState({ key: null, data: null });
  const [snapshotError, setSnapshotError] = useState(null);
  const [stageMapReady, setStageMapReady] = useState(false);

  const cacheRef = useRef(null);
  if (!cacheRef.current) cacheRef.current = createSnapshotCache(5);
  const cameraRef = useRef(restoredState?.camera ?? null);
  const mapApiRef = useRef(null);
  const drawerBodyRef = useRef(null);
  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;
  const lastEmittedRef = useRef(null);

  const selectedYear = snap.selectedYear;
  const activeStory = snap.app.activeStory;
  const activePerson = snap.app.activePerson;
  const storyId = activeStory?.story?.story_id ?? null;
  const inStory = snap.mode === "story" && Boolean(storyId);
  const inFootprint = snap.mode === "footprint" && Boolean(activePerson);
  const footprintStop = snap.drawer.footprint?.activeStop ?? null;
  const [timelineStyle, setTimelineStyle] = useState("bands");
  const isRulerTimeline = timelineStyle === "ruler";

  // 注册实时探索现场读取器：顶栏星槎或舞台内部离开探索态时统一采集相机与滚动位置
  useEffect(() => session.registerExploreReader(() => ({
    camera: mapApiRef.current?.getCamera() ?? cameraRef.current,
    listScrollTop: drawerBodyRef.current?.scrollTop ?? 0,
  })), [session]);

  useEffect(() => {
    if (!onStateChangeRef.current) return;
    const next = {
      selectedYear: snap.selectedYear,
      drawerOpen: snap.drawerOpen,
      drawerTab: snap.drawerTab,
      enabledKinds: snap.enabledKinds,
      camera: cameraRef.current,
    };
    const prev = lastEmittedRef.current;
    if (
      prev &&
      prev.selectedYear === next.selectedYear &&
      prev.drawerOpen === next.drawerOpen &&
      prev.drawerTab === next.drawerTab &&
      prev.enabledKinds === next.enabledKinds
    ) {
      return; // 实际值未变，不上报（避免无限循环）
    }
    lastEmittedRef.current = next;
    onStateChangeRef.current(next);
  }, [snap.selectedYear, snap.drawerOpen, snap.drawerTab, snap.enabledKinds]);

  // ── 消费舞台会话的命令式副作用令牌 ───────────────────────────────
  useEffect(() => {
    const req = snap.effects.restoreCamera;
    if (!req) return;
    cameraRef.current = req.camera;
    mapApiRef.current?.restoreCamera(req.camera);
    session.ackEffect("restoreCamera", req.id);
  }, [snap.effects.restoreCamera, session]);

  useLayoutEffect(() => {
    const req = snap.effects.restoreScroll;
    if (!req || snap.mode !== "explore") return;
    const el = drawerBodyRef.current;
    if (!el) return;
    el.scrollTop = req.scrollTop;
    session.ackEffect("restoreScroll", req.id);
  }, [snap.effects.restoreScroll, snap.mode, snap.drawerOpen, session]);

  useEffect(() => {
    const fit = snap.effects.fitTrajectory;
    if (!fit || !stageMapReady || !mapApiRef.current) return;
    if (mapApiRef.current.focusPlaces(fit.places, FOOTPRINT_FIT_PADDING)) {
      session.ackEffect("fitTrajectory", fit.id);
    }
  }, [snap.effects.fitTrajectory, stageMapReady, session]);

  // 舞台级 Esc：焦点不在搜索框 / 图层 popover 时也逐层退出足迹态
  useEffect(() => {
    if (!inFootprint) return undefined;
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      if (event.defaultPrevented) return; // 已被 popover / 阶段说明卡消费
      if (event.target?.closest?.(".person-search")) return; // 搜索框自己处理
      event.preventDefault();
      session.handleEscape();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inFootprint, session]);

  // ── 加载 index / corridors / milestones / bridge（常驻）────────────
  useEffect(() => {
    const controller = new AbortController();
    let done = false;
    (async () => {
      try {
        const [idx, corr, ms, br] = await Promise.all([
          fetchJiangshanIndex(controller.signal),
          fetchCorridors(controller.signal).catch((err) => {
            if (done || err?.name === "AbortError") return null;
            setCorridorsError(String(err?.message ?? err));
            return null;
          }),
          fetchMilestones(controller.signal).catch(() => null),
          fetchBridge(controller.signal),
        ]);
        if (done) return;
        setIndex(idx);
        setCorridors(corr);
        setMilestones(ms);
        setBridge(br);
      } catch (err) {
        if (done) return;
        setIndexError(String(err?.message ?? err));
      }
    })();
    return () => { done = true; controller.abort(); };
  }, []);

  // 探索：当前快照朝代 / 阶段（早于 -403 返回 null）；时间轴导航朝代（含前403五条无快照朝代）
  const snapshotDynasty = useMemo(() => resolveDynasty(index, selectedYear), [index, selectedYear]);
  const phase = useMemo(() => resolvePhase(snapshotDynasty, selectedYear), [snapshotDynasty, selectedYear]);
  const timelineDynasty = useMemo(() => resolveTimelineDynasty(index, selectedYear), [index, selectedYear]);
  const cacheKey = phaseCacheKey(snapshotDynasty, phase);

  // ── 探索快照：仅 cacheKey 变化时请求（同 phase 换年不重取）─────────
  useEffect(() => {
    setSnapshotError(null);
    if (!cacheKey || !phase) {
      setSnapState({ key: null, data: null });
      return undefined;
    }
    let cancelled = false;
    const cache = cacheRef.current;
    cache.cancelOthers(cacheKey);
    const url = snapshotUrlForPhase(phase);
    if (!url) {
      setSnapshotError("该阶段缺少快照文件路径");
      return undefined;
    }
    const key = cacheKey;
    cache
      .load(key, async (signal) => {
        const res = await fetch(url, { signal });
        if (!res.ok) throw new Error(`snapshot HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return; // 已被更新请求取代，不覆盖
        setSnapState({ key, data });
      })
      .catch((err) => {
        if (cancelled || err?.name === "AbortError") return;
        setSnapshotError(String(err?.message ?? err));
      });
    return () => { cancelled = true; };
  }, [cacheKey, phase]);

  // ── 相邻阶段预取（时间轴拖拽连续性）───────────────────────────────
  useEffect(() => {
    if (!index || !snapshotDynasty || !phase || !cacheKey) return;
    const cache = cacheRef.current;
    for (const nb of neighborPhases(index, snapshotDynasty, phase)) {
      const key = phaseCacheKey(nb.dynasty, nb.phase);
      const url = snapshotUrlForPhase(nb.phase);
      if (!key || !url) continue;
      cache
        .load(key, async (signal) => {
          const res = await fetch(url, { signal });
          if (!res.ok) throw new Error(`snapshot HTTP ${res.status}`);
          return res.json();
        })
        .catch(() => { /* 预取失败不提示，正式切换时由主 effect 处理 */ });
    }
  }, [index, cacheKey, snapshotDynasty, phase]);

  // stale-while-revalidate（拖拽连续性）：跨 phase 在途时保留上一帧疆域，
  // 无目标阶段（例如 < -403 先秦时期）立即返回 null，清空政权叠加退回大区底衬。
  const exploreSnap = (() => {
    if (!cacheKey || !phase) return { data: null, key: null };
    if (snapState.key === cacheKey) return { data: snapState.data, key: cacheKey };
    const prefetched = cacheRef.current?.peek?.(cacheKey);
    if (prefetched) return { data: prefetched, key: cacheKey };
    return { data: snapState.data, key: snapState.key }; // 上帧兜底
  })();
  const exploreSnapshot = exploreSnap.data;
  const exploreSnapshotKey = exploreSnap.key;

  // ── 故事地图参考（§7A 契约 8）：随故事替换；旧请求 Abort + 身份守卫 ───
  const [storyRef, setStoryRef] = useState(null);
  const storyIdentityRef = useRef(null);
  useEffect(() => {
    storyIdentityRef.current = storyId;
    if (!storyId) return undefined;
    if (!index) {
      if (indexError) setStoryRef({ storyId, kind: "year_failed", snapshot: null, handDrawn: null });
      return undefined;
    }
    const controller = new AbortController();
    const story = activeStory.story;
    loadStoryMapReference(story, {
      index,
      signal: controller.signal,
      isCurrent: () => storyIdentityRef.current === storyId,
    })
      .then((res) => {
        if (controller.signal.aborted || storyIdentityRef.current !== storyId) return;
        setStoryRef({ storyId, ...res });
      })
      .catch((err) => {
        if (err?.name === "AbortError" || storyIdentityRef.current !== storyId) return;
        setStoryRef({ storyId, kind: "year_failed", snapshot: null, handDrawn: null });
      });
    return () => {
      controller.abort();
      if (storyIdentityRef.current === storyId) storyIdentityRef.current = null;
    };
  }, [storyId, index, indexError]); // eslint-disable-line react-hooks/exhaustive-deps
  const currentStoryRef = storyRef && storyRef.storyId === storyId ? storyRef : null;

  // 故事图层（路线 / 可信地点）按故事身份记忆，切故事整体替换
  const storyRoutes = useMemo(() => (inStory ? storyRouteCollection(activeStory.story) : null), [storyId]); // eslint-disable-line react-hooks/exhaustive-deps
  const storyPlaces = useMemo(() => (inStory ? trustedStoryPlaces(activeStory.story) : null), [storyId]); // eslint-disable-line react-hooks/exhaustive-deps
  const storyYear = inStory ? activeStory.story.timeline?.year : null;

  const dynastyStories = useMemo(() => {
    if (!timelineDynasty || !entries) return [];
    return entries.filter((e) => {
      const y = e.story.timeline.year;
      return y >= timelineDynasty.from && y <= timelineDynasty.to;
    });
  }, [timelineDynasty, entries]);

  const dynastyMilestones = useMemo(
    () => milestonesForDynasty(milestones, timelineDynasty?.key),
    [milestones, timelineDynasty],
  );

  const footprintActiveLeg = useMemo(
    () =>
      inFootprint
        ? buildActiveFootprintLeg(activePerson?.stops ?? [], footprintStop?.order ?? null, 0.16)
        : null,
    [inFootprint, activePerson, footprintStop?.order],
  );

  const storyStatus = inStory
    ? storyMapStatusText(currentStoryRef?.kind === "loading" ? null : currentStoryRef, storyYear)
    : null;

  const drawer = (
    <ExplorationDrawer
      drawer={snap.drawer}
      actions={session.drawerActions}
      context={{
        dynasty: timelineDynasty,
        dynastyStories,
        allStories: entries,
        dynastyMilestones,
        bridge,
        storyMapStatus: storyStatus,
      }}
      mapActions={{
        onFocusSite: (coord) => mapApiRef.current?.focusPlaces([{ lng: coord[0], lat: coord[1] }]),
        onLocateStory:
          inStory && storyPlaces && storyPlaces.length > 0
            ? () => mapApiRef.current?.focusPlaces(storyPlaces, FOOTPRINT_FIT_PADDING)
            : null,
      }}
      bodyRef={drawerBodyRef}
    />
  );

  const storyTimelineDynasty = useMemo(
    () => (inStory ? resolveTimelineDynasty(index, storyYear) : null),
    [inStory, index, storyYear],
  );

  // 数据缺失友好提示（地图不可用，但故事目录与正文仍可读）
  if (indexError && !index) {
    return (
      <div className="exploration-stage">
        <div className="exploration-empty-stage">
          <div className="exploration-empty-stage__card">
            <p className="atlas-panel-kicker">时空探索 / Time Travel</p>
            <h2>历史地图数据还在准备中</h2>
            <p>
              社区适配器尚未交付江山时序数据包，自由时空漫游暂时不可用。
              你可以先在右侧「故事与事件」阅读已录入的故事。
            </p>
            <p className="exploration-empty-stage__err" role="note">
              数据接口：{indexError}
            </p>
            <button
              type="button"
              className="exploration-empty-stage__cta"
              onClick={() => {
                session.setDrawerOpen(true);
                session.setDrawerTab("stories");
                onGoToStories?.();
              }}
            >
              进入故事目录 ▸
            </button>
          </div>
        </div>
        {drawer}
      </div>
    );
  }

  const mapSnapshot = inStory ? (currentStoryRef?.snapshot ?? null) : exploreSnapshot;
  const mapPhaseKey = inStory
    ? (currentStoryRef?.snapshotKey ?? null)
    : (exploreSnapshot ? exploreSnapshotKey : null);
  const displayYear = snap.timeline.displayYear;
  const showPre403Notice =
    !inFootprint &&
    Boolean(index) &&
    Number.isInteger(displayYear) &&
    displayYear < JIANGSHAN_MIN_YEAR &&
    !mapSnapshot;

  return (
    <div
      className={`exploration-stage exploration-stage--search${
        isRulerTimeline ? " exploration-stage--ruler" : ""
      }`}
    >
      <div className="exploration-stage__map">
        {index ? (
          <ExplorationMapStage
            snapshot={mapSnapshot}
            phaseKey={mapPhaseKey}
            corridors={corridors}
            selectedYear={Number.isInteger(displayYear) ? displayYear : selectedYear}
            enabledKinds={snap.enabledKinds}
            onLayersChange={session.setEnabledKinds}
            initialCamera={cameraRef.current}
            apiRef={mapApiRef}
            storyRoutes={storyRoutes}
            storyPlaces={storyPlaces}
            storyHandDrawn={inStory ? (currentStoryRef?.handDrawn ?? null) : null}
            storyYearLabel={inStory ? formatYear(storyYear) : null}
            highlightStory={inStory ? activeStory.story : null}
            footprintRoute={inFootprint ? activePerson?.route ?? null : null}
            footprintStops={inFootprint ? activePerson?.stops ?? null : null}
            footprintActiveOrder={inFootprint ? footprintStop?.order ?? null : null}
            footprintActiveLeg={footprintActiveLeg}
            onSelectFootprintStop={inFootprint ? session.selectStop : null}
            onMapReady={() => setStageMapReady(true)}
            onCameraChange={(cam) => {
              // 故事态 / 足迹态拖动不写入探索现场（退出时用进入前保存的快照恢复）
              if (!inStory && !inFootprint) cameraRef.current = cam;
              onCameraChange?.(cam);
            }}
          />
        ) : (
          <div className="exploration-loading">正在加载历史地图数据…</div>
        )}

        <div className="person-search-host">
          <PersonSearch
            index={footprintIndex}
            activePerson={activePerson}
            disabled={inStory}
            disabledHint="阅读故事时不可切换人物"
            onSelect={session.enterFootprint}
            onClear={inFootprint ? session.exitToExplore : undefined}
            onEscapeEmpty={inFootprint ? session.handleEscape : undefined}
          />
        </div>

        <FootprintJourneyPlayer
          player={snap.player}
          actions={session.playerActions}
        />

        {corridorsError ? (
          <div className="exploration-corridor-error" data-corridor-error role="note">
            走廊路线加载失败：{corridorsError}（地图与朝代仍可用，走廊路线暂不可见）
          </div>
        ) : null}

        {showPre403Notice ? (
          <div className="exploration-pre403-notice" role="status" data-pre403-fallback>
            此时期暂无朝代疆域快照，以大区底衬示意
          </div>
        ) : null}

        {/* 阶段信息一行 + ⓘ（§7A 契约 2）：不显示内部 key，不常驻长括号说明 */}
        <PhaseCard
          inStory={inStory}
          snapshotDynasty={snapshotDynasty}
          timelineDynasty={inStory ? storyTimelineDynasty : timelineDynasty}
          phase={phase}
          selectedYear={selectedYear}
          storyYear={storyYear}
          storyRef={currentStoryRef}
          storyStatus={storyStatus}
          snapshotError={inStory ? null : snapshotError}
          indexLoaded={Boolean(index)}
          open={snap.phaseInfoOpen}
          onOpenChange={session.setPhaseInfoOpen}
        />

        {isRulerTimeline ? (
          <OldMapsTimeline
            index={index}
            milestones={milestones}
            selectedYear={displayYear}
            locked={snap.timeline.locked}
            lockNote={snap.timeline.lockNote}
            ariaValueText={snap.timeline.ariaValueText}
            onYearChange={session.setYear}
            onPhaseStep={(direction) => session.stepPhase(direction, index)}
            onSwitchMode={() => setTimelineStyle("bands")}
          />
        ) : null}
      </div>

      {drawer}

      {!isRulerTimeline ? (
        <DynastyTimeline
          index={index}
          milestones={milestones}
          selectedYear={displayYear}
          locked={snap.timeline.locked}
          leadingSlot={timelineLeading}
          lockNote={snap.timeline.lockNote}
          ariaValueText={snap.timeline.ariaValueText}
          onYearChange={session.setYear}
          onPhaseStep={(direction) => session.stepPhase(direction, index)}
          onSwitchMode={() => setTimelineStyle("ruler")}
        />
      ) : null}
    </div>
  );
}

function PhaseCard({
  inStory, snapshotDynasty, timelineDynasty, phase, selectedYear, storyYear, storyRef, storyStatus, snapshotError,
  indexLoaded, open, onOpenChange,
}) {
  const detailsRef = useRef(null);
  useEffect(() => {
    if (open) detailsRef.current?.focus?.();
  }, [open]);

  let line;
  if (inStory) {
    line = `故事 · ${formatYearCN(storyYear)}`;
  } else if (snapshotDynasty && phase) {
    line = `${snapshotDynasty.title} · ${formatYearCN(selectedYear)}`;
  } else if (timelineDynasty) {
    line = `${timelineDynasty.title} · ${formatYearCN(selectedYear)} · 此时期暂无朝代疆域快照，以大区底衬示意`;
  } else {
    line = indexLoaded ? `${formatYearCN(selectedYear)} · 这个年代暂无参考地图` : "正在加载朝代索引…";
  }

  const refPhase = inStory ? storyRef?.phase ?? null : phase;
  const refDynasty = inStory ? storyRef?.dynasty ?? null : snapshotDynasty;
  const displayDynasty = refDynasty ?? timelineDynasty ?? null;
  const rationale = inStory && storyRef?.kind === "approved" ? storyRef.status?.rationale : null;

  return (
    <div className="exploration-phase-card">
      <p className="exploration-phase-line">
        <span className="sr-only">{line}</span>
        <button
          type="button"
          className="exploration-phase-info-btn"
          aria-label="阶段说明"
          aria-expanded={open}
          aria-controls="exploration-phase-details"
          onClick={() => onOpenChange(!open)}
        >
          ⓘ 示意舆图
        </button>
      </p>
      {storyStatus ? (
        <p className={`sr-only story-map-ref-status story-map-ref-status--${storyStatus.tone}`} role="status">
          {storyStatus.text}
        </p>
      ) : null}
      {snapshotError ? (
        <p className="exploration-phase-card__warn" role="note">
          该阶段地图加载失败（可尝试相邻年份）
        </p>
      ) : null}
      {open ? (
        <div
          id="exploration-phase-details"
          className="exploration-phase-details"
          role="dialog"
          aria-label="地图参考阶段说明"
          tabIndex={-1}
          ref={detailsRef}
          onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onOpenChange(false); } }}
        >
          {refPhase ? (
            <p>
              参考阶段：{refDynasty?.title ?? ""}（{formatYear(refPhase.from)} — {formatYear(refPhase.to)}）
              {refPhase.overview ? <span className="exploration-phase-details__overview">{refPhase.overview}</span> : null}
            </p>
          ) : displayDynasty ? (
            <p>
              时代概览：{displayDynasty.title}（{formatYear(displayDynasty.from)} — {formatYear(displayDynasty.to)}）
              {displayDynasty.overview ? (
                <span className="exploration-phase-details__overview">{displayDynasty.overview}</span>
              ) : null}
            </p>
          ) : (
            <p>这个年代暂无参考地图。</p>
          )}
          {inStory ? <p>故事年份：{formatYearCN(storyYear)}（故事发生的时间，与参考阶段分开显示）</p> : null}
          {rationale ? <p>给家长 · 审定理由：{rationale}</p> : null}
          <p>{PHASE_APPROX_NOTE}</p>
          <p>{PHASE_SOURCE_NOTE}</p>
          <p>底图为现代地理参考，河道等可能与古代不同。</p>
          <button type="button" className="exploration-phase-details__close" onClick={() => onOpenChange(false)}>
            关闭说明
          </button>
        </div>
      ) : null}
    </div>
  );
}
