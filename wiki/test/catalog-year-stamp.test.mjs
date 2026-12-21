// 回归测试：诗页系年以「诗目与系年」表为唯一权威（SPEC 0005 / T19.0）。
//
// 背景：诗产物的 writing_year 原先只从人物页「## 足迹」的站点行反向回填，
// 于是**不成站的诗没有年份**。把底本 155 首全部导入时，绝大多数诗不成站，
// 星槎里会全部堆到列表末尾。本测试钉住新契约：
//   1. 诗目表里「足迹=不进」的行同样回填 writing_year（写作地仍只由足迹站点提供）；
//   2. 零站人物（有 poem_ids、无 ## 足迹）也能导出，has_footprint=false；
//   3. 诗目表与足迹表对同一首诗给出不同年份时必须失败，不许各说各话。

import { test } from "node:test";
import assert from "node:assert/strict";
import { exportHistory } from "../scripts/knowledge-compiler/index.ts";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const WIKI_ROOT = path.join(REPO_ROOT, "wiki");

const PERSON_REL = "wiki/entities/people/测试诗人.md";
const CATALOG_REL = "wiki/sources/测试诗人-诗目与系年.md";
const POEM_REL = "wiki/entities/poems/测试诗.md";

const PERSON_PAGE = `---
type: person
id: person_ce_shi_shi_ren
title: 测试诗人
name: 测试诗人
courtesy_name: 某
lifespan: 700-770
dynasty_label: 唐
aliases: []
poem_ids: [poem_test_one]
created: 2026-12-13
updated: 2026-12-13
review_status: draft
source_refs: [source_ce_shi_shi_ren_poem_catalog]
period: 盛唐
era: 唐诗篇
roles: [诗人]
events: []
content_mode: 正史考订
child_ready: true
certainty: high
tags: [人物, 唐]
related: [测试诗]
---

# 测试诗人

## 一句

只写一首诗的人。
`;

const POEM_PAGE = `---
type: poem
id: poem_test_one
title: 测试诗
author: 测试诗人
author_id: person_ce_shi_shi_ren
base_text: 75+80 汇编 p.2（75+80 拓展篇目），已逐字核对 2026-12-13
review_status: draft
child_ready: true
created: 2026-12-13
updated: 2026-12-13
tags: [诗文, 咏物]
source_refs: [source_ce_shi_shi_ren_poem_catalog]
---

# 测试诗

## 原文

测试诗句一，
测试诗句二。
`;

function catalogPage({ year, place, placeId, footprint }) {
  return `---
type: source
id: source_ce_shi_shi_ren_poem_catalog
title: 测试诗人 诗目与系年
created: 2026-12-13
updated: 2026-12-13
review_status: draft
source_refs:
  - 75+80 汇编
content_mode: 正史考订
child_ready: false
sources:
  - historical-digests/测试诗人-诗目与系年.md
---

# 测试诗人 诗目与系年

## 诗目与系年

| 诗题 | poem_id | 年份 | 年份可信度 | 写作时地 | place_id | 足迹 | 依据与异说 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 测试诗 | poem_test_one | ${year} | high | ${place} | ${placeId} | ${footprint} | 测试用 |
`;
}

async function withFixture(label, fn) {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), `hm-catalog-${label}-`));
  try {
    await cp(path.join(WIKI_ROOT, "wiki"), path.join(rootDir, "wiki"), { recursive: true });
    await cp(path.join(WIKI_ROOT, "raw"), path.join(rootDir, "raw"), { recursive: true });
    await writeFile(path.join(rootDir, POEM_REL), POEM_PAGE, "utf8");
    await writeFile(path.join(rootDir, PERSON_REL), PERSON_PAGE, "utf8");
    await fn(rootDir);
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
}

const readJson = async (rootDir, relative) =>
  JSON.parse(await readFile(path.join(rootDir, relative), "utf8"));

test("诗目表「足迹=不进」的行也回填系年，零站人物照样导出", async () => {
  await withFixture("not-in", async (rootDir) => {
    await writeFile(
      path.join(rootDir, CATALOG_REL),
      catalogPage({ year: "700", place: "渝州", placeId: "place_yuzhou", footprint: "不进" }),
      "utf8",
    );

    await exportHistory({ wikiRoot: rootDir, outputDir: path.join(rootDir, "out"), scope: "footprints" });

    const poem = await readJson(rootDir, "out/poem_test_one.json");
    assert.equal(poem.writing_year, 700, "不进站的诗也要有年份（否则星槎里全排末尾）");
    assert.equal(
      poem.writing_place?.place_id,
      "place_yuzhou",
      "不进站的诗也要有写作地（SPEC 0005：诗目表每一行都回填）",
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(poem, "place_certainty"),
      false,
      "诗目表没有「地点可信度」列，不得编造一个",
    );

    const person = await readJson(rootDir, "out/person_ce_shi_shi_ren.json");
    assert.equal(person.has_footprint, false, "没有「## 足迹」表的人物 = 零站");
    assert.deepEqual(person.poem_ids, ["poem_test_one"]);
    assert.deepEqual(person.stops, []);
  });
});

test("诗目表与足迹表的写作地不一致时，导出硬失败", async () => {
  await withFixture("place-mismatch", async (rootDir) => {
    const personPath = path.join(rootDir, PERSON_REL);
    const body = await readFile(personPath, "utf8");
    await writeFile(
      personPath,
      `${body.trimEnd()}

## 足迹

| 年份 | 年份可信度 | 写作地 | place_id | 地点可信度 | 类型 | 诗 | 一句 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 700 | high | 渝州（今重庆） | place_yuzhou | high | 诗文站 | poem_test_one | 测试 |
`,
      "utf8",
    );
    await writeFile(
      path.join(rootDir, CATALOG_REL),
      catalogPage({ year: "700", place: "白帝城", placeId: "place_baidicheng", footprint: "进" }),
      "utf8",
    );

    await assert.rejects(
      () => exportHistory({ wikiRoot: rootDir, outputDir: path.join(rootDir, "out"), scope: "footprints" }),
      (error) => {
        assert.ok(error instanceof Error);
        assert.ok(
          error.message.includes("place_yuzhou") && error.message.includes("place_baidicheng"),
          `错误信息应指出冲突的两个 place_id，实际：${error.message}`,
        );
        return true;
      },
      "诗目表与足迹表写作地不一致必须报错",
    );
  });
});

test("诗目表与足迹表对同一首诗的年份不一致时，导出硬失败", async () => {
  await withFixture("mismatch", async (rootDir) => {
    // 给人物页补一条足迹站（701 年、渝州），诗目表却写 700 年 —— 必须失败。
    const personPath = path.join(rootDir, PERSON_REL);
    const body = await readFile(personPath, "utf8");
    await writeFile(
      personPath,
      `${body.trimEnd()}

## 足迹

| 年份 | 年份可信度 | 写作地 | place_id | 地点可信度 | 类型 | 诗 | 一句 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 701 | high | 渝州（今重庆） | place_yuzhou | high | 诗文站 | poem_test_one | 测试 |
`,
      "utf8",
    );
    await writeFile(
      path.join(rootDir, CATALOG_REL),
      catalogPage({ year: "700", place: "渝州", placeId: "place_yuzhou", footprint: "进" }),
      "utf8",
    );

    await assert.rejects(
      () => exportHistory({ wikiRoot: rootDir, outputDir: path.join(rootDir, "out"), scope: "footprints" }),
      (error) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /700/, "错误信息应指出冲突的年份");
        assert.match(error.message, /701/);
        return true;
      },
      "诗目表与足迹表年份不一致必须报错",
    );
  });
});
