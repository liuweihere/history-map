"use client";

import React, { useState } from "react";

import { StoryMindMap } from "./story-mind-map";
import {
  formatYear,
} from "../lib/jiangshan-time";
import {
  milestoneSourceKey,
  milestoneSiteCoordinate,
  bridgeStoryIds,
} from "../lib/jiangshan-data.js";

/**
 * 统一地图舞台右侧「故事与事件」（原 PLAN.md §7A 契约 1/4/5/7、V3 §2；PLAN 已删，见 ADR 0012）。
 *
 * - 默认收起，入口「故事与事件」；展开后「历史故事 / 历史事件」，默认故事；
 * - 仅列当前导航朝代；同年多故事按 story_id 独立显示；年份不在任何导航朝代
 *   或范围外的故事保留在「全部故事目录」入口；
 * - 历史事件：点击条目只选年并显示简短说明（不移动地图）；仅有可信坐标时显示
 *   独立「在地图上看地点」按钮；仅 approved 桥接显示「查看故事」；
 * - 打开故事（activeStory）：正文替换列表，保留讲述流程、亲子问题、经典语句、
 *   讲述状态、来源与不确定性；仅有可信地点时提供「📍 在地图上看故事地点」。
 *
 * @param {boolean} open
 * @param {function} onToggle
 * @param {string} tab  "stories" | "events"
 * @param {function} onTabChange
 * @param {object|null} dynasty
 * @param {array} dynastyStories  当前朝代故事 [{event,story}]
 * @param {array} allStories  全部故事（目录入口）
 * @param {array} dynastyMilestones
 * @param {number} selectedYear
 * @param {object|null} bridge  审定桥接表
 * @param {function} onSelectStory  (storyId) => void
 * @param {function} onSelectYear  (year) => void
 * @param {function|null} onFocusSite  (coord) => void  仅独立定位按钮调用
 * @param {object|null} bodyRef  正文滚动容器 ref（往返恢复滚动位置）
 * @param {object|null} activeStory  打开的故事条目
 * @param {function|null} onExitStory
 * @param {{tone,text}|null} storyMapStatus  故事参考地图说明
 * @param {function|null} onLocateStory  有可信地点时的显式定位
 * @param {object|null} footprintPerson  足迹态人物产物（非空 = 足迹态，抽屉只列诗单/诗页）
 * @param {Map|object|null} footprintPoemsById  诗产物按 id 查表
 * @param {number|null} footprintActiveOrder  当前选中站 order
 * @param {string|null} footprintPoemId  当前打开的诗 id（非空 = 诗页）
 * @param {function|null} onSelectFootprintStop  (stop) => void  点诗单行选站
 * @param {function|null} onOpenFootprintPoem  (poemId) => void
 * @param {function|null} onCloseFootprintPoem  () => void  诗页返回诗单
 * @param {function|null} onExitFootprint  () => void  诗单头部 ✕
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
  const tabs = [
    { key: "stories", label: "历史故事" },
    { key: "events", label: "历史事件" },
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

  return (
    <aside className={`exploration-drawer${open ? " is-open" : ""}${reading ? " is-reading" : ""}`} aria-label={footprintMode ? "诗人足迹" : "故事与事件"}>
      <div className="exploration-drawer__head">
        <button
          type="button"
          className="exploration-drawer__toggle"
          onClick={onToggle}
          title={open ? (footprintMode ? "收起「诗人足迹」" : "收起「故事与事件」") : (footprintMode ? "展开「诗人足迹」" : "展开「故事与事件」")}
          aria-label={open ? (footprintMode ? "收起诗人足迹" : "收起故事与事件") : (footprintMode ? "展开诗人足迹" : "展开故事与事件")}
          aria-expanded={open}
        >
          {open ? "▸" : "◂"}
        </button>
        {open && !reading && !footprintMode ? (
          <div className="exploration-drawer__tabs" role="tablist">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                className={`exploration-drawer__tab${tab === t.key ? " is-active" : ""}`}
                onClick={() => onTabChange(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="exploration-drawer__collapsed-label">
            {footprintMode
              ? `${footprintPerson.name} · 足迹`
              : reading
                ? "正在阅读故事"
                : `故事与事件${dynasty ? ` · ${dynasty.title}` : ""}`}
          </span>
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
      {sortStories(stories).map(({ story, event }) => (
        <li key={story.story_id} className="exploration-story-list__item">
          <button
            type="button"
            className="exploration-story-list__btn"
            data-story-id={story.story_id}
            onClick={() => onSelectStory(story.story_id)}
          >
            <span className="exploration-story-list__year">{formatYear(story.timeline.year)}</span>
            <span className="exploration-story-list__title">{event.title}</span>
          </button>
        </li>
      ))}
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
            📍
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
        return (
          <li
            key={rowKey}
            className={`exploration-event-list__item${isCurrent ? " is-current" : ""}`}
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
              <span className="exploration-event-list__year">{formatYear(p.year)}</span>
              <span className="exploration-event-list__headline">{p.headline ?? "（无标题）"}</span>
              <span className="exploration-event-list__hint">
                {coord ? "有可信坐标" : "无坐标 · 仅显示文字"}
              </span>
            </button>
            {picked === rowKey ? (
              <div className="exploration-event-detail" role="status">
                {formatYear(p.year)}年 · {p.headline ?? "（无标题）"}
                {p.site ? `｜地点：${p.site}` : "｜地点：未记录"}
              </div>
            ) : null}
            {coord || linked.length > 0 ? (
              <div className="exploration-event-list__links">
                {coord ? (
                  <button
                    type="button"
                    className="exploration-event-list__locate"
                    onClick={() => onFocusSite?.(coord)}
                    aria-label="在地图上看地点"
                    title="在地图上看地点"
                  >
                    📍
                  </button>
                ) : null}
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

// ═════════════ 足迹态：诗单 / 诗页（spec §4.5）═════════════

function lookupPoem(poemsById, id) {
  if (!id) return null;
  if (poemsById instanceof Map) return poemsById.get(id) ?? null;
  return poemsById?.[id] ?? null;
}

function FootprintIdentity({ person, onExit }) {
  const meta = [person.lifespan, person.dynasty_label].filter(Boolean).join(" · ");
  return (
    <div className="footprint-head">
      <p className="footprint-head__line">
        <strong>{person.name}</strong>
        {meta ? <span> · {meta}</span> : null}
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
  );
}

// 仅年份可考（非 low）且为整数时才显示「其他诗」年份前缀（ADR 0002 / spec §10.7）。
function defensiblePoemYear(poem) {
  return poem?.year_certainty !== "low" && Number.isInteger(poem?.writing_year)
    ? poem.writing_year
    : null;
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
  onSelectStop, onOpenPoem, onClosePoem, onExit,
}) {
  const poem = lookupPoem(poemsById, poemId);
  if (poem) {
    return <FootprintPoemPage person={person} poem={poem} onBack={onClosePoem} />;
  }

  const stops = Array.isArray(person.stops) ? person.stops : [];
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

  return (
    <div className="footprint-panel">
      <FootprintIdentity person={person} onExit={onExit} />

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
            return (
              <li key={stop.order} className="footprint-stops__item">
                <button
                  type="button"
                  className={`footprint-stop${active ? " is-active" : ""}`}
                  aria-current={active ? "true" : undefined}
                  onClick={() => onSelectStop?.(stop)}
                >
                  <span className="footprint-stop__head">
                    <span className="footprint-stop__year">
                      {Number.isInteger(stop.year) ? stop.year : "年份不可考"}
                    </span>
                    <span className="footprint-stop__place">{stop.place?.name ?? ""}</span>
                    {stop.connects === false ? (
                      <span className="footprint-stop__low">年份不可考</span>
                    ) : null}
                  </span>
                  <span className="footprint-stop__body">
                    {poemTitle ? (
                      <span className="footprint-stop__poem">{poemTitle}</span>
                    ) : (
                      <span className="footprint-stop__poem footprint-stop__poem--none">
                        {stop.line ? <span>{stop.line}</span> : null}
                        <em>· 无诗</em>
                      </span>
                    )}
                  </span>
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
                className="footprint-stop"
                onClick={() => onOpenPoem?.(p.poem_id)}
              >
                <span className="footprint-stop__body">
                  <span className="footprint-stop__poem">{p.title}</span>
                </span>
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

function FootprintPoemPage({ person, poem, onBack }) {
  const lines = Array.isArray(poem.lines) ? poem.lines : [];
  const meta = [person.lifespan, person.dynasty_label].filter(Boolean).join(" · ");
  return (
    <article className="footprint-poem" data-poem-id={poem.poem_id} aria-label={`诗：${poem.title}`}>
      <button type="button" className="footprint-poem__back" onClick={() => onBack?.()}>
        ← 诗单
      </button>
      <p className="footprint-poem__identity">
        <strong>{person.name}</strong>
        {meta ? <span> · {meta}</span> : null}
      </p>
      <h3 className="footprint-poem__title">{poem.title}</h3>
      <div className="footprint-poem__lines">
        {lines.map((line, i) => <p key={`${poem.poem_id}-${i}`}>{line}</p>)}
      </div>
    </article>
  );
}
