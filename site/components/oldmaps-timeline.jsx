"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";

import {
  TIMELINE_MIN_YEAR,
  JIANGSHAN_MAX_YEAR,
  isValidYear,
  clampYear,
  formatYear,
  parseYear,
} from "../lib/jiangshan-time.js";
import { resolveTimelineDynasty } from "../lib/dynasty-bands.js";
import {
  yearToRulerProgress,
  rulerProgressToYear,
  stepRulerYear,
  buildRulerTicks,
} from "../lib/oldmaps-ruler.js";

function formatYearCN(year) {
  if (!Number.isInteger(year)) return "";
  return year < 0 ? `公元前 ${-year} 年` : `公元 ${year} 年`;
}

function formatInputHintYear(year) {
  if (!Number.isInteger(year)) return "";
  return year < 0 ? `前${-year}` : String(year);
}

/**
 * 精密年份标尺时间轴 —— 复刻 OldMapsOnline Discover History 的简洁醒目视觉与手柄拖拽语义。
 *
 * - 地图铺满到底边，时间轴浮于柔和暖纸渐隐层上（无卡片外框）；
 * - 居中朱红大年牌：点击原地切换为输入框，右侧配竖排 ▲ / ▼（±1 年微调）；
 * - 全跨度双段自适应标尺（前2070—1948，无公元 0 年），单次拖动可直达两端；
 * - 标志性红环白心圆形手柄直接沿标尺拖拽，左右紧贴 ◀ / ▶（±10 年，Shift+点击 切换阶段）。
 */
export function OldMapsTimeline({
  index,
  milestones,
  selectedYear,
  onYearChange,
  onPhaseStep,
  locked = false,
  lockNote = null,
  ariaValueText = null,
  onSwitchMode = null,
}) {
  const trackRef = useRef(null);
  const inputRef = useRef(null);
  const [editing, setEditing] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [inputError, setInputError] = useState("");

  const year =
    locked && Number.isInteger(selectedYear) && selectedYear !== 0
      ? selectedYear
      : clampYear(selectedYear) ?? 220;
  const activeDynasty = useMemo(() => resolveTimelineDynasty(index, year), [index, year]);
  const ticks = useMemo(() => buildRulerTicks(), []);
  const progress = yearToRulerProgress(year);
  const pct = `${(progress * 100).toFixed(3)}%`;

  const milestoneDots = useMemo(() => {
    const out = [];
    const seen = new Set();
    for (const f of milestones?.features ?? []) {
      const p = f?.properties ?? {};
      if (!Number.isInteger(p.year) || p.year === 0) continue;
      if (p.year < TIMELINE_MIN_YEAR || p.year > JIANGSHAN_MAX_YEAR) continue;
      const dotPct = yearToRulerProgress(p.year) * 100;
      const bucket = Math.round(dotPct * 2);
      if (seen.has(bucket)) continue;
      seen.add(bucket);
      out.push({ year: p.year, pct: dotPct, headline: p.headline ?? "" });
    }
    return out;
  }, [milestones]);

  useEffect(() => {
    if (locked && editing) {
      setEditing(false);
      setInputError("");
    }
  }, [locked, editing]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus?.();
      inputRef.current?.select?.();
    }
  }, [editing]);

  const commitYear = (ny) => {
    if (locked) return;
    const c = clampYear(ny);
    if (c === null || c === year) return;
    onYearChange?.(c);
  };

  const pickYearFromClientX = (clientX) => {
    if (locked || !trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    if (!rect.width) return;
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    commitYear(rulerProgressToYear(frac));
  };

  const openEditor = () => {
    if (locked) return;
    setInputValue(formatInputHintYear(year));
    setInputError("");
    setEditing(true);
  };

  const submitEditor = () => {
    if (locked) return;
    const parsed = parseYear(inputValue);
    if (parsed === null) {
      setInputError("无法识别年份，试试「前202」或「759」");
      return;
    }
    if (parsed === 0) {
      setInputError("没有公元 0 年（前 1 年之后是公元 1 年）");
      return;
    }
    if (!isValidYear(parsed)) {
      setInputError(
        `年份超出范围：${formatYear(TIMELINE_MIN_YEAR)} — ${formatYear(JIANGSHAN_MAX_YEAR)}`,
      );
      return;
    }
    setInputError("");
    onYearChange?.(parsed);
    setEditing(false);
  };

  const canStepPrev = !locked && year > TIMELINE_MIN_YEAR;
  const canStepNext = !locked && year < JIANGSHAN_MAX_YEAR;
  const computedAriaValueText =
    ariaValueText ??
    (locked ? `${formatYear(year)}（年份已锁定）` : formatYear(year));

  return (
    <div
      className={`oldmaps-timeline${locked ? " is-locked" : ""}`}
      role="group"
      aria-label="精密年份标尺"
      data-locked={locked ? "true" : "false"}
    >
      <div className="oldmaps-timeline__inner">
        {onSwitchMode ? (
          <button
            type="button"
            className="oldmaps-timeline__mode-btn"
            onClick={onSwitchMode}
            aria-label="切换为朝代色带时间轴"
            title="切换回朝代色带时间轴"
          >
            ⇄ 朝代带
          </button>
        ) : null}

        <div className="oldmaps-timeline__hero">
          {editing ? (
            <div className="oldmaps-timeline__editor" role="group" aria-label="输入精确年份">
              <input
                ref={inputRef}
                type="text"
                className="oldmaps-timeline__input"
                placeholder="前202 或 759"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") submitEditor();
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    setEditing(false);
                    setInputError("");
                  }
                }}
              />
              <div className="oldmaps-timeline__micro-stack">
                <button
                  type="button"
                  className="oldmaps-timeline__micro"
                  disabled={!canStepNext}
                  aria-label="加 1 年"
                  title="加 1 年"
                  onClick={() => {
                    const next = stepRulerYear(year, 1);
                    commitYear(next);
                    setInputValue(formatInputHintYear(next));
                  }}
                >
                  ▲
                </button>
                <button
                  type="button"
                  className="oldmaps-timeline__micro"
                  disabled={!canStepPrev}
                  aria-label="减 1 年"
                  title="减 1 年"
                  onClick={() => {
                    const prev = stepRulerYear(year, -1);
                    commitYear(prev);
                    setInputValue(formatInputHintYear(prev));
                  }}
                >
                  ▼
                </button>
              </div>
              <button
                type="button"
                className="oldmaps-timeline__go"
                onClick={submitEditor}
              >
                跳
              </button>
              <button
                type="button"
                className="oldmaps-timeline__close"
                aria-label="关闭输入"
                onClick={() => {
                  setEditing(false);
                  setInputError("");
                }}
              >
                ✕
              </button>
              {inputError ? (
                <span className="oldmaps-timeline__error" role="alert">
                  {inputError}
                </span>
              ) : null}
            </div>
          ) : (
            <button
              type="button"
              className="oldmaps-timeline__pill"
              onClick={openEditor}
              disabled={locked}
              title={locked ? lockNote ?? "年份已锁定" : "点击输入精确年份"}
            >
              {locked ? <span aria-hidden="true">🔒 </span> : null}
              <span>{formatYearCN(year)}</span>
              {activeDynasty ? (
                <span className="oldmaps-timeline__era"> · {activeDynasty.title}</span>
              ) : null}
            </button>
          )}
          {locked && lockNote ? (
            <p className="oldmaps-timeline__lock-note" role="status">
              🔒 {lockNote}
            </p>
          ) : null}
        </div>

        <div className="oldmaps-timeline__ruler-wrap">
          <div
            ref={trackRef}
            className="oldmaps-timeline__track"
            role="slider"
            aria-label="精密年份标尺滑杆"
            aria-valuemin={TIMELINE_MIN_YEAR}
            aria-valuemax={JIANGSHAN_MAX_YEAR}
            aria-valuenow={year}
            aria-valuetext={computedAriaValueText}
            aria-disabled={locked ? "true" : undefined}
            tabIndex={0}
            onKeyDown={(e) => {
              if (locked) return;
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                commitYear(stepRulerYear(year, e.shiftKey ? -10 : -1));
              }
              if (e.key === "ArrowRight") {
                e.preventDefault();
                commitYear(stepRulerYear(year, e.shiftKey ? 10 : 1));
              }
            }}
            onPointerDown={(e) => {
              if (locked) return;
              e.currentTarget.setPointerCapture?.(e.pointerId);
              pickYearFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (!locked && e.buttons === 1) pickYearFromClientX(e.clientX);
            }}
          >
            <div className="oldmaps-timeline__baseline" aria-hidden="true" />

            <div className="oldmaps-timeline__ticks" aria-hidden="true">
              {ticks.map((t) => (
                <div
                  key={t.year}
                  className={`oldmaps-timeline__tick is-${t.tier}`}
                  style={{ left: `${t.pct.toFixed(3)}%` }}
                >
                  <i />
                  {t.label ? <span>{t.label}</span> : null}
                </div>
              ))}
            </div>

            {milestoneDots.map((dot) => (
              <button
                key={dot.year}
                type="button"
                className="oldmaps-timeline__dot"
                style={{ left: `${dot.pct.toFixed(3)}%` }}
                disabled={locked}
                title={`${formatYear(dot.year)} · ${dot.headline}`}
                aria-label={`${formatYear(dot.year)} ${dot.headline}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  commitYear(dot.year);
                }}
              />
            ))}

            <div className="oldmaps-timeline__handle" style={{ left: pct }}>
              <button
                type="button"
                className="oldmaps-timeline__arrow oldmaps-timeline__arrow--prev"
                tabIndex={-1}
                disabled={!canStepPrev}
                aria-label="后退 10 年（Shift+点击上一阶段）"
                title="后退 10 年（Shift+点击：上一阶段）"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (locked) return;
                  if (e.shiftKey && onPhaseStep) {
                    onPhaseStep(-1);
                    return;
                  }
                  commitYear(stepRulerYear(year, -10));
                }}
              />
              <button
                type="button"
                className="oldmaps-timeline__arrow oldmaps-timeline__arrow--next"
                tabIndex={-1}
                disabled={!canStepNext}
                aria-label="前进 10 年（Shift+点击下一阶段）"
                title="前进 10 年（Shift+点击：下一阶段）"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (locked) return;
                  if (e.shiftKey && onPhaseStep) {
                    onPhaseStep(1);
                    return;
                  }
                  commitYear(stepRulerYear(year, 10));
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
