// T4 · 足迹产物读取与同步白名单（spec 0001 §3.5 / §4.4）。
//
// 接缝：
//   1. site/lib/history-data.js 的 getFootprintData({ root })（纯读文件 + 组装）
//      —— dataRoot 参数化后可用临时 fixture 目录测试。
//   2. site/lib/history-data.js 的 buildSearchIndex(people)（纯函数）。
//   3. site/scripts/sync-history-data.mjs 的 isHistoryExport(fileName)（白名单）。
//
// fixture 一律复制真实产物（site/public/data/generated，若尚未同步则回退到
// wiki/06_Exports/json —— 二者在 T4 后逐字节一致），不手写假数据，否则测不出
// 真实产物形状（stops / search_keys / route 的字段分布）。

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { buildSearchIndex, getFootprintData } from "../lib/history-data.js";
import { isHistoryExport } from "../scripts/sync-history-data.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const SITE_GENERATED = path.join(REPO_ROOT, "site/public/data/generated");
const WIKI_EXPORT = path.join(REPO_ROOT, "wiki/06_Exports/json");

const PERSON_ID = "person_li_bai";

// 优先用站点同步副本（T4 验收目标），未同步时回退到导出源目录，保证测试
// 在 sync 之前也能离线运行且仍然是真实产物。
function realProductDir() {
  const sitePerson = path.join(SITE_GENERATED, `${PERSON_ID}.json`);
  return fs.existsSync(sitePerson) ? SITE_GENERATED : WIKI_EXPORT;
}

// 诗与站数量从真实产物派生，避免每补一首诗/一站就改断言（与 wiki 侧派生惯例一致）。
const PERSON_PRODUCT = JSON.parse(
  fs.readFileSync(path.join(realProductDir(), `${PERSON_ID}.json`), "utf8"),
);
const POEM_IDS = PERSON_PRODUCT.poem_ids;
const STOP_COUNT = PERSON_PRODUCT.stops.length;

async function makeFixture({ includePerson = true, includePoems = true } = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "hm-footprint-"));
  const source = realProductDir();
  if (includePerson) {
    await copyFile(
      path.join(source, `${PERSON_ID}.json`),
      path.join(dir, `${PERSON_ID}.json`),
    );
  }
  if (includePoems) {
    for (const poemId of POEM_IDS) {
      await copyFile(path.join(source, `${poemId}.json`), path.join(dir, `${poemId}.json`));
    }
  }
  return dir;
}

test("正常读取：真实产物 → 1 人 / 全部诗 / 全部站", async () => {
  const root = await makeFixture();
  try {
    const { people, poemsById, peopleById } = await getFootprintData({ root });

    assert.equal(people.length, 1, "应读到恰好 1 个人物产物");
    assert.equal(poemsById.size, POEM_IDS.length, "应读到人物 poem_ids 对应的全部诗产物");
    assert.equal(peopleById.size, 1, "peopleById 应含 1 个人物");

    const liBai = peopleById.get(PERSON_ID);
    assert.ok(liBai, `peopleById 必须能按 ${PERSON_ID} 取到人物`);
    assert.equal(liBai.name, "李白");
    assert.equal(liBai.stops.length, STOP_COUNT, `李白应为 ${STOP_COUNT} 站`);
    assert.equal(people[0].person_id, PERSON_ID, "people 首项应为李白");

    for (const poemId of POEM_IDS) {
      assert.ok(poemsById.has(poemId), `poemsById 应含 ${poemId}`);
    }

    // search_keys 直取产物：必须保留 courtesy_name「太白」（不在 aliases 里）。
    assert.deepEqual(
      buildSearchIndex(people)[0].search_keys,
      ["李白", "太白", "李太白", "青莲居士", "谪仙"],
      "search_keys 必须逐项直取产物（含 courtesy_name）",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("目录不存在：返回空结构且不抛错", async () => {
  const missingRoot = path.join(
    os.tmpdir(),
    `hm-footprint-missing-${Date.now()}-${Math.random().toString(16).slice(2)}`,
  );

  const data = await getFootprintData({ root: missingRoot });

  assert.deepEqual(data.people, [], "people 应为空数组");
  assert.ok(data.poemsById instanceof Map, "poemsById 应为 Map");
  assert.ok(data.peopleById instanceof Map, "peopleById 应为 Map");
  assert.equal(data.poemsById.size, 0);
  assert.equal(data.peopleById.size, 0);
});

test("只有 person_*.json、没有 poem_*.json：仍能返回 people，不因缺诗崩溃", async () => {
  const root = await makeFixture({ includePoems: false });
  try {
    const { people, poemsById, peopleById } = await getFootprintData({ root });

    assert.equal(people.length, 1, "缺诗不应影响人物读取");
    assert.equal(peopleById.get(PERSON_ID).stops.length, STOP_COUNT);
    assert.equal(poemsById.size, 0, "没有诗产物时 poemsById 为空 Map");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("getFootprintData 排序：首站年份升序，同年稳定，零站排末尾", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "hm-footprint-order-"));
  try {
    const source = realProductDir();
    const base = JSON.parse(await readFile(path.join(source, `${PERSON_ID}.json`), "utf8"));

    const clonePerson = (personId, firstYear) => {
      const person = structuredClone(base);
      person.person_id = personId;
      person.name = personId;
      if (firstYear === null) {
        person.stops = [];
        person.poem_ids = [];
        person.has_footprint = false;
      } else {
        person.stops = person.stops.slice(0, 1);
        person.stops[0].year = firstYear;
      }
      return person;
    };

    // 文件名顺序：early < late < tie < zero（验证同年 tie 依赖稳定排序）。
    const fixtures = [
      ["person_early", 724],
      ["person_late", 759],
      ["person_tie", 724],
      ["person_zero", null],
    ];
    for (const [personId, firstYear] of fixtures) {
      await writeFile(
        path.join(root, `${personId}.json`),
        JSON.stringify(clonePerson(personId, firstYear)),
        "utf8",
      );
    }

    const { people } = await getFootprintData({ root });

    assert.deepEqual(
      people.map((person) => person.person_id),
      ["person_early", "person_tie", "person_late", "person_zero"],
      "应按首站年份升序、同年保持文件名稳定序、零站排末尾",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("buildSearchIndex：顺序 / stopCount / poemCount / has_footprint / 缺字段兜底", () => {
  const withStops = {
    person_id: "person_a",
    name: "甲",
    search_keys: ["甲", "甲某"],
    lifespan: "701-762",
    dynasty_label: "唐",
    has_footprint: true,
    poem_ids: ["poem_1", "poem_2", "poem_3"],
    stops: [{ year: 724 }, { year: 727 }, { year: 759 }],
  };
  const zeroStops = {
    person_id: "person_b",
    name: "乙",
    search_keys: ["乙"],
    lifespan: "712-770",
    dynasty_label: "唐",
    has_footprint: false,
    poem_ids: ["poem_4", "poem_5"],
    stops: [],
  };

  const index = buildSearchIndex([withStops, zeroStops]);

  assert.equal(index.length, 2);
  assert.equal(index[0].person_id, "person_a", "输入顺序应被保留（排序由 getFootprintData 负责）");
  assert.equal(index[1].person_id, "person_b");
  assert.equal(index[0].stopCount, 3, "有站人物 stopCount 应为 3");
  assert.equal(index[1].stopCount, 0, "零站人物 stopCount 应为 0");
  assert.equal(index[0].poemCount, 3, "有站人物 poemCount 应取 poem_ids 长度");
  assert.equal(index[1].poemCount, 2, "零站人物 poemCount 仍应可读（§4.2 次行要用）");
  assert.equal(index[0].has_footprint, true);
  assert.equal(index[1].has_footprint, false);
  assert.deepEqual(index[0].search_keys, ["甲", "甲某"], "search_keys 应直取产物字段");

  // search_keys 是浅拷贝：改索引不应污染产物对象。
  index[0].search_keys.push("污染");
  assert.deepEqual(withStops.search_keys, ["甲", "甲某"], "search_keys 必须是拷贝，不能直出引用");

  // 字段缺失兜底：lifespan / dynasty_label → ""、poemCount → 0，不抛错；
  // search_keys 缺失时至少回退成 [name]，避免人物静默不可检索。
  const bare = buildSearchIndex([{ person_id: "person_c", name: "丙", stops: [] }]);
  assert.equal(bare[0].lifespan, "");
  assert.equal(bare[0].dynasty_label, "");
  assert.equal(bare[0].has_footprint, false);
  assert.deepEqual(bare[0].search_keys, ["丙"], "search_keys 缺失时应回退为 [name]");
  assert.equal(bare[0].stopCount, 0);
  assert.equal(bare[0].poemCount, 0);
});

test("JSON 损坏：抛错且错误信息带文件路径（不静默返回空）", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "hm-footprint-bad-json-"));
  try {
    await writeFile(path.join(root, "person_bad.json"), "{", "utf8");

    await assert.rejects(
      () => getFootprintData({ root }),
      /Invalid JSON in .*person_bad\.json/,
      "损坏的足迹产物必须抛错并指明文件路径",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("同步不变量：陈旧副本被清、非白名单文件保留（清/拷共用同一判定）", async () => {
  // 在临时树里搭一个最小仓库：wiki/06_Exports/json + site/scripts + site/public/data/generated，
  // 把真实同步脚本复制进去跑一次，验证「清了要拷、拷了不留脏」。
  const root = await mkdtemp(path.join(os.tmpdir(), "hm-sync-"));
  try {
    const wikiJson = path.join(root, "wiki/06_Exports/json");
    const siteScripts = path.join(root, "site/scripts");
    const siteGenerated = path.join(root, "site/public/data/generated");
    await mkdir(wikiJson, { recursive: true });
    await mkdir(siteScripts, { recursive: true });
    await mkdir(siteGenerated, { recursive: true });

    await copyFile(
      path.join(REPO_ROOT, "site/scripts/sync-history-data.mjs"),
      path.join(siteScripts, "sync-history-data.mjs"),
    );

    const source = realProductDir();
    // 导出侧：一个诗 + 一个人物 + 一个故事产物
    await copyFile(path.join(source, `${PERSON_ID}.json`), path.join(wikiJson, `${PERSON_ID}.json`));
    await copyFile(
      path.join(source, `${POEM_IDS[0]}.json`),
      path.join(wikiJson, `${POEM_IDS[0]}.json`),
    );
    await copyFile(
      path.join(REPO_ROOT, "wiki/06_Exports/json/timeline-rail.json"),
      path.join(wikiJson, "timeline-rail.json"),
    );

    // 站点侧：预置陈旧足迹副本与非白名单文件
    await writeFile(path.join(siteGenerated, "poem_removed.json"), "{}", "utf8");
    await writeFile(path.join(siteGenerated, "person_removed.json"), "{}", "utf8");
    await writeFile(path.join(siteGenerated, "keep.txt"), "keep", "utf8");
    await writeFile(path.join(siteGenerated, "other.json"), "{}", "utf8");

    await new Promise((resolve, reject) => {
      execFile(
        process.execPath,
        [path.join(siteScripts, "sync-history-data.mjs")],
        { cwd: path.join(root, "site") },
        (error, stdout) => (error ? reject(error) : resolve(stdout)),
      );
    });

    const after = (await readdir(siteGenerated)).sort();
    assert.deepEqual(
      after,
      [
        "keep.txt",
        "other.json",
        `${PERSON_ID}.json`,
        `${POEM_IDS[0]}.json`,
        "timeline-rail.json",
      ].sort(),
      "陈旧足迹副本必须被清掉、非白名单文件必须保留、白名单文件必须拷入",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("同步白名单：poem_/person_ 前缀入列，其他 json/非 json 出列", () => {
  assert.equal(isHistoryExport("poem_x.json"), true);
  assert.equal(isHistoryExport("person_x.json"), true);
  assert.equal(isHistoryExport("event_x.json"), true);
  assert.equal(isHistoryExport("story-000-x.json"), true);
  assert.equal(isHistoryExport("timeline-rail.json"), true);
  assert.equal(isHistoryExport("pre403-milestones.geojson"), true);

  assert.equal(isHistoryExport("foo.json"), false);
  assert.equal(isHistoryExport("poem_x.txt"), false);
  assert.equal(isHistoryExport("person_x.json.bak"), false);
  assert.equal(isHistoryExport("timeline-rail-extra.json"), false);
  assert.equal(isHistoryExport("pre403-milestones.txt"), false);
  assert.equal(isHistoryExport("pre403-milestones.json"), false);
});
