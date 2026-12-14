"use client";

import React, { useEffect, useState } from "react";

/**
 * 诚实年龄计算（ADR 0002）：
 * 仅当生年确凿（无「约」字）且站点年份非 low 时换算年龄，绝不把代表年包装为确凿岁数。
 */
export function honestPoetAge(lifespan, year, certainty) {
  if (!Number.isInteger(year) || certainty === "low") return null;
  if (typeof lifespan !== "string") return null;
  const m = lifespan.trim().match(/^(\d{3,4})\s*[-—–]/);
  if (!m) return null;
  const birth = Number(m[1]);
  const age = year - birth;
  if (age < 0 || age > 95) return null;
  if (age === 0) return "出生";
  return `${certainty === "medium" ? "约 " : ""}${age} 岁`;
}

/**
 * 诚实系年口径（SPEC 0005 / T19.7）：
 * high「公元 727 年」/ medium「约 727 年」/ low「约 727 年（据作者活动期推定）」。
 */
export function honestPoemYearLabel(year, certainty) {
  if (!Number.isInteger(year)) return "年份待考";
  if (certainty === "low") return `约 ${year} 年（据作者活动期推定）`;
  if (certainty === "medium") return `约 ${year} 年`;
  return `公元 ${year} 年`;
}

/** 地点可信度 low 时写作地须标「大致」（ADR 0002 / GLOSSARY）。 */
export function honestPoemPlaceLabel(placeName, certainty) {
  if (!placeName) return "地点待考";
  return certainty === "low" ? `大致${placeName}` : placeName;
}

function lookupPoem(poemsById, id) {
  if (!id) return null;
  if (poemsById instanceof Map) return poemsById.get(id) ?? null;
  return poemsById?.[id] ?? null;
}

/**
 * 地图右上角极简「舆图行旅播放器」胶囊（2026-12-14 Variant C 定稿）：
 * - 地图内部唯一紧凑控制点（▶ 漫游 / ⏸ 暂停 + ◂ / ▸ 前后切程 + 双行题跋 + 底沿朱砂进度细线）；
 * - 零站诗人不渲染本胶囊；
 * - 手动点击任何站点或切换诗人时自动停表让权。
 */
export function FootprintJourneyPlayer({
  person,
  poemsById,
  activeOrder,
  drawerOpen = true,
  onSelectStop,
  manualInterruptNonce = 0,
}) {
  const stops = Array.isArray(person?.stops) ? person.stops : [];
  const hasRoute = Boolean(person && person.has_footprint !== false && stops.length > 0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setPlaying(false);
  }, [person?.person_id, manualInterruptNonce]);

  const activeIdx = stops.findIndex((s) => String(s.order) === String(activeOrder));
  const currentIdx = activeIdx >= 0 ? activeIdx : 0;
  const activeStop = stops[currentIdx] ?? null;

  useEffect(() => {
    if (!playing || !hasRoute || stops.length < 2) return undefined;
    const timer = setInterval(() => {
      const nextIdx = currentIdx + 1;
      if (nextIdx >= stops.length) {
        setPlaying(false);
        return;
      }
      onSelectStop?.(stops[nextIdx], { fromAutoPlay: true });
    }, 2600);
    return () => clearInterval(timer);
  }, [playing, hasRoute, stops, currentIdx, onSelectStop]);

  if (!hasRoute || !activeStop) return null;

  const stopPoem = activeStop.kind === "poem" ? lookupPoem(poemsById, activeStop.poem_id) : null;
  const ageLabel = honestPoetAge(person.lifespan, activeStop.year, activeStop.year_certainty);
  const progressPct = Math.round(((currentIdx + 1) / stops.length) * 100);

  const togglePlay = () => {
    if (stops.length < 2) return;
    if (!playing && currentIdx >= stops.length - 1) {
      onSelectStop?.(stops[0], { fromAutoPlay: true });
    }
    setPlaying((p) => !p);
  };

  const stepBy = (delta) => {
    setPlaying(false);
    const next = Math.max(0, Math.min(stops.length - 1, currentIdx + delta));
    onSelectStop?.(stops[next], { fromAutoPlay: false });
  };

  return (
    <div
      className={`footprint-player${drawerOpen ? " is-drawer-open" : ""}`}
      role="region"
      aria-label="舆图行旅播放器"
    >
      {stops.length > 1 ? (
        <button
          type="button"
          className={`footprint-player__play${playing ? " is-playing" : ""}`}
          onClick={togglePlay}
          aria-label={playing ? "暂停行旅漫游" : "自动播放诗人一生行迹"}
          title={playing ? "暂停漫游" : "随他走一生"}
        >
          <span className="footprint-player__play-icon" aria-hidden="true">
            {playing ? "⏸" : "▶"}
          </span>
          <span>{playing ? "暂停" : "漫游"}</span>
        </button>
      ) : null}

      <button
        type="button"
        className="footprint-player__step"
        disabled={currentIdx <= 0}
        onClick={() => stepBy(-1)}
        aria-label="上一程"
        title="上一程"
      >
        ◂
      </button>

      <div className="footprint-player__center">
        <p className="footprint-player__eyebrow">
          <span>第 {activeStop.order} / {stops.length} 程</span>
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
        disabled={currentIdx >= stops.length - 1}
        onClick={() => stepBy(1)}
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
