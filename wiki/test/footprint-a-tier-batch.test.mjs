// 数据契约（SPEC 0005「诗人分档」/ T19.9b）：A 档足迹收口名单。
//
// 9a 建的是「诗数 ≥ 4」的六位；9b 把 2–3 首里够 A 档门槛的 8 位建起来，
// 并把仍属 B 档的 2 首诗人钉成「不建」——分档结果写在数据里，不靠报告里的感觉。
//
// 名单是内容（谁进 A 档是逐人考订的裁定），站数不写死：门槛只写「至少 2 站」，
// 因为 2–3 首的诗人多数诗的写作地待考（ADR 0004），弧线靠骨架站撑
// （ADR 0005 的「≤3 站」已在 footprint-stops-contract.test.mjs 里全局拦）。
// 三条断言各配一条「植入违例必须被抓到」的 fixture——恒空的断言等于没测。

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

import { readCatalogRows } from "./support/catalog-invariants.mjs";
import {
  catalogStopProblems,
  missingFootprintProblems,
  readPersonFootprints,
  singlePoemFootprintProblems,
  unexpectedFootprintProblems,
} from "./support/footprint-invariants.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const SOURCES_DIR = path.join(REPO_ROOT, "wiki/wiki/sources");
const PEOPLE_DIR = path.join(REPO_ROOT, "wiki/wiki/entities/people");

// T19.9b 裁定建足迹的 8 位（诗数 2–3）：诗数 ≥ 3，或诗数 ≥ 2 且生平有明确可辩护的迁徙。
const A_TIER_BUILT = [
  "王昌龄",
  "李清照",
  "龚自珍",
  "柳宗元",
  "高适",
  "王勃",
  "黄庭坚",
  "韦应物",
];

// T19.9b 裁定仍为 B 档的 2 首诗人：脚下没有可辩护的地点，建了也只剩孤点。
// 逐人理由写在各自「诗目与系年」的「存疑」里（下方断言逐页检查）。
const B_TIER_DECIDED = ["卢纶", "李商隐", "范成大", "朱熹", "李峤", "李绅", "汉乐府"];

// T19.9c（2026-12-13）：9b 的候选名单把王之涣误记为「诗数 1」，实际他名下是
// 2 首（登鹳雀楼 / 凉州词），按「诗数 ≥2 且生平有明确可辩护的迁徙」够 A 档。
// 名单是内容，写错一次就会有一个人和别人不一样——把这位单独钉在名单里，
// 防止下一轮再按「2 首默认 B 档」把他漏掉。
const A_TIER_BUILT_T19_9C = ["王之涣"];

const MIN_STOPS = 2;

const readPeople = () => readPersonFootprints(PEOPLE_DIR);

test("T19.9b 建足迹的 8 位诗人都有足迹线，且不少于 2 站", async () => {
  const people = await readPeople();
  const problems = missingFootprintProblems(people, A_TIER_BUILT, MIN_STOPS);
  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("T19.9c 补建的 2 首诗人（名单误记为 1 首）有 ≥3 站且与诗目表对齐", async () => {
  const [people, rows] = await Promise.all([readPeople(), readCatalogRows(SOURCES_DIR)]);
  const scoped = new Map(
    A_TIER_BUILT_T19_9C.filter((name) => people.has(name)).map((name) => [name, people.get(name)]),
  );
  assert.equal(scoped.size, A_TIER_BUILT_T19_9C.length, "名单里的人都应当有人物页");

  // 2 首诗人没有「诗数 ≥3」的硬门槛，弧线靠骨架站撑（ADR 0005 允许 1–3 站）；
  // 但「补建」意味着这条线已经成形，至少 3 站才讲得出「出生—转折—终老」。
  const missing = missingFootprintProblems(people, A_TIER_BUILT_T19_9C, 3);
  assert.deepEqual(missing, [], missing.join("；\n"));

  // 只把本批的行交给对齐断言：其它诗人的对齐由全库用例负责，
  // 否则「名单外的作者没有人物页」会把本批的检查淹掉。
  const scopedRows = rows.filter((row) => A_TIER_BUILT_T19_9C.includes(row.author));
  const problems = catalogStopProblems(scopedRows, scoped);
  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("T19.9b 的 8 位：站点与诗目表「足迹」列逐条对齐", async () => {
  const [people, rows] = await Promise.all([readPeople(), readCatalogRows(SOURCES_DIR)]);
  const scoped = new Map(
    A_TIER_BUILT.filter((name) => people.has(name)).map((name) => [name, people.get(name)]),
  );
  assert.equal(scoped.size, A_TIER_BUILT.length, "8 位都应当有人物页");

  // 只把本批 8 位的行交给对齐断言：其它诗人的对齐由全库用例负责，
  // 否则「名单外的作者没有人物页」会把本批的检查淹掉。
  const scopedRows = rows.filter((row) => A_TIER_BUILT.includes(row.author));
  const problems = catalogStopProblems(scopedRows, scoped);
  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("T19.9b 裁为 B 档的诗人不建足迹，且裁定与理由写在诗目页", async () => {
  const people = await readPeople();
  const footprintProblems = unexpectedFootprintProblems(people, B_TIER_DECIDED);
  assert.deepEqual(footprintProblems, [], footprintProblems.join("；\n"));

  const docProblems = [];
  for (const name of B_TIER_DECIDED) {
    const text = await readFile(path.join(SOURCES_DIR, `${name}-诗目与系年.md`), "utf8");
    if (!text.includes("不建足迹")) {
      docProblems.push(`${name}-诗目与系年.md：没有写出「不建足迹」的裁定`);
    }
    if (!/T19\.9b/.test(text)) {
      docProblems.push(`${name}-诗目与系年.md：「不建足迹」没有标明是 T19.9b 的裁定`);
    }
  }
  assert.deepEqual(docProblems, [], docProblems.join("；\n"));
});

test("诗数 1 的诗人一律不建足迹（一个点不构成一条线）", async () => {
  const people = await readPeople();
  const singlePoemPoets = [...people.values()].filter((person) => person.poemIds.length === 1);
  assert.ok(singlePoemPoets.length > 0, "应当有只写一首诗的诗人");

  const problems = singlePoemFootprintProblems(people);
  assert.deepEqual(problems, [], problems.join("；\n"));
});

// ---------------------------------------------------------------- fixture 反证

test("只有 1 首诗却建了足迹时，单诗断言必须抓到", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "hm-single-poem-"));
  try {
    const peopleDir = await writeFixture(root, {
      poemIds: ["poem_ce_shi_ce_shi_shi_ren"],
      stops: ["| 848 | high | 金陵 | place_jin_ling | high | 诗文站 | poem_ce_shi_ce_shi_shi_ren | 测试 |"],
    });
    const people = await readPersonFootprints(peopleDir);
    const problems = singlePoemFootprintProblems(people);
    assert.equal(problems.length, 1, "孤点必须报一次：" + problems.join("；"));
    assert.match(problems[0], /一个点不构成一条线/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("A 档名单里的人没有足迹时，名单断言必须抓到", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "hm-missing-tier-"));
  try {
    const peopleDir = await writeFixture(root, {
      poemIds: ["poem_ce_shi_qi_ce_shi_shi_ren", "poem_ce_shi_er_ce_shi_shi_ren"],
      stops: [],
    });
    const people = await readPersonFootprints(peopleDir);
    const problems = missingFootprintProblems(people, ["测试诗人"], 2);
    assert.equal(problems.length, 1, "缺足迹必须报一次：" + problems.join("；"));
    assert.match(problems[0], /要求建足迹/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("B 档名单里的人建了足迹时，反向断言必须抓到", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "hm-unexpected-tier-"));
  try {
    const peopleDir = await writeFixture(root, {
      poemIds: ["poem_ce_shi_ce_shi_shi_ren"],
      stops: ["| 848 | high | 金陵 | place_jin_ling | high | 骨架站 | — | 测试 |"],
    });
    const people = await readPersonFootprints(peopleDir);
    const problems = unexpectedFootprintProblems(people, ["测试诗人"]);
    assert.equal(problems.length, 1, "B 档建了足迹必须报一次：" + problems.join("；"));
    assert.match(problems[0], /一个点不构成一条线/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

// 一份最小可解析的人物页；stops 为空时连「## 足迹」也不写。
async function writeFixture(root, { poemIds, stops }) {
  const peopleDir = path.join(root, "people");
  await mkdir(peopleDir, { recursive: true });
  const lines = [
    "---",
    "type: person",
    "id: person_ce_shi_shi_ren",
    "name: 测试诗人",
    `poem_ids: [${poemIds.join(", ")}]`,
    "---",
    "",
    "# 测试诗人",
    "",
  ];
  if (stops.length > 0) {
    lines.push(
      "## 足迹",
      "",
      "| 年份 | 年份可信度 | 写作地 | place_id | 地点可信度 | 类型 | 诗 | 一句 |",
      "| --- | --- | --- | --- | --- | --- | --- | --- |",
      ...stops,
      "",
    );
  }
  await writeFile(path.join(peopleDir, "测试诗人.md"), lines.join("\n"), "utf8");
  return peopleDir;
}
