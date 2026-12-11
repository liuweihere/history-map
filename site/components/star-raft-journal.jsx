"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CONSTELLATION_THEMES,
  inferConstellationTheme,
  loadVoyageProgress,
  nextVoyageStatus,
  saveVoyageProgress,
  summarizeVoyage,
} from "../lib/voyage-progress";

const THEME_VISUAL_META = Object.freeze({
  person: { icon: "✦", color: "#fbbf24" },
  geography: { icon: "◈", color: "#38bdf8" },
  artifact: { icon: "⚙", color: "#a78bfa" },
  institution: { icon: "❖", color: "#fb7185" },
  literature: { icon: "❧", color: "#34d399" },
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

function resolveEntryId(entry, index) {
  return entry?.id ?? entry?.storyId ?? String(index);
}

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

function ConstellationFilterBar({
  themes,
  totalCount,
  selectedTheme,
  onSelectTheme,
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "8px",
        flexWrap: "wrap",
        marginBottom: "12px",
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
        星宿图谱
      </span>
      <button
        type="button"
        onClick={() => onSelectTheme("all")}
        style={{
          padding: "4px 10px",
          borderRadius: "999px",
          fontSize: "12px",
          cursor: "pointer",
          border: "1px solid rgba(255,255,255,0.2)",
          background:
            selectedTheme === "all" ? "rgba(251, 191, 36, 0.25)" : "transparent",
          color: selectedTheme === "all" ? "#fde68a" : "#cbd5e1",
        }}
      >
        全部 ({totalCount})
      </button>
      {themes.map((theme) => {
        const meta = THEME_VISUAL_META[theme.key] ?? {
          icon: "✦",
          color: "#fbbf24",
        };
        const isSelected = selectedTheme === theme.key;
        return (
          <button
            key={theme.key}
            type="button"
            onClick={() => onSelectTheme(theme.key)}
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
            {meta.icon} {theme.label} (★{theme.litCount})
          </button>
        );
      })}
    </div>
  );
}

function StoryVoyageCard({ entry, status, onToggle }) {
  return (
    <button
      type="button"
      onClick={() => onToggle(entry.id)}
      style={{
        textAlign: "left",
        padding: "10px 12px",
        borderRadius: "10px",
        background: "rgba(255,255,255,0.04)",
        border: "1px solid rgba(255,255,255,0.1)",
        color: "#f8fafc",
        cursor: "pointer",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "8px",
      }}
    >
      <div>
        <div style={{ fontSize: "13px", fontWeight: 500 }}>{entry.title}</div>
        <div style={{ fontSize: "11px", color: "#94a3b8" }}>
          {entry.dynasty}
        </div>
      </div>
      <StatusBadge status={status} />
    </button>
  );
}

function StarRaftOverlay({
  summary,
  filteredEntries,
  progress,
  selectedTheme,
  onSelectTheme,
  onToggle,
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
            点击任意故事可切换：未涉足 → 泊岸（听过）→ 点亮星辰（能讲出来）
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
        <ConstellationFilterBar
          themes={summary.themes}
          totalCount={summary.totalCount}
          selectedTheme={selectedTheme}
          onSelectTheme={onSelectTheme}
        />

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
            gap: "8px",
          }}
        >
          {filteredEntries.map((entry) => (
            <StoryVoyageCard
              key={entry.id}
              entry={entry}
              status={progress[entry.id] ?? "none"}
              onToggle={onToggle}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function StarRaftJournal({
  entries = [],
  progress: controlledProgress,
  onProgressChange,
  open: controlledOpen,
  onOpenChange,
}) {
  const [internalProgress, setInternalProgress] = useState({});
  const [internalOpen, setInternalOpen] = useState(false);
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

  const handleToggleStory = useCallback(
    (storyId) => {
      const currentStatus = progress[storyId] ?? "none";
      const nextStatus = nextVoyageStatus(currentStatus);
      const nextProgress = {
        ...progress,
        [storyId]: nextStatus,
      };
      if (!isProgressControlled) {
        setInternalProgress(nextProgress);
        saveVoyageProgress(nextProgress);
      }
      onProgressChange?.(nextProgress, storyId, nextStatus);
    },
    [isProgressControlled, onProgressChange, progress]
  );

  const normalizedEntries = useMemo(() => {
    const safeEntries = Array.isArray(entries) ? entries : [];
    return safeEntries.map((entry, index) => ({
      id: resolveEntryId(entry, index),
      title: entry?.title ?? "未命名故事",
      dynasty: entry?.dynastyLabel ?? entry?.dynasty ?? "未知朝代",
      theme: inferConstellationTheme(entry, index),
    }));
  }, [entries]);

  const summary = useMemo(
    () => summarizeVoyage(entries, progress),
    [entries, progress]
  );

  const filteredEntries = useMemo(() => {
    if (selectedTheme === "all") {
      return normalizedEntries;
    }
    return normalizedEntries.filter((entry) => entry.theme === selectedTheme);
  }, [normalizedEntries, selectedTheme]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(!isOpen)}
        aria-expanded={isOpen}
        style={{
          position: "fixed",
          bottom: "68px",
          left: "28px",
          zIndex: 9100,
          display: "flex",
          alignItems: "center",
          gap: "8px",
          padding: "8px 14px",
          borderRadius: "999px",
          background:
            "linear-gradient(135deg, rgba(15, 23, 42, 0.92), rgba(30, 41, 59, 0.92))",
          border: "1px solid rgba(251, 191, 36, 0.55)",
          color: "#fde68a",
          boxShadow: "0 6px 20px rgba(251, 191, 36, 0.25)",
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

      {isOpen && (
        <StarRaftOverlay
          summary={summary}
          filteredEntries={filteredEntries}
          progress={progress}
          selectedTheme={selectedTheme}
          onSelectTheme={setSelectedTheme}
          onToggle={handleToggleStory}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

export default StarRaftJournal;
