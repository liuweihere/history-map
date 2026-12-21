"use client";

import { useRef, useState } from "react";

import { ExplorationStage } from "./exploration-stage";
import { StarRaftJournal } from "./star-raft-journal";
import { selectEntryByStoryId } from "../lib/story-selection";

const EMPTY_FOOTPRINT = {
  people: [],
  poemsById: new Map(),
  peopleById: new Map(),
};

/**
 * 统一地图舞台入口（原 PLAN.md §7A；PLAN 已删，见 ADR 0012。spec 0001 §4.1 三态）。
 *
 * 舞台常驻：始终只渲染一个 ExplorationStage（内含唯一 MapLibre 实例），
 * 不再以 explore / story / footprint 互斥分支重建地图。本组件只持有显式状态
 * `{mode, storyId, personId, savedExploreState}`：
 * - 进入故事 / 足迹：保存进入前的探索现场（年份 / 相机 / 抽屉 / 标签 / 滚动 / 走廊开关）；
 *   同态内再切换（换故事 / 换人物）不覆盖已保存现场；
 * - 退出：回传 restoreRequest，由舞台在同一地图上恢复；
 * - 三态严格互斥，`savedExploreState` 只属于首次离开探索前的那一刻。
 * 只保证当前会话内恢复，不承诺刷新持久化。
 */
export function HistoryAtlasApp({
  entries,
  footprint = EMPTY_FOOTPRINT,
  searchIndex = [],
}) {
  const chronicleEntries = [...entries].sort((a, b) => a.story.timeline.year - b.story.timeline.year);
  const [stage, setStage] = useState({
    mode: "explore",
    storyId: null,
    personId: null,
    savedExploreState: null,
  });
  const [restoreRequest, setRestoreRequest] = useState(null);
  const [pendingPoem, setPendingPoem] = useState(null);
  const nonceRef = useRef(0);
  const poemNonceRef = useRef(0);

  const activeEntry =
    stage.mode === "story" ? selectEntryByStoryId(chronicleEntries, stage.storyId) : null;
  const activePerson =
    stage.mode === "footprint" ? footprint.peopleById?.get(stage.personId) ?? null : null;

  const enterStory = (storyId, exploreSnapshot) => {
    if (typeof storyId !== "string" || !storyId) return;
    setStage((prev) => ({
      mode: "story",
      storyId,
      personId: null,
      // 同态内切换：保留首次进入前的探索现场（故事中拖地图不污染）；
      // 从足迹态进入（页面无入口）同样保留既有现场，不覆盖。
      savedExploreState:
        prev.mode === "explore" ? exploreSnapshot ?? null : prev.savedExploreState,
    }));
  };

  const exitStory = () => {
    const saved = stage.savedExploreState;
    setStage({ mode: "explore", storyId: null, personId: null, savedExploreState: null });
    nonceRef.current += 1;
    setRestoreRequest(saved ? { state: saved, nonce: nonceRef.current } : null);
  };

  const enterFootprint = (personId, exploreSnapshot) => {
    if (typeof personId !== "string" || !personId) return;
    if (!footprint.peopleById?.has?.(personId)) return;
    setStage((prev) => ({
      mode: "footprint",
      storyId: null,
      personId,
      // 足迹态内切换人物：保留首次进入前的探索现场。
      savedExploreState:
        prev.mode === "explore" ? exploreSnapshot ?? null : prev.savedExploreState,
    }));
  };

  const exitFootprint = () => {
    const saved = stage.savedExploreState;
    setStage({ mode: "explore", storyId: null, personId: null, savedExploreState: null });
    nonceRef.current += 1;
    setRestoreRequest(saved ? { state: saved, nonce: nonceRef.current } : null);
  };

  // 星槎里点开一首诗：切到该诗人足迹态，并把「要打开哪首诗」交给舞台消费。
  // 星槎浮层与足迹抽屉是两块互斥界面，所以必须先切态再开诗。
  const openPoemFromJournal = ({ personId, poemId } = {}) => {
    if (!personId || !poemId) return;
    if (!footprint.peopleById?.has?.(personId)) return;
    setStage({
      mode: "footprint",
      storyId: null,
      personId,
      savedExploreState: null,
    });
    poemNonceRef.current += 1;
    setPendingPoem({ personId, poemId, nonce: poemNonceRef.current });
  };

  // 星槎的条目 = 21 条故事 + 全部诗（诗按 author_id 回到诗人足迹，ADR 0015）。
  const poemEntries = footprint.poemsById ? [...footprint.poemsById.values()] : [];
  const raftEntries = [...chronicleEntries, ...poemEntries];

  const title = activePerson
    ? `${activePerson.name} · 足迹`
    : activeEntry
      ? activeEntry.event.title
      : "时空探索 · 自由漫游";

  return (
    <main className="atlas-shell atlas-shell--explore">
      <div className="atlas-shell__grain" />
      <header className="atlas-topbar atlas-topbar--explore">
        <p className="atlas-kicker">小星星的历史漫游</p>
        <div className="atlas-topbar__title">
          <h1>{title}</h1>
        </div>
        <div className="atlas-topbar__trailing">
          <StarRaftJournal entries={raftEntries} onOpenPoem={openPoemFromJournal} />
        </div>
      </header>

      <ExplorationStage
        entries={chronicleEntries}
        activeStory={activeEntry}
        activePerson={activePerson}
        onEnterStory={enterStory}
        onExitStory={exitStory}
        onEnterFootprint={enterFootprint}
        onExitFootprint={exitFootprint}
        footprintIndex={searchIndex}
        poemsById={footprint.poemsById}
        restoreRequest={restoreRequest}
        pendingPoem={pendingPoem}
      />
    </main>
  );
}
