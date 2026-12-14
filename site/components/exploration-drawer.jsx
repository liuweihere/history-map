"use client";

import React, { useEffect, useState } from "react";

import { StoryMindMap } from "./story-mind-map";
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
        ) : !reading && !footprintMode ? (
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
                title={footprintMode ? "收起「诗人足迹」" : "收起「故事与事件」"}
                aria-label={footprintMode ? "收起诗人足迹" : "收起故事与事件"}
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

function StoryReader({ entry, onExit, mapStatus, onLocate }) {
  const { story, event } = entry;
  const panel = story.panel ?? {};
  const prompts = panel.parent_prompt?.length ? panel.parent_prompt : (event.questions ?? []);
  const narration = NARRATION_LABELS[story.narration_status] ?? NARRATION_LABELS.unknown;
  const bibliography = story.sources?.bibliography ?? event.sources?.bibliography ?? [];
  const title = story.child_story?.title ?? event.title;
  const parentResult = event.result ?? null;
  const parentImportance = story.event?.importance ?? event.importance ?? null;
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

      {prompts.length || parentResult || parentImportance ? (
        <section className="story-reader__section">
          {prompts.length ? (
            <>
              <p className="atlas-panel-kicker">亲子提问 / Family Talk</p>
              <ol className="story-reader__questions">
                {prompts.map((q) => <li key={q}>{q}</li>)}
              </ol>
            </>
          ) : null}
          {parentResult || parentImportance ? (
            <details className="parent-details">
              <summary>给家长展开 · 历史结果与意义</summary>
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
        {bibliography.length ? <p>来源 / 署名：{bibliography.join("、")}</p> : null}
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

// ═════════════ 足迹态：诗单 / 山水诵读诗页（spec §4.5 + Variant C）═════════════

function lookupPoem(poemsById, id) {
  if (!id) return null;
  if (poemsById instanceof Map) return poemsById.get(id) ?? null;
  return poemsById?.[id] ?? null;
}

function FootprintIdentity({ person, stopsCount, poemsCount, yearSpan, onExit }) {
  const aliases = Array.isArray(person.aliases) ? person.aliases.slice(0, 2).join(" · ") : "";
  return (
    <div className="footprint-head">
      <div className="footprint-head__main">
        <div className="footprint-head__top">
          <p className="footprint-head__line">
            {person.dynasty_label ? (
              <span className="footprint-head__dynasty">{person.dynasty_label}</span>
            ) : null}
            <strong>{person.name}</strong>
            {person.lifespan ? <span className="footprint-head__life">{person.lifespan}</span> : null}
          </p>
          {onExit ? (
            <button
              type="button"
              className="footprint-head__exit"
              onClick={() => onExit()}
              aria-label="退出足迹，继续探索"
              title="退出足迹，继续探索"
            >
              ✕
            </button>
          ) : null}
        </div>
        {aliases ? <p className="footprint-head__aliases">{aliases}</p> : null}
        <div className="footprint-head__stats">
          {stopsCount > 0 ? <span>路线 {stopsCount} 站</span> : null}
          {poemsCount > 0 ? <span>诗篇 {poemsCount} 首</span> : null}
          {yearSpan > 0 ? <span>跨越 {yearSpan} 年</span> : null}
        </div>
      </div>
    </div>
  );
}

// 仅年份可考（非 low）且为整数时才显示「其他诗」年份前缀（ADR 0002 / spec §10.7）。
function defensiblePoemYear(poem) {
  return poem?.year_certainty !== "low" && Number.isInteger(poem?.writing_year)
    ? poem.writing_year
    : null;
}

// 诗页年份票的口气必须与可信度同显（SPEC 0005 系年取值口径 / T19.7）：
// high「公元 727 年」/ medium「约 727 年」/ low「约 727 年（据作者活动期推定）」。
// 只写年份等于把代表年伪装成史实，比留空更糟；老产物没有可信度字段时退回只写年份。
function poemYearLabel(year, certainty) {
  if (!Number.isInteger(year)) return "年份待考";
  if (certainty === "low") return `约 ${year} 年（据作者活动期推定）`;
  if (certainty === "medium") return `约 ${year} 年`;
  return `公元 ${year} 年`;
}

// 地点可信度 low 时写作地须标「大致」（ADR 0002 / GLOSSARY），与人物页「写作地」同一写法。
function poemPlaceLabel(placeName, certainty) {
  if (!placeName) return "地点待考";
  return certainty === "low" ? `大致${placeName}` : placeName;
}

// 诗按写作年份升序、无年份排末尾（保持 §4.4 零站整单既有排序规则不变，并与「其他诗」共用）。
function sortPoemsByYear(poems) {
  return [...poems].sort((a, b) => {
    const ya = Number.isInteger(a.writing_year) ? a.writing_year : Infinity;
    const yb = Number.isInteger(b.writing_year) ? b.writing_year : Infinity;
    if (ya !== yb) return ya - yb;
    return String(a.poem_id).localeCompare(String(b.poem_id));
  });
}

function FootprintOtherPoems({ poems, open, onToggle, onOpenPoem }) {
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
            return (
              <li key={p.poem_id} className="footprint-other__item">
                <button
                  type="button"
                  className="footprint-other__btn"
                  aria-label={`读诗：${p.title}`}
                  onClick={() => onOpenPoem?.(p.poem_id)}
                >
                  {year !== null ? (
                    <span className="footprint-other__year">{year}</span>
                  ) : null}
                  <span className="footprint-other__title">{p.title}</span>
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
  person, poemsById, activeOrder, poemId,
  otherOpen = false, onToggleOther,
  onSelectStop, onOpenPoem, onClosePoem, onExit, onFocusSite,
}) {
  const stops = Array.isArray(person.stops) ? person.stops : [];
  const poem = lookupPoem(poemsById, poemId);
  if (poem) {
    return (
      <FootprintPoemPage
        person={person}
        poem={poem}
        stops={stops}
        onBack={onClosePoem}
        onSelectStop={onSelectStop}
        onFocusSite={onFocusSite}
      />
    );
  }

  const hasRoute = person.has_footprint !== false && stops.length > 0;
  const hasDashed = Array.isArray(person.route?.features)
    && person.route.features.some((f) => f?.properties?.segment === "dashed");

  // 统一解析该人物名下全部诗（零站整单与有站「其他诗」共用同一派生源）。
  const allPoems = sortPoemsByYear(
    (Array.isArray(person.poem_ids) ? person.poem_ids : [])
      .map((id) => lookupPoem(poemsById, id))
      .filter(Boolean),
  );
  const stopPoemIds = new Set(stops.map((stop) => stop.poem_id).filter(Boolean));
  // 「其他诗」：被 poem_ids 引用却未被任何站点引用的诗（spec §10.7）。
  // 只在 hasRoute 分支渲染；零站时已由整单列出，不再重复。
  const otherPoems = hasRoute
    ? allPoems.filter((p) => !stopPoemIds.has(p.poem_id))
    : [];

  const validYears = stops
    .filter((s) => s.connects !== false && Number.isInteger(s.year))
    .map((s) => s.year);
  const yearSpan =
    validYears.length >= 2 ? Math.max(...validYears) - Math.min(...validYears) : 0;

  return (
    <div className="footprint-panel">
      <FootprintIdentity
        person={person}
        stopsCount={hasRoute ? stops.length : 0}
        poemsCount={allPoems.length}
        yearSpan={yearSpan}
        onExit={onExit}
      />

      {!hasRoute ? (
        <p className="footprint-panel__hint" role="note">
          足迹待考订：这些诗暂不连成路线
        </p>
      ) : null}

      {hasRoute ? (
        <ol className="footprint-stops">
          {stops.map((stop) => {
            const active = String(stop.order) === String(activeOrder);
            const poemTitle = stop.kind === "poem"
              ? lookupPoem(poemsById, stop.poem_id)?.title ?? null
              : null;
            const uncertain = stop.connects === false || !Number.isInteger(stop.year);
            return (
              <li key={stop.order} className="footprint-stops__item">
                <button
                  type="button"
                  className={`footprint-stop${active ? " is-active" : ""}`}
                  aria-current={active ? "true" : undefined}
                  onClick={() => onSelectStop?.(stop)}
                >
                  <span className="footprint-stop__num" aria-hidden="true">
                    {String(stop.order).padStart(2, "0")}
                  </span>
                  <span className="footprint-stop__content">
                    <span className="footprint-stop__head">
                      <span className="footprint-stop__place">{stop.place?.name ?? ""}</span>
                      {uncertain ? (
                        <span className="footprint-stop__low">年份不可考</span>
                      ) : (
                        <span className="footprint-stop__year">公元 {stop.year}</span>
                      )}
                    </span>
                    <span className="footprint-stop__body">
                      {poemTitle ? (
                        <>
                          <span className="footprint-stop__poem">《{poemTitle}》</span>
                          {stop.line ? (
                            <span className="footprint-stop__quote">{stop.line}</span>
                          ) : null}
                        </>
                      ) : (
                        <span className="footprint-stop__poem footprint-stop__poem--none">
                          {stop.line ? <span>{stop.line}</span> : null}
                          <em>· 无诗</em>
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="footprint-stop__chev" aria-hidden="true">▸</span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <ol className="footprint-stops">
          {allPoems.map((p) => (
            <li key={p.poem_id} className="footprint-stops__item">
              <button
                type="button"
                className="footprint-stop footprint-stop--zero"
                onClick={() => onOpenPoem?.(p.poem_id)}
              >
                <span className="footprint-stop__content">
                  <span className="footprint-stop__body">
                    <span className="footprint-stop__poem">《{p.title}》</span>
                  </span>
                </span>
                <span className="footprint-stop__chev" aria-hidden="true">▸</span>
              </button>
            </li>
          ))}
        </ol>
      )}

      {hasDashed ? (
        <p className="footprint-panel__dashed" role="note">
          ⋯ 虚线：这一段之间还有一首诗，写作年份不可考。
        </p>
      ) : null}

      {otherPoems.length > 0 ? (
        <FootprintOtherPoems
          poems={otherPoems}
          open={otherOpen}
          onToggle={onToggleOther}
          onOpenPoem={onOpenPoem}
        />
      ) : null}
    </div>
  );
}

function FootprintPoemPage({ person, poem, stops = [], onBack, onSelectStop, onFocusSite }) {
  const lines = Array.isArray(poem.lines) ? poem.lines : [];
  const matchedIdx = stops.findIndex((s) => s.poem_id === poem.poem_id);
  const matchedStop = matchedIdx >= 0 ? stops[matchedIdx] : null;
  const prevStop = matchedIdx > 0 ? stops[matchedIdx - 1] : null;
  const nextStop = matchedIdx >= 0 && matchedIdx < stops.length - 1 ? stops[matchedIdx + 1] : null;

  // 年份取诗产物（诗目表是系年的唯一权威，SPEC 0005）；老产物没有时退回站点。
  const year = Number.isInteger(poem.writing_year)
    ? poem.writing_year
    : matchedStop && matchedStop.connects !== false && Number.isInteger(matchedStop.year)
      ? matchedStop.year
      : null;
  const yearCertainty = Number.isInteger(poem.writing_year)
    ? poem.year_certainty ?? null
    : matchedStop?.year_certainty ?? null;
  const placeObj = poem.writing_place ?? matchedStop?.place ?? null;
  const placeName = placeObj?.name ?? null;
  const placeCertainty = poem.place_certainty ?? matchedStop?.place_certainty ?? null;
  const modernLocation = poem.writing_place?.modern_location ?? null;
  const coord =
    Number.isFinite(placeObj?.lng) && Number.isFinite(placeObj?.lat)
      ? [placeObj.lng, placeObj.lat]
      : null;

  return (
    <article className="footprint-poem" data-poem-id={poem.poem_id} aria-label={`诗：${poem.title}`}>
      <div className="footprint-poem__topbar">
        <button type="button" className="footprint-poem__back" onClick={() => onBack?.()}>
          ← 诗单
        </button>
        {stops.length > 0 && matchedStop ? (
          <div className="footprint-poem__dots" aria-label="行旅站点进度">
            {stops.map((s) => {
              const isHere = matchedStop.order === s.order;
              return (
                <button
                  key={s.order}
                  type="button"
                  className={`footprint-poem__dot${isHere ? " is-active" : ""}`}
                  title={`第 ${s.order} 站：${s.place?.name ?? ""}`}
                  aria-label={`跳至第 ${s.order} 站${s.place?.name ? `：${s.place.name}` : ""}`}
                  aria-current={isHere ? "step" : undefined}
                  onClick={() => onSelectStop?.(s)}
                >
                  {s.order}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* 山水诵读明信片 */}
      <div className="footprint-poem__card">
        <p className="footprint-poem__identity">
          {person.dynasty_label ? <span>{person.dynasty_label} · </span> : null}
          <strong>{person.name}</strong>
          {person.lifespan ? <span className="footprint-poem__lifespan"> · {person.lifespan}</span> : null}
        </p>

        <h3 className="footprint-poem__title">{poem.title}</h3>

        <div className="footprint-poem__lines">
          {lines.map((line, i) => <p key={`${poem.poem_id}-${i}`}>{line}</p>)}
        </div>

        {/* 远山轻舟水墨暗纹 */}
        <svg
          className="footprint-poem__landscape"
          viewBox="0 0 360 84"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 64 Q55 24 115 48 T235 34 T360 52 L360 84 L0 84 Z"
            fill="rgba(145, 112, 78, 0.09)"
          />
          <path
            d="M0 72 Q90 42 170 60 T360 44 L360 84 L0 84 Z"
            fill="rgba(124, 61, 45, 0.08)"
          />
          <path
            d="M238 66 Q254 71 272 65 L266 70 L244 70 Z"
            fill="rgba(96, 72, 54, 0.28)"
          />
        </svg>
      </div>

      {/* 时空车票底栏 */}
      <div className="footprint-poem__ticket">
        <div className="footprint-poem__ticket-col">
          <small>写作时间</small>
          <strong>{poemYearLabel(year, yearCertainty)}</strong>
        </div>
        <div className="footprint-poem__ticket-divider" aria-hidden="true" />
        <div className="footprint-poem__ticket-col footprint-poem__ticket-col--wide">
          <small>写作地点</small>
          <strong>{poemPlaceLabel(placeName, placeCertainty)}</strong>
          {modernLocation ? <span>今{modernLocation}</span> : null}
        </div>
        {coord && onFocusSite ? (
          <button
            type="button"
            className="footprint-poem__locate"
            onClick={() => onFocusSite(coord)}
            aria-label={placeName ? `在地图上看地点：${placeName}` : "在地图上看地点"}
            title={placeName ? `在地图上看地点：${placeName}` : "在地图上看地点"}
          >
            <PinIcon />
            <span>看地图</span>
          </button>
        ) : null}
      </div>

      {stops.length > 1 && matchedStop ? (
        <div className="footprint-poem__nav">
          <button
            type="button"
            className="footprint-poem__nav-btn"
            disabled={!prevStop}
            onClick={() => prevStop && onSelectStop?.(prevStop)}
          >
            ◂ 上一站{prevStop?.place?.name ? ` · ${prevStop.place.name}` : ""}
          </button>
          <button
            type="button"
            className="footprint-poem__nav-btn"
            disabled={!nextStop}
            onClick={() => nextStop && onSelectStop?.(nextStop)}
          >
            下一站{nextStop?.place?.name ? ` · ${nextStop.place.name}` : ""} ▸
          </button>
        </div>
      ) : null}
    </article>
  );
}
