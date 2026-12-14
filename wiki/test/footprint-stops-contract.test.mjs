// 数据契约（SPEC 0005「T19.9 验收口径」）：人物页 `## 足迹` 是「一条按年升序的人生轨迹」。
//
// 这个契约有三处导出层看不全的漂移，本文件把它们钉在源页上：
//   1. 年份升序/不重复——导出器只在**导出时**报错，源页写错时本地单测不会红；
//   2. 相邻两站同 place_id——导出器**刻意不校验**（ADR 0014 Consequences），
//      只能靠数据侧契约拦；同坐标会叠成一点并产出零长度折线；
//   3. 站点与诗目表的年份/地点——导出器只查「站点诗必须在诗目表里且年份地点一致」，
//      反方向（诗目表标「进」却没有站）与骨架站不计。
//
// 条数一律从真实源页现取，不写死；每条断言都配一条「植入违例必须被抓到」的
// fixture 用例——恒空的断言等于没测。

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

import { readCatalogRows, readPlacePages } from "./support/catalog-invariants.mjs";
import {
  adjacentPlaceProblems,
  catalogStopProblems,
  oneStopFootprintProblems,
  placeCertaintyProblems,
  readPersonFootprints,
  stopShapeProblems,
  yearOrderProblems,
} from "./support/footprint-invariants.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const SOURCES_DIR = path.join(REPO_ROOT, "wiki/wiki/sources");
const PEOPLE_DIR = path.join(REPO_ROOT, "wiki/wiki/entities/people");
const PLACES_DIR = path.join(REPO_ROOT, "wiki/wiki/entities/places");

// T19.9 的 A 档口径：诗数 ≥ 3（按 poem_ids 计，不分底本内外）的诗人必须有足迹线，
// 且至少 3 站。9a 只做到 4 首以上，9b 补齐 3 首（王昌龄）后门槛才落到 3。
// 诗数 2 的诗人不在这条口径里：够不够 A 档要看有没有可辩护的迁徙，逐人裁定
// （T19.9b 的名单见 footprint-a-tier-batch.test.mjs）。
const A_TIER_MIN_POEMS = 3;
const A_TIER_MIN_STOPS = 3;

const readReal = async () =>
  Promise.all([readPersonFootprints(PEOPLE_DIR), readCatalogRows(SOURCES_DIR)]);

test("足迹年份严格升序且不重复（ADR 0011）", async () => {
  const [people] = await readReal();
  const stops = [...people.values()].filter((person) => person.stops.length > 0);
  assert.ok(stops.length > 0, "应当有已建足迹的诗人");

  const problems = stops.flatMap((person) => yearOrderProblems(person));
  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("相邻两站不得是同一地点（ADR 0014）", async () => {
  const [people] = await readReal();
  const stops = [...people.values()].filter((person) => person.stops.length > 1);
  assert.ok(stops.length > 0, "应当有至少 2 站的诗人");

  const problems = stops.flatMap((person) => adjacentPlaceProblems(person));
  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("站点地点可信度不得高于地点页 certainty（ADR 0002 同口径）", async () => {
  const [people, places] = await Promise.all([
    readPersonFootprints(PEOPLE_DIR),
    readPlacePages(PLACES_DIR),
  ]);
  const placeCertaintyById = new Map(
    [...places].map(([id, place]) => [id, place.certainty]),
  );
  const stops = [...people.values()].filter((person) => person.stops.length > 0);
  assert.ok(stops.length > 0, "应当有已建足迹的诗人");

  const problems = placeCertaintyProblems(people, placeCertaintyById);
  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("有足迹就至少 2 站：一个点不构成一条线（ADR 0004 的反面）", async () => {
  const people = await readPersonFootprints(PEOPLE_DIR);
  assert.ok([...people.values()].some((person) => person.hasSection), "应当有已建足迹的诗人");

  const problems = oneStopFootprintProblems(people);
  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("站点字段自洽：类型与诗列、可信度闭集、骨架站 ≤3（ADR 0005）", async () => {
  const [people] = await readReal();
  const stops = [...people.values()].filter((person) => person.stops.length > 0);

  const problems = stops.flatMap((person) => stopShapeProblems(person));
  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("人物页站点与诗目表「足迹」列逐条对齐（年份、place_id、进与不进）", async () => {
  const [people, rows] = await readReal();
  assert.ok(rows.length > 0, "应当有诗目与系年表");

  const problems = catalogStopProblems(rows, people);
  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("诗数 ≥ 3 的诗人已经建好足迹线（T19.9）", async () => {
  const [people] = await readReal();
  const aTier = [...people.values()].filter(
    (person) => person.poemIds.length >= A_TIER_MIN_POEMS,
  );
  assert.ok(aTier.length > 0, "应当有诗数 ≥ 4 的诗人");

  const missing = aTier
    .filter((person) => !person.hasSection || person.stops.length < A_TIER_MIN_STOPS)
    .map(
      (person) =>
        `${person.file}（${person.poemIds.length} 首，${person.stops.length} 站）`,
    );
  assert.deepEqual(
    missing,
    [],
    `诗数 ≥ ${A_TIER_MIN_POEMS} 的诗人必须有「## 足迹」且至少 ${A_TIER_MIN_STOPS} 站：${missing.join("、")}`,
  );
});

// ---------------------------------------------------------------- fixture 反证

test("年份倒序时，升序断言必须抓到", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "hm-stop-year-"));
  try {
    const peopleDir = await writeFixture(root, {
      stops: [
        "| 848 | high | 金陵 | place_jin_ling | high | 诗文站 | poem_ce_shi_ce_shi_shi_ren | 测试 |",
        "| 844 | high | 黄州 | place_huangzhou | high | 骨架站 | — | 测试 |",
      ],
    });
    const people = await readPersonFootprints(peopleDir);
    const problems = yearOrderProblems(people.get("测试诗人"));
    assert.equal(problems.length, 1, "倒序必须报一次：" + problems.join("；"));
    assert.match(problems[0], /严格升序且不重复/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("相邻两站同 place_id 时，相邻不同地断言必须抓到", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "hm-stop-adjacent-"));
  try {
    const peopleDir = await writeFixture(root, {
      stops: [
        "| 848 | high | 金陵 | place_jin_ling | high | 诗文站 | poem_ce_shi_ce_shi_shi_ren | 测试 |",
        "| 849 | high | 金陵 | place_jin_ling | high | 骨架站 | — | 测试 |",
      ],
    });
    const people = await readPersonFootprints(peopleDir);
    const problems = adjacentPlaceProblems(people.get("测试诗人"));
    assert.equal(problems.length, 1, "相邻同地必须报一次：" + problems.join("；"));
    assert.match(problems[0], /ADR 0014/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("站点年份与诗目表不一致时，对齐断言必须抓到", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "hm-stop-year-mismatch-"));
  try {
    const peopleDir = await writeFixture(root, {
      stops: [
        "| 848 | high | 金陵 | place_jin_ling | high | 诗文站 | poem_ce_shi_ce_shi_shi_ren | 测试 |",
      ],
    });
    const rows = await readCatalogRows(path.join(root, "sources"));
    const people = await readPersonFootprints(peopleDir);
    const problems = catalogStopProblems(rows, people);
    assert.equal(problems.length, 1, "年份不一致必须报一次：" + problems.join("；"));
    assert.match(problems[0], /两表各说各话/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("诗目表标「进」却没有站点时，对齐断言必须抓到", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "hm-stop-missing-"));
  try {
    const peopleDir = await writeFixture(root, {
      stops: [
        "| 848 | high | 金陵 | place_jin_ling | high | 骨架站 | — | 测试 |",
      ],
      catalogYear: "848",
    });
    const rows = await readCatalogRows(path.join(root, "sources"));
    const people = await readPersonFootprints(peopleDir);
    const problems = catalogStopProblems(rows, people);
    assert.equal(problems.length, 1, "缺站点必须报一次：" + problems.join("；"));
    assert.match(problems[0], /却没有引用这首诗的站/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("站点地点可信度写成 high 而地点页是 medium 时，断言必须抓到", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "hm-place-certainty-"));
  try {
    const peopleDir = await writeFixture(root, {
      stops: [
        "| 848 | high | 金陵 | place_jin_ling | high | 诗文站 | poem_ce_shi_ce_shi_shi_ren | 测试 |",
      ],
      placeCertainty: "medium",
    });
    const places = await readPlacePages(path.join(root, "places"));
    const people = await readPersonFootprints(peopleDir);
    const problems = placeCertaintyProblems(
      people,
      new Map([...places].map(([id, place]) => [id, place.certainty])),
    );
    assert.equal(problems.length, 1, "站点比地点页更笃定必须报一次：" + problems.join("；"));
    assert.match(problems[0], /不得比地点页更笃定/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("只有 1 站的足迹被断言抓到", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "hm-one-stop-"));
  try {
    const peopleDir = await writeFixture(root, {
      stops: [
        "| 848 | high | 金陵 | place_jin_ling | high | 诗文站 | poem_ce_shi_ce_shi_shi_ren | 测试 |",
      ],
    });
    const people = await readPersonFootprints(peopleDir);
    const problems = oneStopFootprintProblems(people);
    assert.equal(problems.length, 1, "孤点必须报一次：" + problems.join("；"));
    assert.match(problems[0], /一个点不构成一条线/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

// 建一份「结构合法」的人物页 + 诗目页；用例只改 stops 与诗目表年份。
// 返回人物页目录；诗目页写在同一临时根的 sources/ 下。
async function writeFixture(root, { stops, catalogYear = "844", placeCertainty = "high" }) {
  const peopleDir = path.join(root, "people");
  const sourcesDir = path.join(root, "sources");
  const placesDir = path.join(root, "places");
  await mkdir(peopleDir, { recursive: true });
  await mkdir(sourcesDir, { recursive: true });
  await mkdir(placesDir, { recursive: true });

  await writeFile(
    path.join(placesDir, "金陵.md"),
    [
      "---",
      "type: place",
      "id: place_jin_ling",
      "title: 金陵",
      "name: 金陵",
      "lat: 32.04",
      "lng: 118.78",
      "modern_location: 江苏省南京市",
      `certainty: ${placeCertainty}`,
      "---",
      "",
      "# 金陵",
      "",
    ].join("\n"),
    "utf8",
  );

  await writeFile(
    path.join(peopleDir, "测试诗人.md"),
    [
      "---",
      "type: person",
      "id: person_ce_shi_shi_ren",
      "name: 测试诗人",
      "poem_ids: [poem_ce_shi_ce_shi_shi_ren]",
      "---",
      "",
      "# 测试诗人",
      "",
      "## 足迹",
      "",
      "| 年份 | 年份可信度 | 写作地 | place_id | 地点可信度 | 类型 | 诗 | 一句 |",
      "| --- | --- | --- | --- | --- | --- | --- | --- |",
      ...stops,
      "",
    ].join("\n"),
    "utf8",
  );

  await writeFile(
    path.join(sourcesDir, "测试诗人-诗目与系年.md"),
    [
      "---",
      "type: source",
      "id: source_ce_shi_poem_catalog",
      "title: 测试诗人 诗目与系年",
      "---",
      "",
      "# 测试诗人 诗目与系年",
      "",
      "## 诗目与系年",
      "",
      "| 诗题 | poem_id | 年份 | 年份可信度 | 写作时地 | place_id | 足迹 | 依据与异说 |",
      "| --- | --- | --- | --- | --- | --- | --- | --- |",
      `| 测试诗 | poem_ce_shi_ce_shi_shi_ren | ${catalogYear} | high | 金陵 | place_jin_ling | 进 | 测试行 |`,
      "",
    ].join("\n"),
    "utf8",
  );

  return peopleDir;
}
