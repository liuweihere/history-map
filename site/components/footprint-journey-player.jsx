"use client";

import React, { useEffect } from "react";

import {
  honestPoetAge,
  honestPoemYearLabel,
  honestPoemPlaceLabel,
  lookupPoem,
} from "../lib/poem-format.js";

/**
 * 地图右上角极简「舆图行旅播放器」胶囊（2026-12-14 Variant C 定稿；ADR 0021）。
 *
 * 播放状态、中断、末站停播与重播均由舞台会话统一管理；
 * 本组件只负责按 `player.playing` 挂载定时器并派发动作。
 */
export function FootprintJourneyPlayer({ player, actions = {}, intervalMs = 2600 }) {
  const playing = Boolean(player?.playing && player?.canPlay);
  const tickAutoPlay = actions?.tickAutoPlay;

  useEffect(() => {
    if (!playing || typeof tickAutoPlay !== "function") return undefined;
    const timer = setInterval(() => tickAutoPlay(), intervalMs);
    return () => clearInterval(timer);
  }, [playing, tickAutoPlay, intervalMs]);

  if (!player) return null;

  const {
    person,
    poemsById,
    activeStop,
    totalStops,
    progressPct,
    canPlay,
    canPrev,
    canNext,
    drawerOpen,
  } = player;

  const stopPoem = activeStop.kind === "poem" ? lookupPoem(poemsById, activeStop.poem_id) : null;
  const ageLabel = honestPoetAge(person.lifespan, activeStop.year, activeStop.year_certainty);

  return (
    <div
      className={`footprint-player${drawerOpen ? " is-drawer-open" : ""}`}
      role="region"
      aria-label="舆图行旅播放器"
    >
      {canPlay ? (
        <button
          type="button"
          className={`footprint-player__play${player.playing ? " is-playing" : ""}`}
          onClick={() => actions.togglePlay?.()}
          aria-label={player.playing ? "暂停行旅漫游" : "自动播放诗人一生行迹"}
          title={player.playing ? "暂停漫游" : "随他走一生"}
        >
          <span className="footprint-player__play-icon" aria-hidden="true">
            {player.playing ? "⏸" : "▶"}
          </span>
          <span>{player.playing ? "暂停" : "漫游"}</span>
        </button>
      ) : null}

      <button
        type="button"
        className="footprint-player__step"
        disabled={!canPrev}
        onClick={() => actions.stepStop?.(-1)}
        aria-label="上一程"
        title="上一程"
      >
        ◂
      </button>

      <div className="footprint-player__center">
        <p className="footprint-player__eyebrow">
          <span>第 {activeStop.order} / {totalStops} 程</span>
          <span>·</span>
          <span>{honestPoemYearLabel(activeStop.year, activeStop.year_certainty)}</span>
          {ageLabel ? (
            <>
              <span>·</span>
              <strong>{ageLabel}</strong>
            </>
          ) : null}
        </p>
        <p className="footprint-player__main">
          <strong>{honestPoemPlaceLabel(activeStop.place?.name, activeStop.place_certainty)}</strong>
          <span className="footprint-player__sep">｜</span>
          <span className="footprint-player__work">
            {stopPoem ? `《${stopPoem.title}》` : activeStop.line}
          </span>
        </p>
      </div>

      <button
        type="button"
        className="footprint-player__step"
        disabled={!canNext}
        onClick={() => actions.stepStop?.(1)}
        aria-label="下一程"
        title="下一程"
      >
        ▸
      </button>

      <span className="footprint-player__progress" aria-hidden="true">
        <span style={{ width: `${progressPct}%` }} />
      </span>
    </div>
  );
}
