"use client";

import React, { useEffect, useRef, useState } from "react";

import { StoryMindMap } from "./story-mind-map";
import {
  honestPoetAge,
  honestPoemYearLabel,
  honestPoemPlaceLabel,
} from "./footprint-journey-player";
import {
  formatYear,
} from "../lib/jiangshan-time";
import {
  milestoneSourceKey,
  milestoneSiteCoordinate,
  bridgeStoryIds,
} from "../lib/jiangshan-data.js";

function PinIcon({ className = "drawer-pin-icon" }) {
  return (
    <svg className={className} width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 1.5C5.1 1.5 2.75 3.85 2.75 6.75C2.75 10.45 8 14.5 8 14.5C8 14.5 13.25 10.45 13.25 6.75C13.25 3.85 10.9 1.5 8 1.5ZM8 8.75C6.9 8.75 6 7.85 6 6.75C6 5.65 6.9 4.75 8 4.75C9.1 4.75 10 5.65 10 6.75C10 7.85 9.1 8.75 8 8.75Z"
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * 统一地图舞台右侧漫游手账抽屉（「故事与事件」+「诗人足迹 / 山水诵读诗页」）。
 *
 * 视觉体系（2026-12-11 Variant C「博物手账 · 山水诵读」定稿）：
 * - 默认收起为磨砂羊皮纸胶囊入口；展开为胶囊分段头部 + 当前朝代年份徽章；
 * - 历史事件：双层紧凑风物条卡——首行同行排布年份徽章与内联古地名定位胶囊（消除旧版独占两行的「有可信坐标」与大圆钮），点击条目仅选年并展示简短说明，点击独立地名胶囊才移动地图；
 * - 诗人足迹：诗单展示朝代/别号/跨度统计与编号站点票卡（含代表诗句）；诗页采用「路线圆点进度 + 远山轻舟水墨底纹诵读明信片 + 时空车票底栏 + 上/下一站漫游」。
 */
export function ExplorationDrawer({
  open,
  onToggle,
  tab,
  onTabChange,
  dynasty,
  dynastyStories,
  allStories = [],
  dynastyMilestones,
  selectedYear,
  bridge,
  onSelectStory,
  onSelectYear,
  onFocusSite,
  bodyRef = null,
  activeStory = null,
  onExitStory = null,
  storyMapStatus = null,
  onLocateStory = null,
  footprintPerson = null,
  footprintPoemsById = null,
  footprintActiveOrder = null,
  footprintPoemId = null,
  onSelectFootprintStop = null,
  onOpenFootprintPoem = null,
  onCloseFootprintPoem = null,
  onExitFootprint = null,
}) {
  const storyCount = Array.isArray(dynastyStories) ? dynastyStories.length : 0;
  const eventCount = Array.isArray(dynastyMilestones) ? dynastyMilestones.length : 0;
  const tabs = [
    { key: "stories", label: "历史故事", count: storyCount },
    { key: "events", label: "历史事件", count: eventCount },
  ];
  const reading = Boolean(activeStory);
  const footprintMode = Boolean(footprintPerson);
  const currentPersonId = footprintPerson?.person_id ?? null;

  // 「其他诗」折叠态挂在抽屉级并绑定当前 person_id：
  // 同一次足迹会话内（含「诗单↔诗页」及抽屉临时收起/展开）保持展开；退出足迹态或换人即复位（spec §10.7）。
  const [otherOpenPersonId, setOtherOpenPersonId] = useState(null);
  if (!currentPersonId && otherOpenPersonId !== null) {
    setOtherOpenPersonId(null);
  }
  const otherOpen = Boolean(currentPersonId && otherOpenPersonId === currentPersonId);
  const toggleOtherOpen = () => {
    if (!currentPersonId) return;
    setOtherOpenPersonId((prev) => (prev === currentPersonId ? null : currentPersonId));
  };

  useEffect(() => {
    if (footprintPoemId && bodyRef?.current) {
      bodyRef.current.scrollTop = 0;
    }
  }, [footprintPoemId, bodyRef]);

  const collapsedText = footprintMode
    ? `${footprintPerson.name} · 足迹`
    : reading
      ? "正在阅读故事"
      : `故事与事件${dynasty ? ` · ${dynasty.title}` : ""}`;

  return (
    <aside
      className={`exploration-drawer${open ? " is-open" : ""}${reading ? " is-reading" : ""}${footprintMode ? " is-footprint" : ""}`}
      aria-label={footprintMode ? "诗人足迹" : "故事与事件"}
    >
      <div className="exploration-drawer__head">
        {!open ? (
          <button
            type="button"
            className="exploration-drawer__toggle exploration-drawer__toggle--pill"
            onClick={onToggle}
            title={footprintMode ? "展开「诗人足迹」" : "展开「故事与事件」"}
            aria-label={footprintMode ? "展开诗人足迹" : "展开故事与事件"}
            aria-expanded={false}
          >
            <span className="exploration-drawer__pill-dot" aria-hidden="true" />
            <span className="exploration-drawer__collapsed-label">{collapsedText}</span>
            <span className="exploration-drawer__pill-caret" aria-hidden="true">◂</span>
          </button>
        ) : footprintMode ? null : !reading ? (
          <>
            <div className="exploration-drawer__tabs" role="tablist">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.key}
                  data-count={t.count}
                  className={`exploration-drawer__tab${tab === t.key ? " is-active" : ""}`}
                  onClick={() => onTabChange(t.key)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="exploration-drawer__head-meta">
              {Number.isInteger(selectedYear) ? (
                <span className="exploration-drawer__era-chip">
                  {dynasty ? `${dynasty.title} · ` : ""}{formatYear(selectedYear)}
                </span>
              ) : null}
              <button
                type="button"
                className="exploration-drawer__toggle"
                onClick={onToggle}
                title="收起「故事与事件」"
                aria-label="收起故事与事件"
                aria-expanded={true}
              >
                ▸
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="exploration-drawer__mode-badge">
              <span className="exploration-drawer__pill-dot" aria-hidden="true" />
              <span className="exploration-drawer__collapsed-label">{collapsedText}</span>
            </div>
            <div className="exploration-drawer__head-meta">
              <button
                type="button"
                className="exploration-drawer__toggle"
                onClick={onToggle}
                title="收起「故事与事件」"
                aria-label="收起故事与事件"
                aria-expanded={true}
              >
                ▸
              </button>
            </div>
          </>
        )}
      </div>

      {open ? (
        <div className="exploration-drawer__body" ref={bodyRef}>
          {footprintMode ? (
            <FootprintPanel
              key={footprintPerson.person_id}
              person={footprintPerson}
              poemsById={footprintPoemsById}
              activeOrder={footprintActiveOrder}
              poemId={footprintPoemId}
              otherOpen={otherOpen}
              onToggleOther={toggleOtherOpen}
              onCollapseDrawer={onToggle}
              onSelectStop={onSelectFootprintStop}
              onOpenPoem={onOpenFootprintPoem}
              onClosePoem={onCloseFootprintPoem}
              onExit={onExitFootprint}
              onFocusSite={onFocusSite}
            />
          ) : null}

          {!footprintMode && reading ? (
            <StoryReader
              entry={activeStory}
              onExit={onExitStory}
              mapStatus={storyMapStatus}
              onLocate={onLocateStory}
            />
          ) : null}

          {!footprintMode && !reading && tab === "stories" ? (
            <StoriesTab
              dynasty={dynasty}
              stories={dynastyStories}
              allStories={allStories}
              onSelectStory={onSelectStory}
            />
          ) : null}

          {!footprintMode && !reading && tab === "events" ? (
            <EventsTab
              dynasty={dynasty}
              milestones={dynastyMilestones}
              selectedYear={selectedYear}
              bridge={bridge}
              onSelectYear={onSelectYear}
              onFocusSite={onFocusSite}
              onSelectStory={onSelectStory}
            />
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}

function sortStories(stories) {
  return [...stories].sort((a, b) => {
    const ya = a.story.timeline.year;
    const yb = b.story.timeline.year;
    if (ya !== yb) return ya - yb;
    return (a.story.story_id ?? "").localeCompare(b.story.story_id ?? "");
  });
}

function StoryButtons({ stories, onSelectStory, className }) {
  return (
    <ul className={className}>
      {sortStories(stories).map(({ story, event }) => {
        const primaryPlace = story.places?.[0]?.name ?? null;
        return (
          <li key={story.story_id} className="exploration-story-list__item">
            <button
              type="button"
              className="exploration-story-list__btn"
              data-story-id={story.story_id}
              onClick={() => onSelectStory(story.story_id)}
            >
              <span className="exploration-story-list__top">
                <span className="exploration-story-list__year">{formatYear(story.timeline.year)}</span>
                {primaryPlace ? (
                  <span className="exploration-story-list__place">
                    <PinIcon />
                    <span>{primaryPlace}</span>
                  </span>
                ) : null}
                <span className="exploration-story-list__cta" aria-hidden="true">听故事 ▸</span>
              </span>
              <span className="exploration-story-list__title">{event.title}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function StoriesTab({ dynasty, stories, allStories, onSelectStory }) {
  let main;
  if (!dynasty) {
    main = <EmptyNote>这个时期还没有对应的导航朝代，可从下方「全部故事目录」打开故事。</EmptyNote>;
  } else if (!stories || stories.length === 0) {
    main = <EmptyNote>这个朝代的故事还在准备中。</EmptyNote>;
  } else {
    main = <StoryButtons stories={stories} onSelectStory={onSelectStory} className="exploration-story-list" />;
  }
  return (
    <>
      {main}
      {allStories && allStories.length > 0 ? (
        <details className="exploration-story-catalog">
          <summary>全部故事目录（{allStories.length}）· 含年份不确定或地图范围外的故事</summary>
          <StoryButtons stories={allStories} onSelectStory={onSelectStory} className="exploration-story-catalog__list" />
        </details>
      ) : null}
    </>
  );
}

const NARRATION_LABELS = {
  recorded: "讲述状态：真实口述已记录",
  placeholder: "讲述状态：口述占位，等待真实录音",
  unknown: "讲述状态：尚不确定是否有真实口述",
};

const CERTAINTY_LABELS = { high: "位置较确定", medium: "位置大致", low: "位置近似", unknown: "位置未知" };

function formatClassicCitation(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return "";
  if (text.includes("《") && text.includes("》")) return text;
  const withNote = text.match(/^([^（(]+)((?:（[^）]+）|\([^)]+\)))$/);
  if (withNote) return `《${withNote[1].trim()}》${withNote[2]}`;
  return `《${text}》`;
}

function StoryReader({ entry, onExit, mapStatus, onLocate }) {
  const { story, event } = entry;
  const panel = story.panel ?? {};
  const prompts = panel.parent_prompt?.length ? panel.parent_prompt : (event.questions ?? []);
  const narration = NARRATION_LABELS[story.narration_status] ?? NARRATION_LABELS.unknown;
  const bibliography = story.sources?.bibliography ?? event.sources?.bibliography ?? [];
  const citationText = bibliography.map(formatClassicCitation).filter(Boolean).join("");
  const title = story.child_story?.title ?? event.title;
  const parentResult = event.result ?? null;
  const parentImportance = story.event?.importance ?? event.importance ?? null;
  const sourceBoundary = Array.isArray(panel.source_boundary)
    ? panel.source_boundary.filter((item) => typeof item === "string" && item.trim().length > 0)
    : [];
  const hasParentDetails = Boolean(parentResult || parentImportance || sourceBoundary.length);
  const parentDetailsSummary =
    (parentResult || parentImportance) && sourceBoundary.length
      ? "给家长展开 · 历史结果、意义与史料边界"
      : parentResult || parentImportance
        ? "给家长展开 · 历史结果与意义"
        : "给家长展开 · 正史与文学边界";
  const scene = story.scene ?? {};
  const legend = Array.isArray(scene.legend) ? scene.legend.filter((l) => l?.label) : [];
  const annotations = Array.isArray(scene.annotations) ? scene.annotations.filter((a) => a?.label) : [];
  const hasSceneNotes = Boolean(scene.map_headline || scene.deck || scene.caption || legend.length || annotations.length);

  return (
    <article className="story-reader" data-story-id={story.story_id} aria-label={`故事：${event.title}`}>
      <div className="story-reader__actions">
        <button type="button" className="story-reader__exit" onClick={() => onExit?.()}>
          ◂ 退出故事，继续探索
        </button>
        {onLocate ? (
          <button
            type="button"
            className="story-reader__locate"
            onClick={() => onLocate()}
            aria-label="在地图上看故事地点"
            title="在地图上看故事地点"
          >
            <PinIcon />
            <span>看地图</span>
          </button>
        ) : null}
      </div>

      <p className="atlas-panel-kicker">
        {formatYear(story.timeline.year)} · {event.period ?? ""}
      </p>
      <h3 className="story-reader__title">{title}</h3>
      <p className="story-reader__narration" data-narration-status={story.narration_status ?? "unknown"}>
        {narration}
      </p>
      {mapStatus ? <p className="story-reader__map-note">{mapStatus.text}</p> : null}

      {hasSceneNotes ? (
        <details className="story-reader__scene">
          <summary>故事地图说明（示意，不随正文移动地图）</summary>
          {scene.map_headline ? <p className="story-reader__scene-headline">{scene.map_headline}</p> : null}
          {scene.deck ? <p>{scene.deck}</p> : null}
          {scene.caption ? <p>{scene.caption}</p> : null}
          {annotations.length ? (
            <p>地图上的关键词：{annotations.map((a) => a.label).join("、")}</p>
          ) : null}
          {legend.length ? (
            <ul className="story-reader__legend">
              {legend.map((item) => <li key={item.label}>{item.label}</li>)}
            </ul>
          ) : null}
        </details>
      ) : null}

      <section className="story-reader__section">
        <p className="atlas-panel-kicker">故事脉络 / Story</p>
        <StoryMindMap story={story} />
        {panel.child_spotlight ? (
          <div className="drawer-spotlight">
            <span>先看地图</span>
            <strong>{panel.child_spotlight}</strong>
          </div>
        ) : null}
      </section>

      {panel.memory_anchors?.length ? (
        <section className="story-reader__section">
          <p className="atlas-panel-kicker">经典语句 / Words To Remember</p>
          <ul className="classic-list">
            {panel.memory_anchors.map((anchor) => (
              <li key={anchor} className="classic-list__item">
                <span className="classic-list__mark">❖</span>
                <span>{anchor}</span>
              </li>
            ))}
          </ul>
          {panel.reading_keys?.length ? (
            <ul className="classic-keys">
              {panel.reading_keys.map((signal) => (
                <li key={signal.label}>
                  <strong>{signal.label}</strong>
                  <span>{signal.value}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {prompts.length || hasParentDetails ? (
        <section className="story-reader__section">
          {prompts.length ? (
            <>
              <p className="atlas-panel-kicker">亲子提问 / Family Talk</p>
              <ol className="story-reader__questions">
                {prompts.map((q) => <li key={q}>{q}</li>)}
              </ol>
            </>
          ) : null}
          {hasParentDetails ? (
            <details className="parent-details">
              <summary>{parentDetailsSummary}</summary>
              <div className="parent-details__body">
                {parentResult ? (
                  <>
                    <p className="atlas-panel-kicker">历史结果</p>
                    <p>{parentResult}</p>
                  </>
                ) : null}
                {parentImportance ? (
                  <>
                    <p className="atlas-panel-kicker">为什么重要</p>
                    <p>{parentImportance}</p>
                  </>
                ) : null}
                {sourceBoundary.length ? (
                  <>
                    <p className="atlas-panel-kicker">正史与文学边界</p>
                    <ul className="story-reader__legend">
                      {sourceBoundary.map((item) => <li key={item}>{item}</li>)}
                    </ul>
                  </>
                ) : null}
              </div>
            </details>
          ) : null}
        </section>
      ) : null}

      <section className="story-reader__section story-reader__meta">
        {story.places?.length ? (
          <p>
            地点：
            {story.places.map((p) => `${p.name ?? p.map_label}（${CERTAINTY_LABELS[p.certainty] ?? CERTAINTY_LABELS.unknown}）`).join("、")}
          </p>
        ) : (
          <p>地点：暂无可靠地点</p>
        )}
        {citationText ? <p>典出：{citationText}</p> : null}
      </section>
    </article>
  );
}

function EventsTab({
  dynasty,
  milestones,
  selectedYear,
  bridge,
  onSelectYear,
  onFocusSite,
  onSelectStory,
}) {
  const [picked, setPicked] = useState(null);
  if (!dynasty) {
    return <EmptyNote>这个时期还没有对应的导航朝代事件。</EmptyNote>;
  }
  if (!milestones || milestones.length === 0) {
    return <EmptyNote>这个朝代的事件还在准备中。</EmptyNote>;
  }

  const sorted = [...milestones].sort((a, b) => {
    const ya = a.properties?.year ?? 0;
    const yb = b.properties?.year ?? 0;
    return ya - yb;
  });

  return (
    <ul className="exploration-event-list">
      {sorted.map((feature, idx) => {
        const p = feature.properties ?? {};
        const isCurrent = p.year === selectedYear;
        const coord = milestoneSiteCoordinate(feature);
        const sk = milestoneSourceKey(feature);
        const linked = bridgeStoryIds(bridge, sk);
        const rowKey = `${sk ?? idx}-${p.year}-${idx}`;
        const hasActions = Boolean(coord) || linked.length > 0;
        const siteLabel = p.site ? String(p.site).trim() : "";

        return (
          <li
            key={rowKey}
            className={`exploration-event-list__item${isCurrent ? " is-current" : ""}${hasActions ? " has-actions" : ""}`}
          >
            <button
              type="button"
              className="exploration-event-list__btn"
              aria-expanded={picked === rowKey}
              onClick={() => {
                // 只选年 + 显示说明；不移动地图（§7A 契约 7）
                if (typeof p.year === "number") onSelectYear(p.year);
                setPicked(rowKey);
              }}
            >
              <span className="exploration-event-list__bar">
                <span className="exploration-event-list__year">{formatYear(p.year)}</span>
                {!coord ? (
                  <span className="exploration-event-list__nocrd">
                    {siteLabel ? `${siteLabel} · 无坐标` : "无坐标"}
                  </span>
                ) : null}
              </span>
              <span className="exploration-event-list__headline">{p.headline ?? "（无标题）"}</span>
            </button>

            {hasActions ? (
              <div className="exploration-event-list__links">
                {linked.map((sid) => (
                  <button
                    key={sid}
                    type="button"
                    className="exploration-event-list__link"
                    onClick={() => onSelectStory(sid)}
                  >
                    查看故事 ▸
                  </button>
                ))}
                {coord ? (
                  <button
                    type="button"
                    className="exploration-event-list__locate"
                    onClick={() => onFocusSite?.(coord)}
                    aria-label={siteLabel ? `在地图上看地点：${siteLabel}` : "在地图上看地点"}
                    title={siteLabel ? `在地图上看地点：${siteLabel}` : "在地图上看地点"}
                  >
                    <PinIcon />
                    <span>{siteLabel || "看地图"}</span>
                  </button>
                ) : null}
              </div>
            ) : null}

            {picked === rowKey ? (
              <div className="exploration-event-detail" role="status">
                {formatYear(p.year)}年 · {p.headline ?? "（无标题）"}
                {siteLabel ? `｜地点：${siteLabel}` : "｜地点：未记录"}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function EmptyNote({ children }) {
  return <p className="exploration-empty">{children}</p>;
}

// ═════════════ 足迹态：无嵌套框宣纸竖吟立轴（2026-12-14 Variant C 极简定稿）═════════════

const POEM_THEME_SET = new Set([
  "山水", "送别", "思乡", "边塞", "咏物", "田园",
  "怀古", "讽喻", "羁旅", "节日", "哲理", "爱国",
]);

function lookupPoem(poemsById, id) {
  if (!id) return null;
  if (poemsById instanceof Map) return poemsById.get(id) ?? null;
  return poemsById?.[id] ?? null;
}

function defensiblePoemYear(poem) {
  return poem?.year_certainty !== "low" && Number.isInteger(poem?.writing_year)
    ? poem.writing_year
    : null;
}

function extractTextbookShort(baseText) {
  if (typeof baseText !== "string") return null;
  const m = baseText.match(/（([^）]+)）/);
  return m ? m[1].replace(/^部编版/, "") : null;
}

function extractPoemThemes(poem) {
  if (!Array.isArray(poem?.tags)) return [];
  return poem.tags.filter((t) => POEM_THEME_SET.has(t));
}

function sortPoemsByYear(poems) {
  return [...poems].sort((a, b) => {
    const ya = Number.isInteger(a.writing_year) ? a.writing_year : Infinity;
    const yb = Number.isInteger(b.writing_year) ? b.writing_year : Infinity;
    if (ya !== yb) return ya - yb;
    return String(a.poem_id).localeCompare(String(b.poem_id));
  });
}

function FootprintOtherPoems({ poems, open, onToggle, activePoemId, onOpenPoem }) {
  return (
    <section className="footprint-other">
      <button
        type="button"
        className="footprint-other__toggle"
        aria-expanded={open}
        onClick={onToggle}
      >
        <span>其他诗 · {poems.length} 首</span>
        <span className="footprint-other__chevron" aria-hidden="true">{open ? "▾" : "▸"}</span>
      </button>
      {open ? (
        <ul className="footprint-other__list">
          {poems.map((p) => {
            const year = defensiblePoemYear(p);
            const active = activePoemId === p.poem_id;
            return (
              <li key={p.poem_id} className="footprint-other__item">
                <button
                  type="button"
                  className={`footprint-other__btn${active ? " is-active" : ""}`}
                  aria-label={`读诗：${p.title}`}
                  onClick={() => onOpenPoem?.(p.poem_id)}
                >
                  {year !== null ? (
                    <span className="footprint-other__year">{year}</span>
                  ) : null}
                  <span className="footprint-other__title">《{p.title}》</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

function FootprintPanel({
  person,
  poemsById,
  activeOrder,
  poemId,
  otherOpen = false,
  onToggleOther,
  onCollapseDrawer = null,
  onSelectStop,
  onOpenPoem,
  onExit,
}) {
  const [verticalText, setVerticalText] = useState(true);
  const stopsNavRef = useRef(null);

  const stops = Array.isArray(person.stops) ? person.stops : [];
  const hasRoute = person.has_footprint !== false && stops.length > 0;
  const hasDashed =
    Array.isArray(person.route?.features) &&
    person.route.features.some((f) => f?.properties?.segment === "dashed");

  const allPoems = sortPoemsByYear(
    (Array.isArray(person.poem_ids) ? person.poem_ids : [])
      .map((id) => lookupPoem(poemsById, id))
      .filter(Boolean),
  );
  const stopPoemIds = new Set(stops.map((s) => s.poem_id).filter(Boolean));
  const otherPoems = hasRoute ? allPoems.filter((p) => !stopPoemIds.has(p.poem_id)) : [];

  const activeIdx = stops.findIndex((s) => String(s.order) === String(activeOrder));
  const activeStop = activeIdx >= 0 ? stops[activeIdx] : stops[0] ?? null;

  const explicitPoem = lookupPoem(poemsById, poemId);
  const stopPoem = activeStop?.kind === "poem" ? lookupPoem(poemsById, activeStop.poem_id) : null;
  const displayPoem = explicitPoem ?? stopPoem ?? (!hasRoute ? allPoems[0] ?? null : null);
  const isOtherPoemOpen = Boolean(
    explicitPoem && (!activeStop || activeStop.poem_id !== explicitPoem.poem_id),
  );

  // 行旅水墨跳站带随播放/选站自动平滑居中
  useEffect(() => {
    const nav = stopsNavRef.current;
    if (!nav || !activeStop) return;
    const node = nav.querySelector?.(`[data-stop-order="${activeStop.order}"]`);
    node?.scrollIntoView?.({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [activeStop?.order]);

  const validYears = stops
    .filter((s) => s.connects !== false && Number.isInteger(s.year))
    .map((s) => s.year);
  const yearSpan = validYears.length >= 2 ? Math.max(...validYears) - Math.min(...validYears) : 0;

  // 时空落款取值：集外/零站诗读诗产物，站点诗优先读诗产物（SPEC 0005 系年唯一权威），骨架站读站点
  const usingPoemMeta = Boolean(displayPoem && (isOtherPoemOpen || activeStop?.kind === "poem" || !hasRoute));
  const year = usingPoemMeta
    ? Number.isInteger(displayPoem.writing_year)
      ? displayPoem.writing_year
      : !isOtherPoemOpen && activeStop && activeStop.connects !== false && Number.isInteger(activeStop.year)
        ? activeStop.year
        : null
    : activeStop?.year ?? null;
  const yearCertainty = usingPoemMeta
    ? Number.isInteger(displayPoem.writing_year)
      ? displayPoem.year_certainty ?? null
      : !isOtherPoemOpen
        ? activeStop?.year_certainty ?? null
        : null
    : activeStop?.year_certainty ?? null;
  const placeObj = usingPoemMeta
    ? displayPoem.writing_place ?? (!isOtherPoemOpen ? activeStop?.place : null) ?? null
    : activeStop?.place ?? null;
  const placeName = placeObj?.name ?? null;
  const placeCertainty = usingPoemMeta
    ? displayPoem.place_certainty ?? (!isOtherPoemOpen ? activeStop?.place_certainty : null) ?? null
    : activeStop?.place_certainty ?? null;
  const modernLocation = usingPoemMeta ? displayPoem.writing_place?.modern_location ?? null : null;

  const ageChip = honestPoetAge(person.lifespan, year, yearCertainty);
  const textbook = usingPoemMeta ? extractTextbookShort(displayPoem.base_text) : null;
  const themes = usingPoemMeta ? extractPoemThemes(displayPoem) : [];
  const lines = Array.isArray(displayPoem?.lines) ? displayPoem.lines : [];
  const canVertical =
    verticalText &&
    lines.length > 0 &&
    lines.length <= 8 &&
    lines.every((l) => l.length <= 10);

  return (
    <div className="footprint-scroll footprint-panel">
      <div className="footprint-scroll__rod" aria-hidden="true" />
      <div className="footprint-scroll__paper">
        {/* 卷首：纯宋体名号排版（无红印方框、无重复全图按钮） */}
        <header className="footprint-scroll__head">
          <div className="footprint-scroll__author">
            <h2 className="footprint-scroll__name">
              {person.dynasty_label ? <small>{person.dynasty_label}</small> : null}
              <span>{person.name}</span>
            </h2>
            {person.lifespan || yearSpan > 0 ? (
              <p className="footprint-scroll__life">
                {person.lifespan ?? ""}
                {person.lifespan && yearSpan > 0 ? " · " : ""}
                {yearSpan > 0 ? `行迹跨 ${yearSpan} 载` : ""}
              </p>
            ) : null}
          </div>

          <div className="footprint-scroll__controls">
            {usingPoemMeta && lines.length <= 8 ? (
              <button
                type="button"
                className="footprint-scroll__text-toggle"
                onClick={() => setVerticalText((v) => !v)}
                title="切换古典右起竖排 / 现代横排诵读"
              >
                {verticalText ? "切横排" : "切竖排"}
              </button>
            ) : null}
            {onCollapseDrawer ? (
              <button
                type="button"
                className="exploration-drawer__toggle footprint-scroll__collapse"
                onClick={onCollapseDrawer}
                title="收起「诗人足迹」"
                aria-label="收起诗人足迹"
                aria-expanded={true}
              >
                ▸
              </button>
            ) : null}
            {onExit ? (
              <button
                type="button"
                className="footprint-head__exit footprint-scroll__close"
                onClick={() => onExit()}
                aria-label="退出足迹，继续探索"
                title="退出足迹，继续探索（Esc）"
              >
                ✕
              </button>
            ) : null}
          </div>
        </header>

        {/* 无框水墨跳站带（零站诗人显示零站提示与诗目条） */}
        {!hasRoute ? (
          <p className="footprint-panel__hint" role="note">
            足迹待考订：这些诗暂不连成路线
          </p>
        ) : null}

        {hasRoute ? (
          <ol className="footprint-stops footprint-scroll__seals" ref={stopsNavRef} aria-label="行旅站点">
            {stops.map((stop, idx) => {
              const active = !isOtherPoemOpen && String(stop.order) === String(activeStop?.order);
              const isLow = stop.connects === false || !Number.isInteger(stop.year);
              const prefix = idx === 0 ? "起·" : idx === stops.length - 1 && stops.length > 1 ? "终·" : "";
              return (
                <li key={stop.order} className="footprint-stops__item">
                  <button
                    type="button"
                    data-stop-order={stop.order}
                    className={`footprint-stop${active ? " is-active" : ""}${isLow ? " is-low" : ""}`}
                    aria-current={active ? "step" : undefined}
                    onClick={() => onSelectStop?.(stop)}
                  >
                    <span>{prefix}{stop.place?.name ?? ""}</span>
                    {isLow ? <span className="sr-only">（年份不可考）</span> : null}
                    {stop.kind !== "poem" ? <span className="sr-only">（无诗）</span> : null}
                  </button>
                </li>
              );
            })}
          </ol>
        ) : allPoems.length > 1 ? (
          <ol className="footprint-stops footprint-scroll__seals" aria-label="收录诗目">
            {allPoems.map((p) => {
              const active = displayPoem?.poem_id === p.poem_id;
              return (
                <li key={p.poem_id} className="footprint-stops__item">
                  <button
                    type="button"
                    className={`footprint-stop footprint-stop--zero${active ? " is-active" : ""}`}
                    onClick={() => onOpenPoem?.(p.poem_id)}
                  >
                    <span>《{p.title}》</span>
                  </button>
                </li>
              );
            })}
          </ol>
        ) : null}

        {/* 宣纸核心诗境（无白色内框，直接落墨在整张宣纸上） */}
        <div className="footprint-scroll__stage">
          {usingPoemMeta && displayPoem ? (
            <article
              className={`footprint-poem footprint-scroll__artwork${canVertical ? " is-vertical" : ""}`}
              data-poem-id={displayPoem.poem_id}
              aria-label={`诗：${displayPoem.title}`}
            >
              <div className="footprint-scroll__title-col">
                <h3 className="footprint-poem__title">{displayPoem.title}</h3>
                <span className="footprint-scroll__sub">
                  {person.name} · {honestPoemPlaceLabel(placeName, placeCertainty)}
                </span>
              </div>
              <div className="footprint-poem__lines">
                {lines.map((line, i) => (
                  <p key={`${displayPoem.poem_id}-${i}`}>{line}</p>
                ))}
              </div>
            </article>
          ) : activeStop ? (
            <article className="footprint-scroll__milestone" aria-label={`纪事：${activeStop.place?.name ?? ""}`}>
              <span className="footprint-scroll__milestone-kicker">行旅纪事</span>
              <h3>{honestPoemPlaceLabel(activeStop.place?.name, activeStop.place_certainty)}</h3>
              <p className="footprint-scroll__milestone-quote">{activeStop.line}</p>
            </article>
          ) : null}
        </div>

        {/* 极简一行水墨落款 + 无框折叠其他诗 */}
        <footer className="footprint-scroll__colophon">
          <p className="footprint-poem__ticket footprint-scroll__colophon-line">
            {[
              `${honestPoemYearLabel(year, yearCertainty)}${ageChip ? `（${ageChip}）` : ""}`,
              honestPoemPlaceLabel(placeName, placeCertainty),
              modernLocation ? `今${modernLocation}` : null,
              ...themes,
              textbook,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>

          {hasDashed ? (
            <p className="sr-only footprint-panel__dashed" role="note">
              虚线表示这一段之间还有一首诗写作年份不可考。
            </p>
          ) : null}

          {otherPoems.length > 0 ? (
            <FootprintOtherPoems
              poems={otherPoems}
              open={otherOpen}
              onToggle={onToggleOther}
              activePoemId={isOtherPoemOpen ? displayPoem?.poem_id : null}
              onOpenPoem={onOpenPoem}
            />
          ) : null}
        </footer>
      </div>
      <div className="footprint-scroll__rod" aria-hidden="true" />
    </div>
  );
}
