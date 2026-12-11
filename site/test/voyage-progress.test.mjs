import { test } from "node:test";
import assert from "node:assert/strict";

import {
  VOYAGE_STORAGE_KEY,
  CONSTELLATION_THEMES,
  nextVoyageStatus,
  loadVoyageProgress,
  saveVoyageProgress,
  normalizeVoyageEntry,
  inferConstellationTheme,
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

test("inferConstellationTheme：优先读取 tags，其次标题/摘要关键词，最后按 index 均分兜底", () => {
  assert.equal(inferConstellationTheme({ tags: ["artifact"], title: "人物传记" }, 0), "artifact");
  assert.equal(inferConstellationTheme({ title: "张骞出使西域" }, 0), "person");
  assert.equal(inferConstellationTheme({ title: "大运河开凿" }, 0), "geography");
  assert.equal(inferConstellationTheme({ title: "蔡伦造纸" }, 0), "artifact");
  assert.equal(inferConstellationTheme({ title: "商鞅变法" }, 0), "institution");
  assert.equal(inferConstellationTheme({ title: "唐诗三百首" }, 0), "literature");

  // 无匹配时按 index 均分到 5 个星宿
  const fallback = [0, 1, 2, 3, 4].map((i) =>
    inferConstellationTheme({ title: "示例条目" }, i),
  );
  assert.deepEqual(
    fallback,
    CONSTELLATION_THEMES.map((t) => t.key),
  );
});

test("summarizeVoyage：正确汇总总数、泊岸/点亮数、朝代里程与五维星宿", () => {
  const entries = [
    { id: "s1", title: "孔子周游列国", dynastyKey: "chunqiu", dynastyLabel: "春秋" },
    { id: "s2", title: "商鞅变法", dynastyKey: "zhanguo", dynastyLabel: "战国" },
    { id: "s3", title: "都江堰修建", dynastyKey: "zhanguo", dynastyLabel: "战国", tags: ["geography"] },
  ];
  const progress = { s1: "lit", s2: "docked" };

  const summary = summarizeVoyage(entries, progress);
  assert.equal(summary.totalCount, 3);
  assert.equal(summary.litCount, 1);
  assert.equal(summary.dockedCount, 1);

  assert.equal(summary.dynasties.length, 2);
  assert.deepEqual(
    summary.dynasties.map((d) => ({
      key: d.key,
      total: d.totalCount,
      docked: d.dockedCount,
      lit: d.litCount,
    })),
    [
      { key: "chunqiu", total: 1, docked: 0, lit: 1 },
      { key: "zhanguo", total: 2, docked: 1, lit: 0 },
    ],
  );

  assert.equal(summary.themes.length, 5);
  const personTheme = summary.themes.find((t) => t.key === "person");
  const geoTheme = summary.themes.find((t) => t.key === "geography");
  const instTheme = summary.themes.find((t) => t.key === "institution");
  assert.equal(personTheme.litCount, 1);
  assert.equal(geoTheme.totalCount, 1);
  assert.equal(instTheme.dockedCount, 1);
});

test("normalizeVoyageEntry / summarizeVoyage：兼容 getChronicleData() 真实 { event, story } 结构，无未命名故事或未知朝代", async () => {
  const { entries } = await getChronicleData();
  assert.ok(entries.length > 0, "真实生成产物非空");

  const normalized = entries.map((entry, index) => normalizeVoyageEntry(entry, index));
  for (const item of normalized) {
    assert.match(item.id, /^story_/, `应提取真实 story_id，实际为 ${item.id}`);
    assert.notEqual(item.title, "未命名故事", `${item.id} 不应退化为未命名故事`);
    assert.notEqual(item.dynastyLabel, "未知朝代", `${item.id} 不应退化为未知朝代`);
    assert.ok(
      CONSTELLATION_THEMES.some((t) => t.key === item.theme),
      `${item.id} 应归入合法五维星宿`,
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
  assert.deepEqual(
    summary.dynasties.map((d) => d.label),
    ["楚汉", "东汉", "三国", "西晋", "东晋"],
    "长河里程归并为整洁的主朝代序列，无括号纪年或跨期碎片桶",
  );
  const chuHan = summary.dynasties.find((d) => d.label === "楚汉");
  assert.ok(chuHan, "长河里程包含楚汉");
  assert.equal(chuHan.litCount, 1);
});
