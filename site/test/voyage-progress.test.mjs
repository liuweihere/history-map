import { test } from "node:test";
import assert from "node:assert/strict";

import {
  VOYAGE_STORAGE_KEY,
  CONSTELLATION_THEMES,
  nextVoyageStatus,
  loadVoyageProgress,
  saveVoyageProgress,
  inferConstellationTheme,
  summarizeVoyage,
} from "../lib/voyage-progress.js";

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
