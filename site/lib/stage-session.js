/**
 * 舞台会话（Stage Session）—— 地图舞台三态流转纯内存深模块（ADR 0021）。
 *
 * 零 React / DOM / MapLibre / 网络 / 定时器依赖：
 * - 统一管理探索态（explore）/ 故事态（story）/ 足迹态（footprint）严格互斥；
 * - 首次离开探索态时经 exploreReader（或显式 imperative 参数）捕获探索现场，
 *   跨故事 / 跨诗人 / 故事↔足迹切换不覆盖；退出统一恢复（含 phaseInfoOpen）；
 * - 足迹态切换诗人或星槎开诗同步派生首帧 activeStop 与锁年状态，消除 1 帧残留；
 * - 播放状态、手动中断、「其他诗」折叠态与 Esc 逐层逃逸均收敛于此；
 * - 出站命令式副作用（restoreCamera / restoreScroll / fitTrajectory）以带 id 令牌呈现，
 *   由宿主执行后调用 ackEffect(kind, id) 幂等确认。
 */

import { clampYear, formatYear } from "./jiangshan-time.js";
import { PRE_403_DYNASTIES } from "./dynasty-bands.js";
import { selectEntryByStoryId } from "./story-selection.js";
import { footprintPlace } from "./footprint-layers.js";
import { lookupPoem } from "./poem-format.js";

const DEFAULT_YEAR = 220;
const VALID_TABS = new Set(["stories", "events"]);
const VALID_EFFECT_KINDS = new Set(["restoreCamera", "restoreScroll", "fitTrajectory"]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizePeopleMap(peopleById, people) {
  if (peopleById instanceof Map) return peopleById;
  const map = new Map();
  if (isPlainObject(peopleById)) {
    for (const [id, person] of Object.entries(peopleById)) {
      if (person) map.set(id, person);
    }
    return map;
  }
  if (Array.isArray(people)) {
    for (const person of people) {
      if (person?.person_id) map.set(person.person_id, person);
    }
  }
  return map;
}

function extractPoemEntries(poemsById) {
  if (poemsById instanceof Map) return [...poemsById.values()];
  if (isPlainObject(poemsById)) return Object.values(poemsById).filter(Boolean);
  return [];
}

function sortPoemsByYear(poems) {
  return [...poems].sort((a, b) => {
    const ya = Number.isInteger(a?.writing_year) ? a.writing_year : Infinity;
    const yb = Number.isInteger(b?.writing_year) ? b.writing_year : Infinity;
    if (ya !== yb) return ya - yb;
    return String(a?.poem_id ?? "").localeCompare(String(b?.poem_id ?? ""));
  });
}

function normalizeCatalog(raw = {}) {
  const safe = isPlainObject(raw) ? raw : {};
  const entries = Array.isArray(safe.entries) ? safe.entries : [];
  const chronicleEntries = [...entries].sort(
    (a, b) => (a?.story?.timeline?.year ?? 0) - (b?.story?.timeline?.year ?? 0),
  );
  const fp = isPlainObject(safe.footprint) ? safe.footprint : null;
  const rawPeopleById = safe.peopleById ?? fp?.peopleById ?? null;
  const rawPeople = safe.people ?? fp?.people ?? null;
  const peopleById = normalizePeopleMap(rawPeopleById, rawPeople);
  const poemsById = safe.poemsById ?? fp?.poemsById ?? null;
  const poemEntries = extractPoemEntries(poemsById);
  const raftEntries = [...chronicleEntries, ...poemEntries];

  return {
    rawRefs: {
      entries: safe.entries,
      footprint: safe.footprint,
      people: safe.people,
      peopleById: safe.peopleById,
      poemsById: safe.poemsById,
    },
    chronicleEntries,
    peopleById,
    poemsById,
    raftEntries,
  };
}

function catalogRefsEqual(prevRefs, nextRaw) {
  const safe = isPlainObject(nextRaw) ? nextRaw : {};
  return (
    prevRefs.entries === safe.entries &&
    prevRefs.footprint === safe.footprint &&
    prevRefs.people === safe.people &&
    prevRefs.peopleById === safe.peopleById &&
    prevRefs.poemsById === safe.poemsById
  );
}

function resolveStopPlaces(stops) {
  return stops.map((stop) => footprintPlace(stop)).filter(Boolean);
}

function computePhaseStops(index) {
  if (!index || !Array.isArray(index.dynasties)) return [];
  const allPhases = [];
  for (const d of index.dynasties) {
    for (const p of d?.phases ?? []) allPhases.push(p);
  }
  return [
    ...PRE_403_DYNASTIES.map((d) => d.from),
    ...allPhases.map((p) => p?.from),
  ]
    .filter((y, idx, arr) => Number.isInteger(y) && arr.indexOf(y) === idx)
    .sort((a, b) => a - b);
}

function findActiveStop(person, activeStopOrder) {
  const stops = Array.isArray(person?.stops) ? person.stops : [];
  if (!stops.length) return { stops, activeIdx: -1, activeStop: null };
  const idx = stops.findIndex((s) => String(s.order) === String(activeStopOrder));
  if (idx >= 0) return { stops, activeIdx: idx, activeStop: stops[idx] };
  return { stops, activeIdx: 0, activeStop: stops[0] };
}

function computeTimelineCopy(mode, displayYear, activeStop) {
  const locked = mode === "story" || (mode === "footprint" && activeStop?.connects === true);
  const lockReason = mode === "story" ? "story" : locked ? "footprint" : null;
  const lockNote =
    lockReason === "story"
      ? "故事发生的时间：阅读故事时年份已锁定，退出故事后可继续探索。"
      : lockReason === "footprint"
        ? "这一站的时间：点站点会跳到那一年，退出足迹后可继续探索。"
        : null;
  const lockAriaSuffix =
    lockReason === "story"
      ? "故事发生的时间，已锁定"
      : lockReason === "footprint"
        ? "这一站的时间，已锁定"
        : null;
  const formattedYear = formatYear(displayYear);
  const ariaValueText = lockAriaSuffix
    ? `${formattedYear}（${lockAriaSuffix}）`
    : formattedYear;

  return Object.freeze({
    mode,
    displayYear,
    locked,
    lockReason,
    lockNote,
    lockAriaSuffix,
    ariaValueText,
  });
}

/**
 * 创建舞台会话实例。
 *
 * @param {object} [rawCatalog]  { entries, footprint, people, peopleById, poemsById }
 * @param {object} [options]     { initial?: { selectedYear, drawerOpen, drawerTab, enabledKinds, phaseInfoOpen } }
 */
export function createStageSession(rawCatalog = {}, options = {}) {
  let catalog = normalizeCatalog(rawCatalog);
  const initial = isPlainObject(options?.initial) ? options.initial : {};
  const initialYear = clampYear(initial.selectedYear ?? DEFAULT_YEAR) ?? DEFAULT_YEAR;

  let state = {
    mode: "explore",
    selectedYear: initialYear,
    drawerOpen: Boolean(initial.drawerOpen ?? false),
    drawerTab: VALID_TABS.has(initial.drawerTab) ? initial.drawerTab : "stories",
    enabledKinds: initial.enabledKinds ?? null,
    phaseInfoOpen: Boolean(initial.phaseInfoOpen ?? false),
    storyId: null,
    personId: null,
    activeStopOrder: null,
    footprintPoemId: null,
    otherPoemsOpen: false,
    playerPlaying: false,
    savedExploreState: null,
    effects: {
      restoreCamera: null,
      restoreScroll: null,
      fitTrajectory: null,
    },
  };

  let effectSeq = 0;
  let exploreReader = null;
  const listeners = new Set();

  function activeStoryEntry() {
    if (state.mode !== "story") return null;
    return selectEntryByStoryId(catalog.chronicleEntries, state.storyId);
  }

  function activePersonEntry() {
    if (state.mode !== "footprint") return null;
    return catalog.peopleById.get(state.personId) ?? null;
  }

  function isTimelineLocked() {
    if (state.mode === "story") return true;
    if (state.mode === "footprint") {
      const person = activePersonEntry();
      const { activeStop } = findActiveStop(person, state.activeStopOrder);
      return activeStop?.connects === true;
    }
    return false;
  }

  function buildSnapshot() {
    const activeStory = activeStoryEntry();
    const activePerson = activePersonEntry();
    const { stops, activeIdx, activeStop } = findActiveStop(activePerson, state.activeStopOrder);
    const hasRoute = Boolean(activePerson && activePerson.has_footprint !== false && stops.length > 0);
    const storyYear = activeStory?.story?.timeline?.year;
    const displayYear =
      state.mode === "story" && Number.isInteger(storyYear) ? storyYear : state.selectedYear;

    const title = activePerson
      ? `${activePerson.name} · 足迹`
      : activeStory
        ? activeStory.event.title
        : "时空探索 · 自由漫游";

    const app = Object.freeze({
      mode: state.mode,
      title,
      chronicleEntries: catalog.chronicleEntries,
      activeStory,
      activePerson,
      raftEntries: catalog.raftEntries,
    });

    const timeline = computeTimelineCopy(state.mode, displayYear, activeStop);

    let footprintSlice = null;
    if (state.mode === "footprint" && activePerson) {
      const allPoems = sortPoemsByYear(
        (Array.isArray(activePerson.poem_ids) ? activePerson.poem_ids : [])
          .map((id) => lookupPoem(catalog.poemsById, id))
          .filter(Boolean),
      );
      const explicitPoem = lookupPoem(catalog.poemsById, state.footprintPoemId);
      const stopPoem =
        activeStop?.kind === "poem" ? lookupPoem(catalog.poemsById, activeStop.poem_id) : null;
      const displayPoem = explicitPoem ?? stopPoem ?? (!hasRoute ? allPoems[0] ?? null : null);
      const isOtherPoemOpen = Boolean(
        explicitPoem && (!activeStop || activeStop.poem_id !== explicitPoem.poem_id),
      );

      footprintSlice = Object.freeze({
        person: activePerson,
        poemsById: catalog.poemsById,
        stops,
        hasRoute,
        activeStop,
        activeOrder: activeStop?.order ?? null,
        activeIdx,
        poemId: state.footprintPoemId,
        displayPoem,
        isOtherPoemOpen,
        otherPoemsOpen: state.otherPoemsOpen,
      });
    }

    const drawer = Object.freeze({
      mode: state.mode,
      open: state.drawerOpen,
      tab: state.drawerTab,
      selectedYear: state.selectedYear,
      activeStory,
      footprint: footprintSlice,
    });

    const player =
      state.mode === "footprint" && hasRoute && activeStop
        ? Object.freeze({
            person: activePerson,
            poemsById: catalog.poemsById,
            stops,
            activeStop,
            activeOrder: activeStop.order,
            activeIdx,
            totalStops: stops.length,
            progressPct: Math.round(((activeIdx + 1) / stops.length) * 100),
            playing: state.playerPlaying,
            canPlay: stops.length >= 2,
            canPrev: activeIdx > 0,
            canNext: activeIdx < stops.length - 1,
            drawerOpen: state.drawerOpen,
          })
        : null;

    const effects = Object.freeze({
      restoreCamera: state.effects.restoreCamera
        ? Object.freeze({ ...state.effects.restoreCamera })
        : null,
      restoreScroll: state.effects.restoreScroll
        ? Object.freeze({ ...state.effects.restoreScroll })
        : null,
      fitTrajectory: state.effects.fitTrajectory
        ? Object.freeze({ ...state.effects.fitTrajectory })
        : null,
    });

    return Object.freeze({
      mode: state.mode,
      selectedYear: state.selectedYear,
      drawerOpen: state.drawerOpen,
      drawerTab: state.drawerTab,
      enabledKinds: state.enabledKinds,
      phaseInfoOpen: state.phaseInfoOpen,
      app,
      timeline,
      drawer,
      player,
      effects,
    });
  }

  let snapshot = buildSnapshot();

  function commit() {
    snapshot = buildSnapshot();
    for (const listener of listeners) {
      listener();
    }
    return true;
  }

  function captureExploreIfLeaving(imperative) {
    if (state.mode !== "explore") return state.savedExploreState;
    const io = isPlainObject(imperative) ? imperative : exploreReader?.() ?? null;
    return {
      selectedYear: state.selectedYear,
      drawerOpen: state.drawerOpen,
      drawerTab: state.drawerTab,
      enabledKinds: state.enabledKinds,
      phaseInfoOpen: state.phaseInfoOpen,
      camera: io?.camera ?? null,
      listScrollTop: Number.isFinite(io?.listScrollTop) ? io.listScrollTop : null,
    };
  }

  function nextFitEffect(personId, stops) {
    const places = resolveStopPlaces(stops);
    return places.length > 0 ? { id: ++effectSeq, personId, places } : null;
  }

  // ── Store 协议 ──────────────────────────────────────────────────

  function subscribe(listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function getSnapshot() {
    return snapshot;
  }

  function syncCatalog(nextCatalog = {}) {
    if (catalogRefsEqual(catalog.rawRefs, nextCatalog)) return false;
    catalog = normalizeCatalog(nextCatalog);
    return commit();
  }

  function registerExploreReader(fn) {
    exploreReader = typeof fn === "function" ? fn : null;
    return () => {
      if (exploreReader === fn) exploreReader = null;
    };
  }

  // ── 三态切换与统一退出 ───────────────────────────────────────────

  function enterStory(storyId, imperative) {
    if (typeof storyId !== "string" || !storyId) return false;
    if (catalog.chronicleEntries.length === 0) return false;
    const savedExploreState = captureExploreIfLeaving(imperative);
    state = {
      ...state,
      mode: "story",
      storyId,
      personId: null,
      drawerOpen: true,
      phaseInfoOpen: false,
      activeStopOrder: null,
      footprintPoemId: null,
      otherPoemsOpen: false,
      playerPlaying: false,
      savedExploreState,
      effects: { restoreCamera: null, restoreScroll: null, fitTrajectory: null },
    };
    return commit();
  }

  function enterFootprint(personId, imperative) {
    if (typeof personId !== "string" || !personId) return false;
    if (!catalog.peopleById.has(personId)) return false;
    if (state.mode === "footprint" && state.personId === personId) return false;

    const savedExploreState = captureExploreIfLeaving(imperative);
    const person = catalog.peopleById.get(personId);
    const stops = Array.isArray(person.stops) ? person.stops : [];
    const first = stops[0] ?? null;
    const nextYear =
      first && first.connects === true && Number.isInteger(first.year)
        ? clampYear(first.year)
        : state.selectedYear;

    state = {
      ...state,
      mode: "footprint",
      storyId: null,
      personId,
      selectedYear: nextYear ?? state.selectedYear,
      drawerOpen: true,
      phaseInfoOpen: false,
      activeStopOrder: first ? first.order : null,
      footprintPoemId: null,
      otherPoemsOpen: false,
      playerPlaying: false,
      savedExploreState,
      effects: {
        restoreCamera: null,
        restoreScroll: null,
        fitTrajectory: nextFitEffect(personId, stops),
      },
    };
    return commit();
  }

  function openPoemFromJournal({ personId, poemId } = {}, imperative) {
    if (typeof personId !== "string" || !personId) return false;
    if (typeof poemId !== "string" || !poemId) return false;
    if (!catalog.peopleById.has(personId)) return false;

    const savedExploreState = captureExploreIfLeaving(imperative);
    const samePerson = state.mode === "footprint" && state.personId === personId;
    const person = catalog.peopleById.get(personId);
    const stops = Array.isArray(person.stops) ? person.stops : [];
    const matchedStop = stops.find((item) => item.poem_id === poemId) ?? null;

    let nextStopOrder = state.activeStopOrder;
    let nextYear = state.selectedYear;
    let nextPoemId = null;

    if (matchedStop) {
      nextStopOrder = matchedStop.order;
      nextPoemId = null;
      if (matchedStop.connects === true && Number.isInteger(matchedStop.year)) {
        nextYear = clampYear(matchedStop.year) ?? nextYear;
      }
    } else {
      if (!samePerson) {
        const first = stops[0] ?? null;
        nextStopOrder = first ? first.order : null;
        if (first && first.connects === true && Number.isInteger(first.year)) {
          nextYear = clampYear(first.year) ?? nextYear;
        }
      }
      nextPoemId = poemId;
    }

    state = {
      ...state,
      mode: "footprint",
      storyId: null,
      personId,
      selectedYear: nextYear,
      drawerOpen: true,
      phaseInfoOpen: false,
      activeStopOrder: nextStopOrder,
      footprintPoemId: nextPoemId,
      otherPoemsOpen: samePerson ? state.otherPoemsOpen : false,
      playerPlaying: false,
      savedExploreState,
      effects: {
        restoreCamera: null,
        restoreScroll: null,
        fitTrajectory: samePerson ? state.effects.fitTrajectory : nextFitEffect(personId, stops),
      },
    };
    return commit();
  }

  function exitToExplore() {
    if (state.mode === "explore") return false;
    const saved = state.savedExploreState;
    const restoredYear =
      saved && Number.isInteger(saved.selectedYear)
        ? clampYear(saved.selectedYear) ?? state.selectedYear
        : state.selectedYear;
    const restoredDrawerOpen = saved ? Boolean(saved.drawerOpen) : state.drawerOpen;
    const restoredDrawerTab =
      saved && VALID_TABS.has(saved.drawerTab) ? saved.drawerTab : state.drawerTab;
    const restoredEnabledKinds = saved ? saved.enabledKinds ?? null : state.enabledKinds;
    const restoredPhaseInfoOpen = saved ? Boolean(saved.phaseInfoOpen) : state.phaseInfoOpen;

    const restoreCamera = saved?.camera
      ? { id: ++effectSeq, camera: saved.camera }
      : null;
    const restoreScroll =
      restoredDrawerOpen && Number.isFinite(saved?.listScrollTop)
        ? { id: ++effectSeq, scrollTop: saved.listScrollTop }
        : null;

    state = {
      ...state,
      mode: "explore",
      selectedYear: restoredYear,
      drawerOpen: restoredDrawerOpen,
      drawerTab: restoredDrawerTab,
      enabledKinds: restoredEnabledKinds,
      phaseInfoOpen: restoredPhaseInfoOpen,
      storyId: null,
      personId: null,
      activeStopOrder: null,
      footprintPoemId: null,
      otherPoemsOpen: false,
      playerPlaying: false,
      savedExploreState: null,
      effects: {
        restoreCamera,
        restoreScroll,
        fitTrajectory: null,
      },
    };
    return commit();
  }

  // ── 探索态与公共控制 ────────────────────────────────────────────

  function setYear(year) {
    if (isTimelineLocked()) return false;
    const clamped = clampYear(year);
    if (clamped === null || clamped === state.selectedYear) return false;
    state = { ...state, selectedYear: clamped };
    return commit();
  }

  function stepPhase(direction, index) {
    if (isTimelineLocked() || !index || (direction !== -1 && direction !== 1)) return false;
    const stops = computePhaseStops(index);
    if (!stops.length) return false;
    let curIdx = 0;
    for (let i = 0; i < stops.length; i++) {
      if (stops[i] <= state.selectedYear) curIdx = i;
    }
    const targetYear = stops[curIdx + direction];
    if (targetYear === undefined) return false;
    return setYear(targetYear);
  }

  function toggleDrawer() {
    state = { ...state, drawerOpen: !state.drawerOpen };
    return commit();
  }

  function setDrawerOpen(open) {
    const next = Boolean(open);
    if (state.drawerOpen === next) return false;
    state = { ...state, drawerOpen: next };
    return commit();
  }

  function setDrawerTab(tab) {
    if (!VALID_TABS.has(tab) || state.drawerTab === tab) return false;
    state = { ...state, drawerTab: tab };
    return commit();
  }

  function setEnabledKinds(kinds) {
    const next = kinds ?? null;
    if (state.enabledKinds === next) return false;
    state = { ...state, enabledKinds: next };
    return commit();
  }

  function setPhaseInfoOpen(open) {
    const next = Boolean(open);
    if (state.phaseInfoOpen === next) return false;
    state = { ...state, phaseInfoOpen: next };
    return commit();
  }

  // ── 足迹态选站、诗页、播放机与 Esc ───────────────────────────────

  function selectStop(stopOrOrder, { fromAutoPlay = false } = {}) {
    if (state.mode !== "footprint") return false;
    const person = activePersonEntry();
    const stops = Array.isArray(person?.stops) ? person.stops : [];
    const rawOrder =
      isPlainObject(stopOrOrder) ? stopOrOrder.order : stopOrOrder;
    const stop = stops.find((s) => String(s.order) === String(rawOrder));
    if (!stop) return false;

    const nextYear =
      stop.connects === true && Number.isInteger(stop.year)
        ? clampYear(stop.year) ?? state.selectedYear
        : state.selectedYear;
    const nextPlaying = fromAutoPlay ? state.playerPlaying : false;

    if (
      state.activeStopOrder === stop.order &&
      state.footprintPoemId === null &&
      state.selectedYear === nextYear &&
      state.playerPlaying === nextPlaying
    ) {
      return false;
    }

    state = {
      ...state,
      activeStopOrder: stop.order,
      footprintPoemId: null,
      selectedYear: nextYear,
      playerPlaying: nextPlaying,
    };
    return commit();
  }

  function openPoem(poemId) {
    if (state.mode !== "footprint") return false;
    const nextPoemId = poemId ?? null;
    if (
      state.footprintPoemId === nextPoemId &&
      state.drawerOpen === true &&
      state.playerPlaying === false
    ) {
      return false;
    }
    state = {
      ...state,
      playerPlaying: false,
      drawerOpen: true,
      footprintPoemId: nextPoemId,
    };
    return commit();
  }

  function closePoem() {
    if (state.mode !== "footprint" || state.footprintPoemId === null) return false;
    state = { ...state, footprintPoemId: null };
    return commit();
  }

  function toggleOtherPoems() {
    if (state.mode !== "footprint") return false;
    state = { ...state, otherPoemsOpen: !state.otherPoemsOpen };
    return commit();
  }

  function togglePlay() {
    if (state.mode !== "footprint") return false;
    const person = activePersonEntry();
    const { stops, activeIdx } = findActiveStop(person, state.activeStopOrder);
    const hasRoute = Boolean(person && person.has_footprint !== false && stops.length > 0);
    if (!hasRoute || stops.length < 2) return false;

    if (!state.playerPlaying && activeIdx >= stops.length - 1) {
      const first = stops[0];
      const nextYear =
        first.connects === true && Number.isInteger(first.year)
          ? clampYear(first.year) ?? state.selectedYear
          : state.selectedYear;
      state = {
        ...state,
        activeStopOrder: first.order,
        footprintPoemId: null,
        selectedYear: nextYear,
        playerPlaying: true,
      };
      return commit();
    }

    state = { ...state, playerPlaying: !state.playerPlaying };
    return commit();
  }

  function stepStop(delta) {
    if (state.mode !== "footprint" || !Number.isInteger(delta)) return false;
    const person = activePersonEntry();
    const { stops, activeIdx } = findActiveStop(person, state.activeStopOrder);
    const hasRoute = Boolean(person && person.has_footprint !== false && stops.length > 0);
    if (!hasRoute || !stops.length) return false;

    const nextIdx = Math.max(0, Math.min(stops.length - 1, activeIdx + delta));
    const target = stops[nextIdx];
    const nextYear =
      target.connects === true && Number.isInteger(target.year)
        ? clampYear(target.year) ?? state.selectedYear
        : state.selectedYear;

    if (
      state.activeStopOrder === target.order &&
      state.footprintPoemId === null &&
      state.selectedYear === nextYear &&
      state.playerPlaying === false
    ) {
      return false;
    }

    state = {
      ...state,
      playerPlaying: false,
      activeStopOrder: target.order,
      footprintPoemId: null,
      selectedYear: nextYear,
    };
    return commit();
  }

  function tickAutoPlay() {
    if (state.mode !== "footprint" || !state.playerPlaying) return false;
    const person = activePersonEntry();
    const { stops, activeIdx } = findActiveStop(person, state.activeStopOrder);
    const hasRoute = Boolean(person && person.has_footprint !== false && stops.length > 0);
    if (!hasRoute || stops.length < 2) {
      state = { ...state, playerPlaying: false };
      return commit();
    }
    const nextIdx = activeIdx + 1;
    if (nextIdx >= stops.length) {
      state = { ...state, playerPlaying: false };
      return commit();
    }
    return selectStop(stops[nextIdx], { fromAutoPlay: true });
  }

  function handleEscape() {
    if (state.mode !== "footprint") return false;
    if (state.footprintPoemId !== null && state.drawerOpen) {
      state = { ...state, footprintPoemId: null };
      return commit();
    }
    return exitToExplore();
  }

  // ── 副作用令牌确认 ──────────────────────────────────────────────

  function ackEffect(kind, id) {
    if (!VALID_EFFECT_KINDS.has(kind)) return false;
    if (state.effects[kind]?.id !== id) return false;
    state = {
      ...state,
      effects: { ...state.effects, [kind]: null },
    };
    return commit();
  }

  // 引用稳定的窄动作袋
  const drawerActions = Object.freeze({
    toggle: toggleDrawer,
    setTab: setDrawerTab,
    selectStory: enterStory,
    selectYear: setYear,
    exitToExplore,
    selectStop,
    openPoem,
    closePoem,
    toggleOtherPoems,
  });

  const playerActions = Object.freeze({
    togglePlay,
    stepStop,
    tickAutoPlay,
  });

  const timelineActions = Object.freeze({
    setYear,
    stepPhase,
  });

  return {
    subscribe,
    getSnapshot,
    syncCatalog,
    registerExploreReader,
    enterStory,
    enterFootprint,
    openPoemFromJournal,
    exitToExplore,
    setYear,
    stepPhase,
    toggleDrawer,
    setDrawerOpen,
    setDrawerTab,
    setEnabledKinds,
    setPhaseInfoOpen,
    selectStop,
    openPoem,
    closePoem,
    toggleOtherPoems,
    togglePlay,
    stepStop,
    tickAutoPlay,
    handleEscape,
    ackEffect,
    drawerActions,
    playerActions,
    timelineActions,
  };
}
