"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  loadVoyageProgress,
  nextVoyageStatus,
  normalizeVoyageEntry,
  saveVoyageProgress,
  summarizeVoyage,
} from "../lib/voyage-progress";

const TAG_VISUAL_META = Object.freeze({
  person: { icon: "✦", color: "#fbbf24" },
  geography: { icon: "◈", color: "#38bdf8" },
  artifact: { icon: "⚙", color: "#a78bfa" },
  institution: { icon: "❖", color: "#fb7185" },
  literature: { icon: "❧", color: "#34d399" },
  allusion: { icon: "✽", color: "#f9a8d4" },
  // 题材（ADR 0016 Amendment）：挂在「诗文」这一格下面，不是第三条轴。
  landscape: { icon: "△", color: "#5eead4" },
  farewell: { icon: "⇢", color: "#93c5fd" },
  homesick: { icon: "☾", color: "#c4b5fd" },
  frontier: { icon: "⚔", color: "#fca5a5" },
  object: { icon: "❀", color: "#fcd34d" },
  pastoral: { icon: "❋", color: "#bef264" },
  remembrance: { icon: "⌛", color: "#d6d3d1" },
  satire: { icon: "⚡", color: "#fb923c" },
  travel: { icon: "⛵", color: "#7dd3fc" },
  festival: { icon: "✺", color: "#fda4af" },
  philosophy: { icon: "◌", color: "#a5b4fc" },
  patriotic: { icon: "⚑", color: "#f87171" },
});

const STATUS_BADGE_CONFIG = Object.freeze({
  lit: {
    label: "★ 点亮星辰",
    background: "rgba(251, 191, 36, 0.2)",
    color: "#fcd34d",
    border: "1px solid rgba(251, 191, 36, 0.5)",
  },
  docked: {
    label: "◐ 泊岸微光",
    background: "rgba(56, 189, 248, 0.16)",
    color: "#7dd3fc",
    border: "1px solid rgba(56, 189, 248, 0.4)",
  },
  none: {
    label: "○ 未涉足",
    background: "rgba(148, 163, 184, 0.12)",
    color: "#94a3b8",
    border: "1px solid rgba(148, 163, 184, 0.25)",
  },
});

function StatusBadge({ status }) {
  const config = STATUS_BADGE_CONFIG[status] ?? STATUS_BADGE_CONFIG.none;
  return (
    <span
      style={{
        fontSize: "11px",
        padding: "2px 8px",
        borderRadius: "999px",
        whiteSpace: "nowrap",
        background: config.background,
        color: config.color,
        border: config.border,
      }}
    >
      {config.label}
    </span>
  );
}

function DynastyMilestoneRow({ dynasties }) {
  return (
    <div style={{ marginBottom: "18px" }}>
      <div
        style={{
          fontSize: "12px",
          color: "#7dd3fc",
          marginBottom: "8px",
          letterSpacing: "0.06em",
        }}
      >
        长河里程（朝代覆盖）
      </div>
      <div
        style={{
          display: "flex",
          gap: "10px",
          overflowX: "auto",
          paddingBottom: "6px",
        }}
      >
        {dynasties.map((dynasty) => {
          const active = dynasty.litCount > 0 || dynasty.dockedCount > 0;
          return (
            <div
              key={dynasty.key}
              style={{
                minWidth: "110px",
                padding: "10px 12px",
                borderRadius: "12px",
                background: active
                  ? "rgba(56, 189, 248, 0.12)"
                  : "rgba(15, 23, 42, 0.55)",
                border: active
                  ? "1px solid rgba(56, 189, 248, 0.4)"
                  : "1px solid rgba(148, 163, 184, 0.18)",
              }}
            >
              <div style={{ fontSize: "13px", fontWeight: 600 }}>
                {dynasty.label}
              </div>
              <div
                style={{
                  fontSize: "11px",
                  color: "#94a3b8",
                  marginTop: "4px",
                }}
              >
                ★ {dynasty.litCount} · ◐ {dynasty.dockedCount} /{" "}
                {dynasty.totalCount}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 一行筛选项（ADR 0016：主题轴与形式轴分开）。`options` 里每项有
 * key / label / count / lit；点「全部」清空该轴。
 *
 * `rowKey` 只落成 data-filter-row，供测试与读屏区分三行「全部」按钮的区别；
 * `aria-pressed` 让「当前选中哪一格」可被断言，而不是只能看背景色。
 */
function FilterRow({ rowKey, label, options, selected, onSelect }) {
  return (
    <div
      data-filter-row={rowKey}
      role="group"
      aria-label={`${label}筛选`}
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "8px",
        marginBottom: "8px",
        alignItems: "center",
      }}
    >
      <span
        style={{
          fontSize: "12px",
          color: "#fcd34d",
          marginRight: "6px",
          letterSpacing: "0.06em",
        }}
      >
        {label}
      </span>
      <button
        type="button"
        onClick={() => onSelect("all")}
        aria-pressed={selected === "all"}
        style={{
          padding: "4px 10px",
          borderRadius: "999px",
          fontSize: "12px",
          cursor: "pointer",
          border: "1px solid rgba(255,255,255,0.2)",
          background: selected === "all" ? "rgba(251, 191, 36, 0.25)" : "transparent",
          color: selected === "all" ? "#fde68a" : "#cbd5e1",
        }}
      >
        全部
      </button>
      {options.map((option) => {
        const meta = TAG_VISUAL_META[option.key] ?? { icon: "✦", color: "#fbbf24" };
        const isSelected = selected === option.key;
        return (
          <button
            key={option.key}
            type="button"
            onClick={() => onSelect(option.key)}
            data-tag={option.label}
            aria-pressed={isSelected}
            style={{
              padding: "4px 10px",
              borderRadius: "999px",
              fontSize: "12px",
              cursor: "pointer",
              border: `1px solid ${meta.color}55`,
              background: isSelected ? `${meta.color}33` : "transparent",
              color: isSelected ? "#fff" : "#cbd5e1",
            }}
          >
            {meta.icon} {option.label} ({option.count} · ★{option.lit})
          </button>
        );
      })}
    </div>
  );
}

const CARD_STYLE = Object.freeze({
  padding: "10px 12px",
  borderRadius: "10px",
  background: "rgba(255,255,255,0.04)",
  border: "1px solid rgba(255,255,255,0.1)",
  color: "#f8fafc",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "8px",
});

const CARD_BODY_STYLE = Object.freeze({
  flex: "1 1 auto",
  minWidth: 0,
  textAlign: "left",
  background: "transparent",
  border: "none",
  color: "inherit",
  padding: 0,
  cursor: "pointer",
});

/** 故事卡：整张卡就是状态轮转按钮（既有行为，不改）。 */
function StoryVoyageCard({ entry, status, onToggle }) {
  return (
    <button
      type="button"
      onClick={() => onToggle(entry.id)}
      data-voyage-id={entry.id}
      data-voyage-kind="story"
      data-narration-status={entry.narrationStatus ?? "unknown"}
      style={{ ...CARD_STYLE, cursor: "pointer" }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: "13px", fontWeight: 500 }}>{entry.title}</div>
        <div style={{ fontSize: "11px", color: "#94a3b8" }}>
          {entry.subtitle}
          {entry.tags.includes("allusion") ? " · ✽ 典故" : ""}
          {entry.narrationStatus === "recorded" ? " · 已录口述" : ""}
        </div>
      </div>
      <StatusBadge status={status} />
    </button>
  );
}

/**
 * 诗卡：卡体打开诗页（进诗人足迹态），右侧徽章单独轮转进度。
 * 卡体与徽章是两个并列按钮，不嵌套（避免非法 HTML 与点击冒泡串台）。
 */
function PoemVoyageCard({ entry, status, onToggle, onOpen }) {
  return (
    <div
      style={{ ...CARD_STYLE, border: "1px solid rgba(52, 211, 153, 0.28)" }}
      data-voyage-id={entry.id}
      data-voyage-kind="poem"
    >
      <button
        type="button"
        onClick={() => onOpen(entry)}
        style={CARD_BODY_STYLE}
        aria-label={`读 ${entry.title}`}
      >
        <div style={{ fontSize: "13px", fontWeight: 500 }}>{entry.title}</div>
        <div style={{ fontSize: "11px", color: "#94a3b8" }}>
          {entry.subtitle} ▸ 读
        </div>
      </button>
      <button
        type="button"
        onClick={() => onToggle(entry.id)}
        style={{
          background: STATUS_BADGE_CONFIG[status]?.background,
          border: STATUS_BADGE_CONFIG[status]?.border,
          color: STATUS_BADGE_CONFIG[status]?.color,
          fontSize: "11px",
          padding: "2px 8px",
          borderRadius: "999px",
          cursor: "pointer",
          whiteSpace: "nowrap",
        }}
        aria-label={`切换 ${entry.title} 的进度`}
      >
        {STATUS_BADGE_CONFIG[status]?.label}
      </button>
    </div>
  );
}

function StarRaftOverlay({
  summary,
  filteredEntries,
  progress,
  selectedForm,
  onSelectForm,
  selectedSubject,
  onSelectSubject,
  selectedTheme,
  onSelectTheme,
  onToggle,
  onOpenPoem,
  onClose,
}) {
  return (
    <div
      role="dialog"
      aria-label="乘槎手账 · 天河星图卷"
      style={{
        position: "fixed",
        left: "24px",
        right: "24px",
        bottom: "88px",
        maxHeight: "62vh",
        overflowY: "auto",
        zIndex: 9000,
        borderRadius: "20px",
        background:
          "linear-gradient(160deg, rgba(11, 18, 34, 0.92), rgba(22, 30, 52, 0.90))",
        backdropFilter: "blur(16px)",
        border: "1px solid rgba(251, 191, 36, 0.28)",
        boxShadow: "0 20px 50px rgba(0,0,0,0.45)",
        color: "#f1f5f9",
        padding: "22px 26px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "16px",
        }}
      >
        <div>
          <div style={{ fontSize: "18px", fontWeight: 600, color: "#fde68a" }}>
            乘槎手账 · 天河星图卷
          </div>
          <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "2px" }}>
            故事卡点一下切换进度；诗卡点「读」进诗页，点右边小徽章切换进度
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{
            background: "rgba(255,255,255,0.08)",
            border: "1px solid rgba(255,255,255,0.15)",
            color: "#cbd5e1",
            borderRadius: "999px",
            padding: "6px 14px",
            cursor: "pointer",
            fontSize: "12px",
          }}
        >
          收起手账
        </button>
      </div>

      <DynastyMilestoneRow dynasties={summary.dynasties} />

      <div>
        <div style={{ fontSize: "12px", color: "#7dd3fc", marginBottom: "4px", letterSpacing: "0.06em" }}>
          星宿图谱（{summary.totalCount} 条：诗与故事各按自己的轴筛）
        </div>
        <FilterRow
          rowKey="form"
          label="形式"
          options={summary.forms.map((form) => ({
            key: form.key,
            label: form.label,
            count: form.totalCount,
            lit: form.litCount,
          }))}
          selected={selectedForm}
          onSelect={(value) => onSelectForm(value)}
        />
        <FilterRow
          rowKey="subject"
          label="主题"
          options={summary.subjects.map((subject) => ({
            key: subject.key,
            label: subject.label,
            count: subject.totalCount,
            lit: subject.litCount,
          }))}
          selected={selectedSubject}
          onSelect={(value) => onSelectSubject(value)}
        />
        {/* 题材挂在「诗文」这一格下面（ADR 0016 Amendment）：不是第三条轴，
            只在形式=诗文时出现；题材为空的诗只在选中某题材时才被排除。 */}
        {selectedForm === "poem" ? (
          <FilterRow
            rowKey="theme"
            label="题材"
            options={summary.themes.map((theme) => ({
              key: theme.key,
              label: theme.label,
              count: theme.totalCount,
              lit: theme.litCount,
            }))}
            selected={selectedTheme}
            onSelect={(value) => onSelectTheme(value)}
          />
        ) : null}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
            gap: "8px",
          }}
        >
          {filteredEntries.map((entry) =>
            entry.kind === "poem" ? (
              <PoemVoyageCard
                key={entry.id}
                entry={entry}
                status={progress[entry.id] ?? "none"}
                onToggle={onToggle}
                onOpen={onOpenPoem}
              />
            ) : (
              <StoryVoyageCard
                key={entry.id}
                entry={entry}
                status={progress[entry.id] ?? "none"}
                onToggle={onToggle}
              />
            ),
          )}
        </div>
      </div>
    </div>
  );
}

export function StarRaftJournal({
  entries = [],
  progress: controlledProgress,
  onProgressChange,
  onOpenPoem,
  open: controlledOpen,
  onOpenChange,
}) {
  const [internalProgress, setInternalProgress] = useState({});
  const [internalOpen, setInternalOpen] = useState(false);
  const [selectedForm, setSelectedForm] = useState("all");
  const [selectedSubject, setSelectedSubject] = useState("all");
  const [selectedTheme, setSelectedTheme] = useState("all");

  const isProgressControlled = controlledProgress !== undefined;
  const isOpenControlled = controlledOpen !== undefined;

  const progress = isProgressControlled ? controlledProgress : internalProgress;
  const isOpen = isOpenControlled ? controlledOpen : internalOpen;

  useEffect(() => {
    if (!isProgressControlled) {
      setInternalProgress(loadVoyageProgress());
    }
  }, [isProgressControlled]);

  const setOpen = useCallback(
    (nextOpen) => {
      if (!isOpenControlled) {
        setInternalOpen(nextOpen);
      }
      onOpenChange?.(nextOpen);
    },
    [isOpenControlled, onOpenChange]
  );

  const handleToggleEntry = useCallback(
    (entryId) => {
      const currentStatus = progress[entryId] ?? "none";
      const nextStatus = nextVoyageStatus(currentStatus);
      const nextProgress = {
        ...progress,
        [entryId]: nextStatus,
      };
      if (!isProgressControlled) {
        setInternalProgress(nextProgress);
        saveVoyageProgress(nextProgress);
      }
      onProgressChange?.(nextProgress, entryId, nextStatus);
    },
    [isProgressControlled, onProgressChange, progress]
  );

  const handleOpenPoem = useCallback(
    (entry) => {
      if (!entry?.poemId) return;
      setOpen(false);
      onOpenPoem?.({ personId: entry.personId, poemId: entry.poemId });
    },
    [onOpenPoem, setOpen]
  );

  // 按年份升序（待考的条目不参与排序，排在末尾），同年内故事在前、诗在后。
  const normalizedEntries = useMemo(() => {
    const safeEntries = Array.isArray(entries) ? entries : [];
    return safeEntries
      .map((entry, index) => normalizeVoyageEntry(entry, index))
      .sort((a, b) => {
        const ay = Number.isInteger(a.year) ? a.year : Number.POSITIVE_INFINITY;
        const by = Number.isInteger(b.year) ? b.year : Number.POSITIVE_INFINITY;
        if (ay !== by) return ay - by;
        if (a.kind !== b.kind) return a.kind === "story" ? -1 : 1;
        return a.title.localeCompare(b.title, "zh-Hans-CN");
      });
  }, [entries]);

  const summary = useMemo(
    () => summarizeVoyage(entries, progress),
    [entries, progress]
  );

  // 离开「诗文」时把题材轴归位：题材行在别的形式下不显示，留着选中项会在
  // 下次切回诗文时莫名其妙地继续生效。
  const handleSelectForm = useCallback((value) => {
    setSelectedForm(value);
    if (value !== "poem") {
      setSelectedTheme("all");
    }
  }, []);

  const filteredEntries = useMemo(() => {
    return normalizedEntries.filter((entry) => {
      if (selectedForm !== "all" && entry.kind !== selectedForm) return false;
      if (selectedSubject !== "all" && !entry.tags.includes(selectedSubject)) return false;
      // 题材为空的诗不因该筛选项消失：只有选中某个题材时才被排除。
      if (
        selectedForm === "poem" &&
        selectedTheme !== "all" &&
        !entry.themes.includes(selectedTheme)
      ) {
        return false;
      }
      return true;
    });
  }, [normalizedEntries, selectedForm, selectedSubject, selectedTheme]);

  const overlayNode = isOpen ? (
    <StarRaftOverlay
      summary={summary}
      filteredEntries={filteredEntries}
      progress={progress}
      selectedForm={selectedForm}
      onSelectForm={handleSelectForm}
      selectedSubject={selectedSubject}
      onSelectSubject={setSelectedSubject}
      selectedTheme={selectedTheme}
      onSelectTheme={setSelectedTheme}
      onToggle={handleToggleEntry}
      onOpenPoem={handleOpenPoem}
      onClose={() => setOpen(false)}
    />
  ) : null;

  return (
    <>
      <button
        type="button"
        className="star-raft-trigger"
        onClick={() => setOpen(!isOpen)}
        aria-expanded={isOpen}
        style={{
          flex: "0 0 auto",
          display: "inline-flex",
          alignItems: "center",
          gap: "8px",
          padding: "7px 13px",
          borderRadius: "999px",
          whiteSpace: "nowrap",
          background:
            "linear-gradient(135deg, rgba(15, 23, 42, 0.92), rgba(30, 41, 59, 0.92))",
          border: "1px solid rgba(251, 191, 36, 0.55)",
          color: "#fde68a",
          boxShadow: "0 4px 14px rgba(15, 23, 42, 0.22)",
          cursor: "pointer",
          fontSize: "13px",
          fontWeight: 600,
        }}
      >
        <span>🛶 星槎</span>
        <span style={{ fontSize: "11px", color: "#cbd5e1", fontWeight: 400 }}>
          泊岸 {summary.dockedCount} · ★ {summary.litCount}
        </span>
      </button>

      {overlayNode
        ? typeof document !== "undefined" && document.body
          ? createPortal(overlayNode, document.body)
          : overlayNode
        : null}
    </>
  );
}

export default StarRaftJournal;
