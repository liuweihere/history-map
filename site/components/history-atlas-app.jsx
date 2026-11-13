"use client";

import { useRef, useState } from "react";

import { ExplorationStage } from "./exploration-stage";
import { selectEntryByStoryId } from "../lib/story-selection";

/**
 * 统一地图舞台入口（PLAN.md §7A）。
 *
 * 舞台常驻：始终只渲染一个 ExplorationStage（内含唯一 MapLibre 实例），
 * 不再以 explore / story 互斥分支重建两套地图。本组件只持有显式状态
 * `{mode, storyId, savedExploreState}`：
 * - 进入故事：保存进入前的探索现场（年份 / 相机 / 抽屉 / 标签 / 滚动 / 走廊开关）；
 *   故事态内再切换故事不覆盖已保存现场；
 * - 退出故事：回传 restoreRequest，由舞台在同一地图上恢复。
 * 只保证当前会话内恢复，不承诺刷新持久化。
 */
export function HistoryAtlasApp({ entries }) {
  const chronicleEntries = [...entries].sort((a, b) => a.story.timeline.year - b.story.timeline.year);
  const [stage, setStage] = useState({ mode: "explore", storyId: null, savedExploreState: null });
  const [restoreRequest, setRestoreRequest] = useState(null);
  const nonceRef = useRef(0);

  const activeEntry = stage.mode === "story" ? selectEntryByStoryId(chronicleEntries, stage.storyId) : null;

  const enterStory = (storyId, exploreSnapshot) => {
    if (typeof storyId !== "string" || !storyId) return;
    setStage((prev) => ({
      mode: "story",
      storyId,
      // 故事态内切换：保留首次进入前的探索现场（故事中拖地图不污染）
      savedExploreState: prev.mode === "story" ? prev.savedExploreState : exploreSnapshot ?? null,
    }));
  };

  const exitStory = () => {
    const saved = stage.savedExploreState;
    setStage({ mode: "explore", storyId: null, savedExploreState: null });
    nonceRef.current += 1;
    setRestoreRequest(saved ? { state: saved, nonce: nonceRef.current } : null);
  };

  return (
    <main className="atlas-shell atlas-shell--explore">
      <div className="atlas-shell__grain" />
      <header className="atlas-topbar atlas-topbar--explore">
        <p className="atlas-kicker">小星星的历史漫游</p>
        <div className="atlas-topbar__title">
          <h1>{activeEntry ? activeEntry.event.title : "时空探索 · 自由漫游"}</h1>
        </div>
      </header>

      <ExplorationStage
        entries={chronicleEntries}
        activeStory={activeEntry}
        onEnterStory={enterStory}
        onExitStory={exitStory}
        restoreRequest={restoreRequest}
      />
    </main>
  );
}
