import { test } from "node:test";
import assert from "node:assert/strict";

import {
  VOYAGE_STORAGE_KEY,
  SUBJECT_TAGS,
  FORM_TAGS,
  THEME_TAGS,
  nextVoyageStatus,
  loadVoyageProgress,
  saveVoyageProgress,
  normalizeVoyageEntry,
  summarizeVoyage,
} from "../lib/voyage-progress.js";
import { getChronicleData } from "../lib/history-data.js";

test("nextVoyageStatus：在 none -> docked -> lit -> none 间循环，未知值兜底为 docked", () => {
  assert.equal(nextVoyageStatus("none"), "docked");
  assert.equal(nextVoyageStatus("docked"), "lit");
  assert.equal(nextVoyageStatus("lit"), "none");
  assert.equal(nextVoyageStatus(undefined), "docked");
  assert.equal(nextVoyageStatus("invalid"), "docked");
});

test("loadVoyageProgress / saveVoyageProgress：正常读写与异常容错", () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
  };

  assert.deepEqual(loadVoyageProgress(mockStorage), {});

  const ok = saveVoyageProgress({ s1: "docked", s2: "lit" }, mockStorage);
  assert.equal(ok, true);
  assert.equal(store.has(VOYAGE_STORAGE_KEY), true);
  assert.deepEqual(loadVoyageProgress(mockStorage), { s1: "docked", s2: "lit" });

  // 损坏 JSON 与非法状态过滤
  store.set(VOYAGE_STORAGE_KEY, "{bad-json");
  assert.deepEqual(loadVoyageProgress(mockStorage), {});

  store.set(VOYAGE_STORAGE_KEY, JSON.stringify({ s1: "lit", s2: "bogus" }));
  assert.deepEqual(loadVoyageProgress(mockStorage), { s1: "lit" });

  // 无 storage / SSR 环境安全降级
  assert.deepEqual(loadVoyageProgress(null), {});
  assert.equal(saveVoyageProgress({ s1: "lit" }, null), false);

  // storage 抛异常时安全降级
  const throwingStorage = {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("quota");
    },
  };
  assert.deepEqual(loadVoyageProgress(throwingStorage), {});
  assert.equal(saveVoyageProgress({ s1: "lit" }, throwingStorage), false);
});

test("normalizeVoyageEntry：标签只读数据里的 tags，不在前端按标题猜（ADR 0015）", () => {
  const story = {
    event: { id: "event_x", period: "唐" },
    story: {
      story_id: "story_x",
      narration_status: "recorded",
      tags: ["典故", "人物"],
      timeline: { year: 744 },
      child_story: { title: "某典故" },
    },
  };
  const normalized = normalizeVoyageEntry(story, 0);
  assert.equal(normalized.kind, "story");
  assert.equal(normalized.id, "story_x");
  assert.equal(normalized.narrationStatus, "recorded");
  assert.deepEqual(normalized.tags, ["allusion", "person"]);
  assert.equal(normalized.dynastyLabel, "唐");

  // 标题里带「王 / 子 / 帝」这类字样不再影响归属（旧关键词分诊的事故点）
  const decoy = {
    event: { id: "event_y" },
    story: {
      story_id: "story_y",
      tags: ["器物/发明"],
      timeline: { year: 105 },
      child_story: { title: "王的儿子和皇帝" },
    },
  };
  assert.deepEqual(normalizeVoyageEntry(decoy, 0).tags, ["artifact"]);

  // 词汇表之外的词直接丢弃，不会变成幽灵桶
  const unknown = {
    event: { id: "event_z" },
    story: {
      story_id: "story_z",
      tags: ["随便写的"],
      timeline: { year: 200 },
      child_story: { title: "x" },
    },
  };
  assert.deepEqual(normalizeVoyageEntry(unknown, 0).tags, []);
});

test("normalizeVoyageEntry：诗条目用 poem_id / 写作年 / 诗人名", () => {
  const poem = {
    poem_id: "poem_chun_xiao_meng_haoran",
    title: "春晓",
    author_id: "person_meng_haoran",
    author_name: "孟浩然",
    writing_year: 730,
    tags: ["诗文"],
  };
  const normalized = normalizeVoyageEntry(poem, 0);
  assert.equal(normalized.kind, "poem");
  assert.equal(normalized.id, "poem_chun_xiao_meng_haoran");
  assert.equal(normalized.poemId, "poem_chun_xiao_meng_haoran");
  assert.equal(normalized.personId, "person_meng_haoran");
  assert.equal(normalized.subtitle, "孟浩然");
  assert.equal(normalized.dynastyLabel, "唐");
  assert.deepEqual(normalized.tags, ["literature"]);

  // 未系年的诗：年份 null、朝代未知，列表里排在末尾
  const undated = { poem_id: "poem_x", title: "池上", author_name: "白居易", tags: ["诗文"] };
  const n2 = normalizeVoyageEntry(undated, 0);
  assert.equal(n2.year, null);
  assert.equal(n2.dynastyLabel, "未知朝代");
});

test("normalizeVoyageEntry：题材标签单独成 themes，不混进主题轴（ADR 0016 Amendment）", () => {
  const poem = {
    poem_id: "poem_song_yuan_er_shi_an_xi_wang_wei",
    title: "送元二使安西",
    author_id: "person_wang_wei",
    author_name: "王维",
    writing_year: 740,
    tags: ["诗文", "人物", "送别"],
  };
  const normalized = normalizeVoyageEntry(poem, 0);
  assert.deepEqual(normalized.tags, ["literature", "person"], "主题轴仍只认主题标签");
  assert.deepEqual(normalized.themes, ["farewell"], "题材是第二层，单独一列");

  // 题材可选：判不清就不写，空数组是合法状态，不是数据缺陷
  const withoutTheme = normalizeVoyageEntry(
    { poem_id: "poem_chun_xiao_meng_haoran", title: "春晓", tags: ["诗文"] },
    0,
  );
  assert.deepEqual(withoutTheme.themes, []);

  // 题材只允许出现在诗页上：故事即使被写了题材词，也不进题材轴
  const story = {
    story: { story_id: "s1", tags: ["人物", "送别"], timeline: { year: 744 }, child_story: { title: "x" } },
  };
  assert.deepEqual(normalizeVoyageEntry(story, 0).themes, []);
  assert.deepEqual(normalizeVoyageEntry(story, 0).tags, ["person"], "故事的 tags 也不被题材词污染");

  // 词汇表之外的题材词丢弃，不会变成幽灵桶
  const bogus = normalizeVoyageEntry(
    { poem_id: "poem_x", title: "y", tags: ["诗文", "悲秋"] },
    0,
  );
  assert.deepEqual(bogus.themes, []);
});

test("summarizeVoyage：题材行按诗聚合，十二栏常驻，故事不占题材桶", () => {
  const entries = [
    { poem_id: "p1", title: "赠汪伦", author_name: "李白", tags: ["诗文", "人物", "送别"] },
    { poem_id: "p2", title: "九月九日忆山东兄弟", author_name: "王维", tags: ["诗文", "思乡", "节日"] },
    { poem_id: "p3", title: "春晓", author_name: "孟浩然", tags: ["诗文"] },
    {
      story: {
        story_id: "s1",
        tags: ["人物", "送别"],
        timeline: { year: 744 },
        child_story: { title: "某故事" },
      },
    },
  ];
  const summary = summarizeVoyage(entries, { p1: "lit", p3: "docked" });

  assert.equal(summary.totalCount, 4, "分母仍是条目总数");
  assert.equal(summary.themes.length, THEME_TAGS.length, "题材行十二栏常驻，不随数据消失");
  const byKey = Object.fromEntries(summary.themes.map((t) => [t.key, t]));
  assert.equal(byKey.farewell.totalCount, 1, "只有诗进题材桶，故事即使写了题材词也不算");
  assert.equal(byKey.farewell.litCount, 1);
  assert.equal(byKey.homesick.totalCount, 1);
  assert.equal(byKey.festival.totalCount, 1);
  assert.equal(byKey.landscape.totalCount, 0, "没有题材的诗不进任何题材桶");
});

test("summarizeVoyage：标签计数可以重叠，「全部」才是分母", () => {
  const entries = [
    {
      story: {
        story_id: "s1",
        tags: ["典故", "人物"],
        timeline: { year: -551 },
        child_story: { title: "孔子" },
      },
    },
    {
      story: {
        story_id: "s2",
        tags: ["制度/战事"],
        timeline: { year: -356 },
        child_story: { title: "商鞅变法" },
      },
    },
    { poem_id: "p1", title: "春晓", author_name: "孟浩然", writing_year: 730, tags: ["诗文"] },
  ];
  const summary = summarizeVoyage(entries, { s1: "lit", p1: "docked" });

  assert.equal(summary.totalCount, 3, "分母是条目总数，不是标签计数之和");
  assert.equal(summary.litCount, 1);
  assert.equal(summary.dockedCount, 1);
  // 主题轴只有四栏（诗文是形式轴、典故是徽章，都不占栏，ADR 0016）
  assert.equal(summary.subjects.length, SUBJECT_TAGS.length);
  const byKey = Object.fromEntries(summary.subjects.map((t) => [t.key, t]));
  assert.equal(byKey.person.totalCount, 1);
  assert.equal(byKey.person.litCount, 1);
  assert.equal(byKey.institution.totalCount, 1);
  assert.equal(byKey.geography.totalCount, 0);
  assert.equal(byKey.artifact.totalCount, 0, "器物轴没有条目");

  // 形式轴按条目类型派生，两栏相加等于条目总数
  const forms = Object.fromEntries(summary.forms.map((f) => [f.key, f]));
  assert.equal(forms.poem.totalCount, 1);
  assert.equal(forms.poem.dockedCount, 1);
  assert.equal(forms.story.totalCount, 2);
  assert.equal(forms.story.litCount, 1);
});

test("normalizeVoyageEntry / summarizeVoyage：兼容 getChronicleData() 真实 { event, story } 结构，无未命名故事或未知朝代", async () => {
  const { entries } = await getChronicleData();
  assert.ok(entries.length > 0, "真实生成产物非空");

  const normalized = entries.map((entry, index) => normalizeVoyageEntry(entry, index));
  for (const item of normalized) {
    assert.match(item.id, /^story_/, `应提取真实 story_id，实际为 ${item.id}`);
    assert.notEqual(item.title, "未命名故事", `${item.id} 不应退化为未命名故事`);
    assert.notEqual(item.dynastyLabel, "未知朝代", `${item.id} 不应退化为未知朝代`);
    assert.ok(item.tags.length > 0, `${item.id} 应带至少一个星槎标签`);
    assert.ok(
      item.tags.every((key) => SUBJECT_TAGS.some((t) => t.key === key) || key === "literature" || key === "allusion"),
      `${item.id} 的标签必须都在词汇表里，实际 ${item.tags.join(",")}`,
    );
  }

  const xiangYu = normalized.find((item) => item.id === "story_000_xiang_yu_wujiang");
  assert.ok(xiangYu, "包含项羽乌江自刎");
  assert.equal(xiangYu.title, "项羽乌江自刎");
  assert.equal(xiangYu.dynastyLabel, "楚汉");

  const caoCao = normalized.find((item) => item.id === "story_004_zhu_jiu_lun_ying_xiong");
  assert.ok(caoCao, "包含曹操煮酒论英雄（原 period 为东汉末（建安四年））");
  assert.equal(caoCao.dynastyLabel, "东汉", "细分建安纪年归并入东汉主朝代");

  const wangRong = normalized.find((item) => item.title.includes("王戎"));
  assert.ok(wangRong, "包含王戎道边苦李（245 年，原 period 为三国至西晋）");
  assert.equal(wangRong.dynastyLabel, "三国", "按故事发生年份归入三国主朝代");

  const zuTi = normalized.find((item) => item.title.includes("祖逖"));
  assert.ok(zuTi, "包含祖逖闻鸡起舞（313 年，原 period 为西晋末至东晋初）");
  assert.equal(zuTi.dynastyLabel, "西晋", "按故事发生年份归入西晋主朝代");

  const summary = summarizeVoyage(entries, {
    story_000_xiang_yu_wujiang: "lit",
  });
  assert.equal(summary.totalCount, entries.length);
  assert.equal(summary.litCount, 1);
  assert.ok(
    !summary.dynasties.some((d) => d.label === "未知朝代"),
    "真实数据不应出现「未知朝代」分桶",
  );
  const canonicalOrder = [
    "上古", "夏", "商", "西周", "春秋", "战国", "秦", "楚汉", "西汉", "东汉",
    "三国", "西晋", "东晋", "南北朝", "隋", "唐", "五代十国",
    "北宋", "南宋", "元", "明", "清", "中华民国",
  ];
  const actualLabels = summary.dynasties.map((d) => d.label);
  const indices = actualLabels.map((label) => canonicalOrder.indexOf(label));
  assert.ok(
    indices.every((idx) => idx >= 0),
    `长河里程所有分桶均属于规范主朝代闭集（无括号纪年或跨期碎片桶），实际：${actualLabels.join("、")}`,
  );
  assert.deepEqual(
    [...indices].sort((a, b) => a - b),
    indices,
    "长河里程严格按历史朝代先后升序排列且无重复分桶",
  );
  for (const expected of ["楚汉", "东汉", "三国", "西晋", "东晋", "南北朝"]) {
    assert.ok(actualLabels.includes(expected), `长河里程包含已录故事覆盖的「${expected}」`);
  }
  const chuHan = summary.dynasties.find((d) => d.label === "楚汉");
  assert.ok(chuHan, "长河里程包含楚汉");
  assert.equal(chuHan.litCount, 1);
});

test("summarizeVoyage：-2697..-2071 故事归入「上古」并排在「夏」之前（ADR 0018）", () => {
  const preEntries = [
    {
      event: { id: "event_huangdi", period: "五帝传说时代" },
      story: {
        story_id: "story_huangdi",
        tags: ["人物"],
        timeline: { year: -2697 },
        child_story: { title: "黄帝战蚩尤" },
      },
    },
    {
      event: { id: "event_dayu", period: "夏" },
      story: {
        story_id: "story_dayu",
        tags: ["山河/都城"],
        timeline: { year: -2070 },
        child_story: { title: "大禹治水" },
      },
    },
  ];
  const n0 = normalizeVoyageEntry(preEntries[0], 0);
  assert.equal(n0.dynastyKey, "shanggu");
  assert.equal(n0.dynastyLabel, "上古");

  const summary = summarizeVoyage(preEntries, { story_huangdi: "lit" });
  assert.deepEqual(
    summary.dynasties.map((d) => d.label),
    ["上古", "夏"],
  );
  assert.equal(summary.dynasties[0].litCount, 1);
});
