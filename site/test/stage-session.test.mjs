import test from "node:test";
import assert from "node:assert/strict";

import {
  honestPoetAge,
  honestPoemYearLabel,
  honestPoemPlaceLabel,
  lookupPoem,
} from "../lib/poem-format.js";
import { createStageSession } from "../lib/stage-session.js";

// ── 测试夹具（纯内存，零 JSDOM / 零 esbuild）────────────────────────

const STORY_A = {
  event: { title: "项羽乌江自刎" },
  story: { story_id: "story_000_xiang_yu_wujiang", timeline: { year: -202 } },
};

const STORY_B = {
  event: { title: "管宁割席" },
  story: { story_id: "story_009_guan_ning_ge_xi", timeline: { year: 190 } },
};

const STORY_OUT_OF_RANGE = {
  event: { title: "大禹治水" },
  story: { story_id: "story_999_dayu", timeline: { year: -2100 } },
};

const POEM_1 = {
  poem_id: "poem_emei_li_bai",
  title: "峨眉山月歌",
  writing_year: 724,
  year_certainty: "high",
  writing_place: { name: "渝州", modern_location: "重庆市", lng: 106.55, lat: 29.56 },
  place_certainty: "high",
};

const POEM_2 = {
  poem_id: "poem_baidi_li_bai",
  title: "早发白帝城",
  writing_year: 759,
  year_certainty: "high",
  writing_place: { name: "白帝城", modern_location: "重庆市奉节县", lng: 109.57, lat: 31.04 },
  place_certainty: "high",
};

const POEM_OFF_ROUTE = {
  poem_id: "poem_jing_ye_si_li_bai",
  title: "静夜思",
  writing_year: 726,
  year_certainty: "low",
  writing_place: { name: "扬州", modern_location: "江苏省扬州市", lng: 119.41, lat: 32.39 },
  place_certainty: "low",
};

const POEM_ZERO = {
  poem_id: "poem_you_zi_yin_meng_jiao",
  title: "游子吟",
  writing_year: 800,
  year_certainty: "medium",
};

const POEMS_BY_ID = new Map([
  [POEM_1.poem_id, POEM_1],
  [POEM_2.poem_id, POEM_2],
  [POEM_OFF_ROUTE.poem_id, POEM_OFF_ROUTE],
  [POEM_ZERO.poem_id, POEM_ZERO],
]);

const LI_BAI = {
  person_id: "person_li_bai",
  name: "李白",
  lifespan: "701-762",
  has_footprint: true,
  poem_ids: [POEM_1.poem_id, POEM_OFF_ROUTE.poem_id, POEM_2.poem_id],
  stops: [
    {
      order: 1,
      year: 724,
      year_certainty: "high",
      connects: true,
      kind: "poem",
      poem_id: POEM_1.poem_id,
      place: { name: "渝州", lng: 106.55, lat: 29.56 },
    },
    {
      order: 2,
      year: 730,
      year_certainty: "high",
      connects: true,
      kind: "narrative",
      line: "安陆隐居",
      place: { name: "安陆", lng: 113.69, lat: 31.26 },
    },
    {
      order: 3,
      year: 759,
      year_certainty: "high",
      connects: true,
      kind: "poem",
      poem_id: POEM_2.poem_id,
      place: { name: "白帝城", lng: 109.57, lat: 31.04 },
    },
  ],
};

const LOW_CERTAINTY_POET = {
  person_id: "person_low",
  name: "王维",
  has_footprint: true,
  poem_ids: [],
  stops: [
    {
      order: 1,
      year: 735,
      year_certainty: "low",
      connects: false,
      kind: "narrative",
      line: "年份待考",
      place: { name: "长安", lng: 108.94, lat: 34.26 },
    },
  ],
};

const ZERO_STOP_POET = {
  person_id: "person_meng_jiao",
  name: "孟郊",
  has_footprint: false,
  poem_ids: [POEM_ZERO.poem_id],
  stops: [],
};

const MOCK_INDEX = {
  dynasties: [
    {
      key: "zhanguo",
      title: "战国",
      from: -403,
      to: -221,
      phases: [
        { key: "p1", from: -403, to: -301 },
        { key: "p2", from: -300, to: -221 },
      ],
    },
    {
      key: "sanguo",
      title: "三国",
      from: 220,
      to: 280,
      phases: [
        { key: "p1", from: 220, to: 240 },
        { key: "p2", from: 241, to: 280 },
      ],
    },
  ],
};

function makeCatalog() {
  return {
    entries: [STORY_B, STORY_A], // intentionally unsorted
    people: [LI_BAI, LOW_CERTAINTY_POET, ZERO_STOP_POET],
    poemsById: POEMS_BY_ID,
  };
}

// ── poem-format.js ─────────────────────────────────────────────────

test("poem-format: honestPoetAge / honestPoemYearLabel / honestPoemPlaceLabel / lookupPoem", () => {
  assert.equal(honestPoetAge("701-762", 724, "high"), "23 岁");
  assert.equal(honestPoetAge("701-762", 701, "high"), "出生");
  assert.equal(honestPoetAge("701-762", 724, "medium"), "约 23 岁");
  assert.equal(honestPoetAge("701-762", 724, "low"), null);
  assert.equal(honestPoetAge("约701-762", 724, "high"), null);
  assert.equal(honestPoetAge("701-762", 700, "high"), null);

  assert.equal(honestPoemYearLabel(727, "high"), "公元 727 年");
  assert.equal(honestPoemYearLabel(727, "medium"), "约 727 年");
  assert.equal(honestPoemYearLabel(727, "low"), "约 727 年（据作者活动期推定）");
  assert.equal(honestPoemYearLabel(null, "high"), "年份待考");

  assert.equal(honestPoemPlaceLabel("江夏", "high"), "江夏");
  assert.equal(honestPoemPlaceLabel("扬州", "low"), "大致扬州");
  assert.equal(honestPoemPlaceLabel("", "high"), "地点待考");

  assert.equal(lookupPoem(POEMS_BY_ID, POEM_1.poem_id), POEM_1);
  assert.equal(lookupPoem({ p1: POEM_1 }, "p1"), POEM_1);
  assert.equal(lookupPoem(null, "p1"), null);
  assert.equal(lookupPoem(POEMS_BY_ID, null), null);
});

// ── stage-session.js ───────────────────────────────────────────────

test("默认探索态与 initial 水合、目录排序及快照引用稳定", () => {
  const s = createStageSession(makeCatalog(), {
    initial: { selectedYear: 245, drawerOpen: true, drawerTab: "events", enabledKinds: ["wall"], phaseInfoOpen: true },
  });
  const snap1 = s.getSnapshot();
  assert.equal(snap1.mode, "explore");
  assert.equal(snap1.selectedYear, 245);
  assert.equal(snap1.drawerOpen, true);
  assert.equal(snap1.drawerTab, "events");
  assert.deepEqual(snap1.enabledKinds, ["wall"]);
  assert.equal(snap1.phaseInfoOpen, true);
  assert.equal(snap1.app.title, "时空探索 · 自由漫游");
  assert.equal(snap1.app.chronicleEntries[0].story.story_id, STORY_A.story.story_id);
  assert.equal(snap1.player, null);
  assert.equal(snap1.drawer.footprint, null);
  assert.equal(s.getSnapshot(), snap1, "未变更时 getSnapshot 返回同一引用");
  assert.equal(s.setYear(245), false, "同值 no-op 返回 false");
  assert.equal(s.getSnapshot(), snap1);
});

test("首次离开探索现场捕获（含 phaseInfoOpen）、跨态切换不覆盖、退出统一恢复与 ackEffect 幂等", () => {
  let notified = 0;
  const s = createStageSession(makeCatalog(), {
    initial: { selectedYear: 199, drawerOpen: true, drawerTab: "events", enabledKinds: ["canal"], phaseInfoOpen: true },
  });
  s.subscribe(() => { notified += 1; });

  const unregister = s.registerExploreReader(() => ({
    camera: { center: [114, 30], zoom: 5 },
    listScrollTop: 180,
  }));

  // 1. 探索 -> 故事A
  assert.equal(s.enterStory(STORY_A.story.story_id), true);
  assert.equal(s.getSnapshot().mode, "story");
  assert.equal(s.getSnapshot().phaseInfoOpen, false);
  assert.equal(s.getSnapshot().timeline.locked, true);
  assert.match(s.getSnapshot().timeline.ariaValueText, /故事发生的时间，已锁定/);

  // 2. 故事A -> 故事B -> 足迹（不覆盖首次保存的探索现场）
  assert.equal(s.enterStory(STORY_B.story.story_id), true);
  assert.equal(s.enterFootprint(LI_BAI.person_id), true);
  assert.equal(s.getSnapshot().mode, "footprint");
  assert.equal(s.getSnapshot().app.activeStory, null, "三态严格互斥");
  assert.equal(s.getSnapshot().app.activePerson.person_id, LI_BAI.person_id);

  // 3. 退出统一恢复首次探索现场（含 phaseInfoOpen / camera / scroll）
  assert.equal(s.exitToExplore(), true);
  const restored = s.getSnapshot();
  assert.equal(restored.mode, "explore");
  assert.equal(restored.selectedYear, 199);
  assert.equal(restored.drawerOpen, true);
  assert.equal(restored.drawerTab, "events");
  assert.deepEqual(restored.enabledKinds, ["canal"]);
  assert.equal(restored.phaseInfoOpen, true);
  assert.deepEqual(restored.effects.restoreCamera?.camera, { center: [114, 30], zoom: 5 });
  assert.equal(restored.effects.restoreScroll?.scrollTop, 180);

  // 4. ackEffect 幂等且忽略过期 id
  const camId = restored.effects.restoreCamera.id;
  const scrollId = restored.effects.restoreScroll.id;
  assert.equal(s.ackEffect("restoreCamera", camId + 99), false);
  assert.equal(s.ackEffect("restoreCamera", camId), true);
  assert.equal(s.getSnapshot().effects.restoreCamera, null);
  assert.equal(s.ackEffect("restoreCamera", camId), false);
  assert.equal(s.ackEffect("restoreScroll", scrollId), true);
  assert.equal(s.getSnapshot().effects.restoreScroll, null);
  assert.ok(notified > 0);
  unregister();
});

test("退出时若原探索抽屉收起，不生成 restoreScroll 令牌", () => {
  const s = createStageSession(makeCatalog(), {
    initial: { selectedYear: 220, drawerOpen: false },
  });
  s.enterStory(STORY_A.story.story_id, { camera: { center: [110, 32], zoom: 4 }, listScrollTop: 120 });
  s.exitToExplore();
  assert.equal(s.getSnapshot().drawerOpen, false);
  assert.ok(s.getSnapshot().effects.restoreCamera);
  assert.equal(s.getSnapshot().effects.restoreScroll, null, "抽屉收起时不得生成悬空滚动令牌");
});

test("换人首帧同步派生：从锁年诗人切到零站诗人/低信首站诗人立即解锁无残留", () => {
  const s = createStageSession(makeCatalog(), { initial: { selectedYear: 220 } });

  s.enterFootprint(LI_BAI.person_id);
  assert.equal(s.getSnapshot().timeline.locked, true);
  assert.equal(s.getSnapshot().timeline.displayYear, 724);
  assert.match(s.getSnapshot().timeline.ariaValueText, /这一站的时间，已锁定/);
  assert.equal(s.getSnapshot().effects.fitTrajectory?.places.length, 3);
  assert.ok(s.getSnapshot().player);

  // 切到零站诗人：同一同步调用立即解锁、清 player、清 fitTrajectory
  s.enterFootprint(ZERO_STOP_POET.person_id);
  assert.equal(s.getSnapshot().timeline.locked, false);
  assert.equal(s.getSnapshot().timeline.lockReason, null);
  assert.equal(s.getSnapshot().player, null);
  assert.equal(s.getSnapshot().effects.fitTrajectory, null);
  assert.equal(s.getSnapshot().drawer.footprint.hasRoute, false);
  assert.equal(s.getSnapshot().drawer.footprint.displayPoem.poem_id, POEM_ZERO.poem_id);

  // 再切到低信首站诗人：不锁年、不改年，但发出 fitTrajectory
  s.enterFootprint(LOW_CERTAINTY_POET.person_id);
  assert.equal(s.getSnapshot().timeline.locked, false);
  assert.equal(s.getSnapshot().selectedYear, 724);
  assert.equal(s.getSnapshot().effects.fitTrajectory?.personId, LOW_CERTAINTY_POET.person_id);
  assert.equal(s.getSnapshot().player?.canPlay, false, "单站不可播放");
});

test("星槎 openPoemFromJournal：首次离开保存探索现场，命中站锁年，集外诗与零站诗语义准确", () => {
  const s = createStageSession(makeCatalog(), {
    initial: { selectedYear: 180, drawerOpen: false, phaseInfoOpen: true },
  });
  s.registerExploreReader(() => ({ camera: { center: [108, 34], zoom: 4 }, listScrollTop: 0 }));

  // 1. 零站诗：保留探索现场，不改年、不锁年
  s.openPoemFromJournal({ personId: ZERO_STOP_POET.person_id, poemId: POEM_ZERO.poem_id });
  assert.equal(s.getSnapshot().mode, "footprint");
  assert.equal(s.getSnapshot().selectedYear, 180);
  assert.equal(s.getSnapshot().timeline.locked, false);
  assert.equal(s.getSnapshot().drawer.footprint.poemId, POEM_ZERO.poem_id);

  // 2. 退出恢复探索现场（修复旧版清零 savedExploreState 缺陷）
  s.exitToExplore();
  assert.equal(s.getSnapshot().selectedYear, 180);
  assert.equal(s.getSnapshot().phaseInfoOpen, true);
  assert.deepEqual(s.getSnapshot().effects.restoreCamera?.camera, { center: [108, 34], zoom: 4 });

  // 3. 命中站点诗：直达该站并锁年
  s.openPoemFromJournal({ personId: LI_BAI.person_id, poemId: POEM_2.poem_id });
  assert.equal(s.getSnapshot().drawer.footprint.activeOrder, 3);
  assert.equal(s.getSnapshot().drawer.footprint.poemId, null);
  assert.equal(s.getSnapshot().selectedYear, 759);
  assert.equal(s.getSnapshot().timeline.locked, true);

  // 4. 同诗人集外诗：保持当前站与年份不变，标记 isOtherPoemOpen
  s.openPoemFromJournal({ personId: LI_BAI.person_id, poemId: POEM_OFF_ROUTE.poem_id });
  assert.equal(s.getSnapshot().drawer.footprint.activeOrder, 3);
  assert.equal(s.getSnapshot().selectedYear, 759);
  assert.equal(s.getSnapshot().drawer.footprint.isOtherPoemOpen, true);
});

test("otherPoemsOpen 生命周期：同诗人跨站/切诗/收放抽屉保持，换人/进故事/退出复位", () => {
  const s = createStageSession(makeCatalog());
  s.enterFootprint(LI_BAI.person_id);
  assert.equal(s.getSnapshot().drawer.footprint.otherPoemsOpen, false);

  s.toggleOtherPoems();
  assert.equal(s.getSnapshot().drawer.footprint.otherPoemsOpen, true);

  s.selectStop(2);
  s.openPoem(POEM_OFF_ROUTE.poem_id);
  s.toggleDrawer();
  s.toggleDrawer();
  s.closePoem();
  assert.equal(s.getSnapshot().drawer.footprint.otherPoemsOpen, true, "同诗人会话内保持展开");

  s.enterFootprint(ZERO_STOP_POET.person_id);
  assert.equal(s.getSnapshot().drawer.footprint.otherPoemsOpen, false, "换人复位");

  s.toggleOtherPoems();
  s.enterStory(STORY_A.story.story_id);
  s.enterFootprint(ZERO_STOP_POET.person_id);
  assert.equal(s.getSnapshot().drawer.footprint.otherPoemsOpen, false, "切故事复位");

  s.toggleOtherPoems();
  s.exitToExplore();
  s.enterFootprint(ZERO_STOP_POET.person_id);
  assert.equal(s.getSnapshot().drawer.footprint.otherPoemsOpen, false, "退出复位");
});

test("播放机状态机：自动步进、末站停播、末站重播回首站、手动操作中断播放", () => {
  const s = createStageSession(makeCatalog());
  s.enterFootprint(LI_BAI.person_id);

  assert.equal(s.togglePlay(), true);
  assert.equal(s.getSnapshot().player.playing, true);

  s.tickAutoPlay();
  assert.equal(s.getSnapshot().player.activeOrder, 2);
  assert.equal(s.getSnapshot().player.playing, true);

  // 手动选站中断播放
  s.selectStop(3);
  assert.equal(s.getSnapshot().player.playing, false);
  assert.equal(s.getSnapshot().player.activeOrder, 3);

  // 末站按播放：自动回到首站并开播
  assert.equal(s.togglePlay(), true);
  assert.equal(s.getSnapshot().player.activeOrder, 1);
  assert.equal(s.getSnapshot().selectedYear, 724);
  assert.equal(s.getSnapshot().player.playing, true);

  // 推至末站后下一次 tick 停播
  s.tickAutoPlay(); // -> 2
  s.tickAutoPlay(); // -> 3
  assert.equal(s.getSnapshot().player.activeOrder, 3);
  s.tickAutoPlay(); // -> stop
  assert.equal(s.getSnapshot().player.playing, false);

  // 手动开诗与步进均中断播放
  s.togglePlay();
  s.openPoem(POEM_OFF_ROUTE.poem_id);
  assert.equal(s.getSnapshot().player.playing, false);
  s.togglePlay();
  s.stepStop(-1);
  assert.equal(s.getSnapshot().player.playing, false);
});

test("handleEscape 逐层逃逸优先级：抽屉开且有显式诗页先关诗页，否则退出恢复探索", () => {
  const s = createStageSession(makeCatalog(), { initial: { selectedYear: 220 } });
  s.enterFootprint(LI_BAI.person_id);
  s.openPoem(POEM_OFF_ROUTE.poem_id);

  // 抽屉开 + 显式诗页 -> 先关诗页
  assert.equal(s.handleEscape(), true);
  assert.equal(s.getSnapshot().mode, "footprint");
  assert.equal(s.getSnapshot().drawer.footprint.poemId, null);

  // 抽屉收起 + 显式诗页 -> 直接退出
  s.openPoem(POEM_OFF_ROUTE.poem_id);
  s.setDrawerOpen(false);
  assert.equal(s.handleEscape(), true);
  assert.equal(s.getSnapshot().mode, "explore");
  assert.equal(s.getSnapshot().selectedYear, 220);
});

test("时间轴锁定、先秦阶段步进与未钳制故事年份读屏文案", () => {
  const s = createStageSession(
    { entries: [STORY_OUT_OF_RANGE], people: [LI_BAI], poemsById: POEMS_BY_ID },
    { initial: { selectedYear: -403 } },
  );

  // 探索态可跨先秦阶段向左步进至春秋 (-770)
  assert.equal(s.stepPhase(-1, MOCK_INDEX), true);
  assert.equal(s.getSnapshot().selectedYear, -770);

  // 故事态展示真实未钳制年份并锁定
  s.enterStory(STORY_OUT_OF_RANGE.story.story_id);
  assert.equal(s.getSnapshot().timeline.displayYear, -2100);
  assert.equal(s.getSnapshot().timeline.locked, true);
  assert.equal(s.getSnapshot().timeline.ariaValueText, "前2100（故事发生的时间，已锁定）");
  assert.equal(s.setYear(220), false);
  assert.equal(s.stepPhase(1, MOCK_INDEX), false);
});
