"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { ExplorationMapStage } from "./exploration-map-stage";
import { DynastyTimeline } from "./dynasty-timeline";
import { ExplorationDrawer } from "./exploration-drawer";
import { PersonSearch } from "./person-search";
import { FootprintJourneyPlayer } from "./footprint-journey-player";
import {
  JIANGSHAN_MIN_YEAR,
  clampYear,
  formatYear,
} from "../lib/jiangshan-time";
import { PRE_403_DYNASTIES, resolveTimelineDynasty } from "../lib/dynasty-bands";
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
import { footprintPlace, buildActiveFootprintLeg } from "../lib/footprint-layers.js";

/** 「公元220年」/「公元前202年」：阶段信息一行用语。 */
function formatYearCN(year) {
  if (!Number.isInteger(year)) return "";
  return year < 0 ? `公元前${-year}年` : `公元${year}年`;
}

const PHASE_SOURCE_NOTE = "来源：江山时序（jiangshan-map）/ historical-basemaps 社区导出；示意复原，未经法律与发布合规审核。";
const PHASE_APPROX_NOTE = "示意 · 近似：地图按参考阶段概略复原，阶段内并非每日相同。";

/**
 * 统一地图舞台编排（原 PLAN.md §7A、V3 §2 探索状态 + 故事学习状态；PLAN 已删，见 ADR 0012）。
 *
 * - 唯一常驻 ExplorationMapStage：探索与故事是同一舞台的两种状态，打开 /
 *   切换 / 退出故事只替换数据与图层，不卸载地图。
 * - 探索：index / corridors / milestones / bridge 一次加载常驻；政权快照按 phase
 *   缓存，同 phase 换年不重取；快照数据与其 phase key 成对保存，key 不匹配
 *   不交给地图（防止新 key 搭配旧数据被幂等跳过而残留过期疆域）。
 * - 故事（activeStory）：时间轴锁定显示故事年份；地图参考按 §7A 契约 8 由
 *   loadStoryMapReference 解析；进入故事**不**调用任何相机方法；右侧显示正文。
 * - 退出：父级回传进入前保存的探索现场（restoreRequest），本组件恢复年份 /
 *   抽屉 / 标签 / 走廊开关 / 列表滚动，并经同一地图的 restoreCamera 恢复相机。
 *
 * @param {array} entries  本站故事条目
 * @param {object|null} activeStory  当前打开的故事条目 {event, story}；null = 非故事态
 * @param {object|null} activePerson  当前足迹人物产物；null = 非足迹态
 * @param {function} onEnterStory  (storyId, exploreSnapshot|null) => void
 *   探索态进入时附探索现场快照；故事态内切换故事时为 null（不覆盖已保存现场）
 * @param {function|null} onExitStory  () => void
 * @param {function|null} onEnterFootprint  (personId, exploreSnapshot|null) => void
 * @param {function|null} onExitFootprint  () => void
 * @param {array} footprintIndex  buildSearchIndex(people) 的输出（人物检索）
 * @param {Map|object|null} poemsById  诗产物按 id 查表（T6 抽屉诗单用，本轮透传）
 * @param {object|null} restoreRequest  {state, nonce}：退出故事/足迹后的探索现场恢复
 * @param {function|null} onGoToStories  数据缺失时的故事目录入口回调（可选）
 * @param {function|null} onCameraChange  (camera) => void
 * @param {object|null} restoredState  首次挂载的初始现场（兼容旧接口）
 * @param {function} onStateChange  (state) => void
 */
export function ExplorationStage({
  entries, activeStory = null, activePerson = null,
  onEnterStory, onExitStory, onEnterFootprint = null, onExitFootprint = null,
  footprintIndex = [], poemsById = null,
  restoreRequest = null,
  timelineLeading = null,
  pendingPoem = null,
  onGoToStories, onCameraChange, restoredState, onStateChange,
}) {
  const [index, setIndex] = useState(null);
  const [indexError, setIndexError] = useState(null);
  const [corridors, setCorridors] = useState(null);
  // R2 修复（2026-11-12）：走廊获取失败须向用户显示明确降级提示，不再静默 null。
  const [corridorsError, setCorridorsError] = useState(null);
  const [milestones, setMilestones] = useState(null);
  const [bridge, setBridge] = useState({ entries: [] });

  const [selectedYear, setSelectedYear] = useState(
    clampYear(restoredState?.selectedYear ?? 220),
  );
  const [drawerOpen, setDrawerOpen] = useState(restoredState?.drawerOpen ?? false);
  const [drawerTab, setDrawerTab] = useState(restoredState?.drawerTab ?? "stories");
  // P4 走廊分组开关：随探索现场持久化（null = 全开默认，见 exploration-map-stage）
  const [enabledKinds, setEnabledKinds] = useState(restoredState?.enabledKinds ?? null);
  const [storyPanelOpen, setStoryPanelOpen] = useState(true);
  const [phaseInfoOpen, setPhaseInfoOpen] = useState(false);

  // 快照与其 phase key 成对保存（stale 修复：key 不匹配不呈现）
  const [snapState, setSnapState] = useState({ key: null, data: null });
  const [snapshotError, setSnapshotError] = useState(null);
  const cacheRef = useRef(null);
  if (!cacheRef.current) cacheRef.current = createSnapshotCache(5);
  const cameraRef = useRef(restoredState?.camera ?? null);
  const mapApiRef = useRef(null);
  const drawerBodyRef = useRef(null);
  const pendingScrollRef = useRef(null);
  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;
  const lastEmittedRef = useRef(null);

  const storyId = activeStory?.story?.story_id ?? null;
  const inStory = Boolean(storyId);
  // 三态互斥：故事优先，其次足迹；没有 activePerson 数据时不进入足迹态。
  const inFootprint = !inStory && Boolean(activePerson);
  const activePersonId = activePerson?.person_id ?? null;
  // 当前选中站（首帧取 stops[0]，之后由播放器 / 诗卷跳站带 / 地图 marker 换站）。
  const [footprintStop, setFootprintStop] = useState(null);
  // 显式点开的集外/零站诗 id（null = 自动跟随当前选中站的诗文或纪事）。
  const [footprintPoemId, setFootprintPoemId] = useState(null);
  const [playerInterruptNonce, setPlayerInterruptNonce] = useState(0);
  const [stageMapReady, setStageMapReady] = useState(false);
  const footprintEntryRef = useRef(null);
  const pendingFootprintFitRef = useRef(false);
  // 锁年条件唯一（§4.3 / §4.6）：当前选中站 connects === true。
  const footprintLocked = inFootprint && footprintStop?.connects === true;

  const fitPoetTrajectory = (personObj) => {
    const stops = Array.isArray(personObj?.stops) ? personObj.stops : [];
    const places = stops.map((s) => footprintPlace(s)).filter(Boolean);
    if (!places.length) return false;
    if (!mapApiRef.current) return false;
    return mapApiRef.current.focusPlaces(places, {
      top: 76,
      right: 528,
      bottom: 68,
      left: 64,
    });
  };

  useEffect(() => {
    const next = { selectedYear, drawerOpen, drawerTab, enabledKinds, camera: cameraRef.current };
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
    onStateChangeRef.current?.(next);
  }, [selectedYear, drawerOpen, drawerTab, enabledKinds]);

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
  // 拖拽沿时间轴连续穿过相邻 phase。主 effect 的 cancelOthers 会 abort 在途
  // fetch，快速拖拽时快照永远到不了站（疆域冻结到 pointerup）。这里把时间轴
  // 上/下一个 phase 提前塞进缓存：拖到时 cache.load 命中缓存（不走网络、
  // 不可被 abort），一次 React 提交内 applyPolityToMap 即时上屏。
  // 仅预取、不写 snapState；失败静默（下次真正切到会重试）。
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
  // 数据与其自身 key 成对下传（地图端按 key 幂等重建），新快照到达即替换。
  // 无目标阶段（例如 < -403 先秦时期）立即返回 null，清空政权叠加退回大区底衬。
  const exploreSnap = (() => {
    if (!cacheKey || !phase) return { data: null, key: null };
    if (snapState.key === cacheKey) return { data: snapState.data, key: cacheKey };
    const prefetched = cacheRef.current?.peek?.(cacheKey);
    if (prefetched) return { data: prefetched, key: cacheKey };
    return { data: snapState.data, key: snapState.key }; // 上帧兜底
  })();
  const exploreSnapshot = exploreSnap.data;
  // mapPhaseKey 必须与 exploreSnapshot 同源：数据是哪个 key 就传哪个 key，
  // 保证 applyPolityToMap 幂等（旧 key+旧数据→跳过；新 key+新数据→重建）。
  const exploreSnapshotKey = exploreSnap.key;

  // ── 故事地图参考（§7A 契约 8）：随故事替换；旧请求 Abort + 身份守卫 ───
  const [storyRef, setStoryRef] = useState(null); // {storyId, ...loadStoryMapReference 结果}
  const storyIdentityRef = useRef(null);
  useEffect(() => {
    storyIdentityRef.current = storyId;
    if (!storyId) return undefined;
    if (!index) {
      // index 不可用：故事仍可读，参考地图明示不可用（不猜测）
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

  // ── 退出故事：恢复探索现场（同一地图实例的相机 API）────────────────
  useEffect(() => {
    if (!restoreRequest?.state) return;
    const st = restoreRequest.state;
    if (Number.isInteger(st.selectedYear)) setSelectedYear(clampYear(st.selectedYear));
    setDrawerOpen(Boolean(st.drawerOpen));
    if (st.drawerTab) setDrawerTab(st.drawerTab);
    setEnabledKinds(st.enabledKinds ?? null);
    if (st.camera) {
      cameraRef.current = st.camera;
      mapApiRef.current?.restoreCamera(st.camera);
    }
    pendingScrollRef.current = Number.isFinite(st.listScrollTop) ? st.listScrollTop : null;
  }, [restoreRequest?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // 列表滚动恢复：抽屉正文重新挂载后写回
  useLayoutEffect(() => {
    if (pendingScrollRef.current === null || inStory) return;
    const el = drawerBodyRef.current;
    if (!el) return;
    el.scrollTop = pendingScrollRef.current;
    pendingScrollRef.current = null;
  });

  // ── 足迹态 first-frame（§4.3 / §4.4 / §4.6）────────────────────────
  // 进入/切换人物时只跑一次：
  // - 锁年 + 改年：仅当首站 connects === true（§4.3 第 3 步 / §4.6 唯一判据）；
  // - 移相机：只要首站存在且坐标合法就照做（§4.3 第 5 步「第 3 步被跳过时，
  //   本步照做」——相机移动不等于锁年）；零站才不动相机（§4.4）。
  // 抽屉统一展开（诗单首屏内容由 T6 提供）。
  useEffect(() => {
    if (!inFootprint) {
      footprintEntryRef.current = null;
      setFootprintStop(null);
      setFootprintPoemId(null);
      return;
    }
    if (footprintEntryRef.current === activePersonId) return;
    footprintEntryRef.current = activePersonId;

    const stops = Array.isArray(activePerson?.stops) ? activePerson.stops : [];
    const first = stops[0] ?? null;
    setFootprintStop(first);
    setFootprintPoemId(null);

    if (first && first.connects === true && Number.isInteger(first.year)) {
      setSelectedYear(clampYear(first.year));
    }

    const didFit = fitPoetTrajectory(activePerson);
    pendingFootprintFitRef.current = !didFit && stops.some((s) => footprintPlace(s));

    setDrawerOpen(true);
  }, [activePersonId, inFootprint]); // eslint-disable-line react-hooks/exhaustive-deps

  // 若进入足迹态早于地图实例就绪，就绪后补一次全程框选
  useEffect(() => {
    if (!inFootprint || !stageMapReady || !pendingFootprintFitRef.current) return;
    if (fitPoetTrajectory(activePerson)) {
      pendingFootprintFitRef.current = false;
    }
  }, [inFootprint, stageMapReady, activePerson]);

  // 打开集外/指定诗页（不改年、不动相机，自动暂停播放器）。
  const openFootprintPoem = (poemId) => {
    setPlayerInterruptNonce((n) => n + 1);
    setDrawerOpen(true);
    setFootprintPoemId(poemId ?? null);
  };

  // 选站：播放器、诗卷跳站带与地图 marker 的唯一入口。
  // - 保持全程总览镜头稳定（不再每点一站就拉近跳动），仅由地图聚光层点亮当前航段；
  // - connects === true 时同步锁定时间轴到该站年份。
  const selectFootprintStop = (stop, { fromAutoPlay = false } = {}) => {
    if (!stop) return;
    if (!fromAutoPlay) setPlayerInterruptNonce((n) => n + 1);
    setFootprintStop(stop);
    setFootprintPoemId(null);
    if (stop.connects === true && Number.isInteger(stop.year)) {
      setSelectedYear(clampYear(stop.year));
    }
  };

  // 星槎里点开一首诗（ADR 0015）：进入该诗人足迹态后，把抽屉切到那首诗。
  // 有对应站点的诗连年份与相机一起过去；只在「其他诗」里的诗只开诗页。
  const handledPoemRequestRef = useRef(null);
  useEffect(() => {
    if (!inFootprint || !pendingPoem?.poemId) return;
    if (handledPoemRequestRef.current === pendingPoem) return;
    handledPoemRequestRef.current = pendingPoem;
    const stop = (activePerson?.stops ?? []).find(
      (item) => item.poem_id === pendingPoem.poemId,
    );
    if (stop) {
      selectFootprintStop(stop);
    } else {
      openFootprintPoem(pendingPoem.poemId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPoem, inFootprint]);

  // Esc 逃逸口（§4.5）：抽屉展开时 诗页 → 诗单 → 退出足迹。
  const handleFootprintEscape = () => {
    if (footprintPoemId && drawerOpen) {
      setFootprintPoemId(null);
      return;
    }
    onExitFootprint?.();
  };

  // 舞台级 Esc：焦点不在搜索框 / 图层 popover 时也能退。
  useEffect(() => {
    if (!inFootprint) return undefined;
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      if (event.defaultPrevented) return; // 已被 popover / 阶段说明卡消费
      if (event.target?.closest?.(".person-search")) return; // 搜索框自己处理
      event.preventDefault();
      handleFootprintEscape();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inFootprint, footprintPoemId, drawerOpen]);

  const enterStory = (sid) => {
    if (typeof sid !== "string" || !sid) return;
    setStoryPanelOpen(true);
    setPhaseInfoOpen(false);
    if (inStory) {
      onEnterStory?.(sid, null);
      return;
    }
    onEnterStory?.(sid, {
      selectedYear,
      drawerOpen,
      drawerTab,
      enabledKinds,
      camera: mapApiRef.current?.getCamera() ?? cameraRef.current,
      listScrollTop: drawerBodyRef.current?.scrollTop ?? 0,
    });
  };

  // 足迹入口（搜索框选中某人）：进入时保存探索现场；足迹态内换人不再覆盖。
  const enterFootprint = (personId) => {
    if (typeof personId !== "string" || !personId) return;
    setStoryPanelOpen(true);
    setPhaseInfoOpen(false);
    onEnterFootprint?.(personId, inFootprint ? null : {
      selectedYear,
      drawerOpen,
      drawerTab,
      enabledKinds,
      camera: mapApiRef.current?.getCamera() ?? cameraRef.current,
      listScrollTop: drawerBodyRef.current?.scrollTop ?? 0,
    });
  };

  const exitFootprint = () => {
    if (!inFootprint) return;
    onExitFootprint?.();
  };

  // 阶段切换：上一/下一阶段（含先秦五条无快照朝代起点，跨 phase 才换快照）
  const stepPhase = (direction) => {
    if (inStory || footprintLocked || !index) return;
    const allPhases = [];
    for (const d of index.dynasties) {
      for (const p of d.phases ?? []) allPhases.push({ d, p });
    }
    const stops = [
      ...PRE_403_DYNASTIES.map((d) => d.from),
      ...allPhases.map(({ p }) => p.from),
    ]
      .filter((y, idx, arr) => Number.isInteger(y) && arr.indexOf(y) === idx)
      .sort((a, b) => a - b);
    if (!stops.length) return;
    let curIdx = 0;
    for (let i = 0; i < stops.length; i++) {
      if (stops[i] <= selectedYear) curIdx = i;
    }
    const targetYear = stops[curIdx + direction];
    if (targetYear !== undefined) setSelectedYear(clampYear(targetYear));
  };
  const changeYear = (y) => { if (!inStory && !footprintLocked) setSelectedYear(clampYear(y)); };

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

  const storyStatus = inStory ? storyMapStatusText(currentStoryRef?.kind === "loading" ? null : currentStoryRef, storyYear) : null;

  const drawer = (
    <ExplorationDrawer
      open={inStory ? storyPanelOpen : drawerOpen}
      onToggle={() => (inStory ? setStoryPanelOpen((o) => !o) : setDrawerOpen((o) => !o))}
      tab={drawerTab}
      onTabChange={setDrawerTab}
      dynasty={timelineDynasty}
      dynastyStories={dynastyStories}
      allStories={entries}
      dynastyMilestones={dynastyMilestones}
      selectedYear={selectedYear}
      bridge={bridge}
      onSelectStory={enterStory}
      onSelectYear={changeYear}
      onFocusSite={(coord) => mapApiRef.current?.focusPlaces([{ lng: coord[0], lat: coord[1] }])}
      bodyRef={drawerBodyRef}
      activeStory={activeStory}
      onExitStory={onExitStory}
      storyMapStatus={storyStatus}
      onLocateStory={
        inStory && storyPlaces && storyPlaces.length > 0
          ? () =>
              mapApiRef.current?.focusPlaces(storyPlaces, {
                top: 76,
                right: 528,
                bottom: 68,
                left: 64,
              })
          : null
      }
      footprintPerson={inFootprint ? activePerson : null}
      footprintPoemsById={poemsById}
      footprintActiveOrder={footprintStop?.order ?? null}
      footprintPoemId={footprintPoemId}
      onSelectFootprintStop={selectFootprintStop}
      onOpenFootprintPoem={openFootprintPoem}
      onCloseFootprintPoem={() => setFootprintPoemId(null)}
      onExitFootprint={inFootprint ? exitFootprint : null}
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
                setDrawerOpen(true);
                setDrawerTab("stories");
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
  // 探索态 key 与数据同源（stale-while-revalidate：在途时传旧 key+旧数据，
  // 地图幂等跳过；新数据到达传新 key 触发重建）。
  const mapPhaseKey = inStory ? (currentStoryRef?.snapshotKey ?? null) : (exploreSnapshot ? exploreSnapshotKey : null);
  const displayYear = inStory ? storyYear : selectedYear;
  const showPre403Notice =
    !inFootprint &&
    Boolean(index) &&
    Number.isInteger(displayYear) &&
    displayYear < JIANGSHAN_MIN_YEAR &&
    !mapSnapshot;

  return (
    <div className="exploration-stage exploration-stage--search">
      <div className="exploration-stage__map">
        {index ? (
          <ExplorationMapStage
            snapshot={mapSnapshot}
            phaseKey={mapPhaseKey}
            corridors={corridors}
            selectedYear={Number.isInteger(displayYear) ? displayYear : selectedYear}
            enabledKinds={enabledKinds}
            onLayersChange={setEnabledKinds}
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
            onSelectFootprintStop={inFootprint ? selectFootprintStop : null}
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
            onSelect={enterFootprint}
            onClear={inFootprint ? exitFootprint : undefined}
            onEscapeEmpty={inFootprint ? handleFootprintEscape : undefined}
          />
        </div>

        {inFootprint ? (
          <FootprintJourneyPlayer
            person={activePerson}
            poemsById={poemsById}
            activeOrder={footprintStop?.order ?? null}
            drawerOpen={drawerOpen}
            onSelectStop={selectFootprintStop}
            manualInterruptNonce={playerInterruptNonce}
          />
        ) : null}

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
          open={phaseInfoOpen}
          onOpenChange={setPhaseInfoOpen}
        />
      </div>

      {drawer}

      <DynastyTimeline
        index={index}
        milestones={milestones}
        selectedYear={displayYear}
        locked={inStory || footprintLocked}
        leadingSlot={timelineLeading}
        lockNote={
          inStory
            ? "故事发生的时间：阅读故事时年份已锁定，退出故事后可继续探索。"
            : footprintLocked
              ? "这一站的时间：点站点会跳到那一年，退出足迹后可继续探索。"
              : null
        }
        onYearChange={changeYear}
        onPhaseStep={stepPhase}
      />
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
