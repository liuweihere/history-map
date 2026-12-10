// T5 · 人物检索纯函数（spec 0001 §4.2 / §4.4）。
//
// 接缝：site/lib/footprint-search.js
//   - normalizeQuery(raw)：去首尾空白，不改大小写。
//   - matchPeople(index, query)：index 为 buildSearchIndex(people) 的输出；
//     只匹配 search_keys（姓名/字/号/别名），不搜诗题、不搜诗句（决议 3）；
//     不区分大小写、保持入参顺序、最多 8 条、空 query 返回 []。
//
// 运行：cd site && node --test test/footprint-search.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";

import { buildSearchIndex } from "../lib/history-data.js";
import { matchPeople, normalizeQuery } from "../lib/footprint-search.js";

// 真实产物的检索键形状（见 wiki/06_Exports/json/person_li_bai.json）：
// search_keys = name ∪ courtesy_name ∪ aliases，去重保序，name 必须是首项。
const LI_BAI = {
  person_id: "person_li_bai",
  name: "李白",
  search_keys: ["李白", "太白", "李太白", "青莲居士", "谪仙"],
  lifespan: "701-762",
  dynasty_label: "唐",
  has_footprint: true,
  poem_ids: ["poem_1", "poem_2", "poem_3"],
  stops: [{ year: 724 }, { year: 727 }, { year: 759 }],
};

const DU_FU = {
  person_id: "person_du_fu",
  name: "杜甫",
  search_keys: ["杜甫", "子美", "少陵野老"],
  lifespan: "712-770",
  dynasty_label: "唐",
  has_footprint: false,
  poem_ids: ["poem_4"],
  stops: [],
};

const INDEX = buildSearchIndex([LI_BAI, DU_FU]);

test("normalizeQuery：去首尾空白，不改大小写", () => {
  assert.equal(normalizeQuery("  李白  "), "李白");
  assert.equal(normalizeQuery("\t li bai \n"), "li bai");
  assert.equal(normalizeQuery(""), "");
  assert.equal(normalizeQuery("   "), "");
  assert.equal(normalizeQuery(null), "");
  assert.equal(normalizeQuery(undefined), "");
});

test("命中姓名：「白」与「李白」都命中李白", () => {
  const byChar = matchPeople(INDEX, "白");
  assert.equal(byChar.length, 1);
  assert.equal(byChar[0].person_id, "person_li_bai");

  const byName = matchPeople(INDEX, "李白");
  assert.equal(byName.length, 1);
  assert.equal(byName[0].person_id, "person_li_bai");
});

test("命中别名：「青莲」命中李白（青莲居士）", () => {
  const hits = matchPeople(INDEX, "青莲");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].person_id, "person_li_bai");
});

test("命中字：「李太白」与「太白」都命中李白（courtesy_name）", () => {
  for (const query of ["李太白", "太白"]) {
    const hits = matchPeople(INDEX, query);
    assert.equal(hits.length, 1, `${query} 应命中 1 人`);
    assert.equal(hits[0].person_id, "person_li_bai", `${query} 应命中李白`);
  }
});

test("不命中：杜甫不会被「白」或「李」搜到", () => {
  assert.deepEqual(matchPeople(INDEX, "白").map((p) => p.person_id), ["person_li_bai"]);
  assert.deepEqual(matchPeople(INDEX, "李").map((p) => p.person_id), ["person_li_bai"]);
});

test("不搜诗题、不搜诗句（决议 3）：搜《峨眉山月歌》/「半轮秋」不命中", () => {
  assert.deepEqual(matchPeople(INDEX, "峨眉山月歌"), []);
  assert.deepEqual(matchPeople(INDEX, "半轮秋"), []);
});

test("空 query / 纯空白：返回 []（不显示下拉）", () => {
  assert.deepEqual(matchPeople(INDEX, ""), []);
  assert.deepEqual(matchPeople(INDEX, "   "), []);
  assert.deepEqual(matchPeople(INDEX, null), []);
});

test("大小写不敏感，但返回原文对象", () => {
  const latin = buildSearchIndex([
    {
      person_id: "person_test_latin",
      name: "LiBai",
      search_keys: ["LiBai", "TaiBai"],
      lifespan: "701-762",
      dynasty_label: "唐",
      stops: [],
      poem_ids: [],
      has_footprint: false,
    },
  ]);
  const hits = matchPeople(latin, "  libai  ");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].name, "LiBai", "回显原文，不改大小写");
  assert.equal(matchPeople(latin, "TAIBAI").length, 1);
});

test("最多 8 条，且保持入参顺序", () => {
  const people = Array.from({ length: 12 }, (_, i) => ({
    person_id: `person_test_${i}`,
    name: `诗人${i}`,
    search_keys: [`诗人${i}`, "共有关键词"],
    lifespan: "700-760",
    dynasty_label: "唐",
    stops: [],
    poem_ids: [],
    has_footprint: false,
  }));
  const index = buildSearchIndex(people);
  const hits = matchPeople(index, "诗");
  assert.equal(hits.length, 8, "超过 8 条应截断为 8 条");
  assert.deepEqual(
    hits.map((p) => p.person_id),
    people.slice(0, 8).map((p) => p.person_id),
    "截断必须保留入参顺序（前 8 项）",
  );
});

test("index 非法 / search_keys 异常时安全返回，不抛错", () => {
  assert.deepEqual(matchPeople(null, "李白"), []);
  assert.deepEqual(matchPeople(undefined, "李白"), []);
  assert.deepEqual(matchPeople([{ person_id: "x", name: "无名" }], "无名"), []);
});
