// 数据契约（SPEC 0005 / T19.6a）：诗目与系年表是系年与写作地的唯一权威，
// 但它与地点页、人物页之间还有两处「写错了也不报错」的漂移——导出层各只看一半：
//
//   1. 「写作时地」是自由文本，place_id 才是引用。两处各说各话时导出照样成功，
//      产物 writing_place.name 取的是地点页的 name：诗目表写「金陵」、place_id 却
//      指向 place_jian_kang，站点上就成了「在建康写的」，而地图上是同一个点，
//      肉眼查不出来（地点页错配过一次：柴桑）。
//   2. 诗目表的「足迹」列与人物页 `## 足迹` 是同一件事的两种写法。标「进」却没有
//      对应站点，诗不会落点；站点诗在诗目表标「不进」，系年与站点各说各话。
//      导出器只查「站点诗必须在诗目表里」，不查反方向。
//
// 条数一律从真实源页现取，不写死。每条断言都配一条「植入违例必须被抓到」的
// fixture 用例——全是 [] 的断言等于没测。
//
// 已测且不必复测的相邻不变量：诗页文件名带作者括注的规则见
// poet-page-poem-list.test.mjs；诗目表写作时地与 place_id 成对见
// poem-data-contract.test.mjs（那条只查「有没有」，本条查「对不对」）。

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

import {
  footprintColumnProblems,
  placeLabelProblems,
  readCatalogRows,
  readPersonStopPoems,
  readPlacePages,
} from "./support/catalog-invariants.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const SOURCES_DIR = path.join(REPO_ROOT, "wiki/wiki/sources");
const PLACES_DIR = path.join(REPO_ROOT, "wiki/wiki/entities/places");
const PEOPLE_DIR = path.join(REPO_ROOT, "wiki/wiki/entities/people");

test("诗目表写了地名，就必须指向同名地点页（防柴桑式错位）", async () => {
  const [rows, places] = await Promise.all([
    readCatalogRows(SOURCES_DIR),
    readPlacePages(PLACES_DIR),
  ]);
  assert.ok(rows.length > 0, "应当有诗目与系年表");
  assert.ok(places.size > 0, "应当有地点页");

  const problems = placeLabelProblems(rows, places);
  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("写作地指向了别的地点页时，断言必须抓到", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "hm-place-label-"));
  try {
    const sourcesDir = path.join(root, "sources");
    const placesDir = path.join(root, "places");
    await mkdir(sourcesDir);
    await mkdir(placesDir);
    await writeFile(
      path.join(sourcesDir, "测试诗人-诗目与系年.md"),
      [
        "# 测试诗人 诗目与系年",
        "",
        "## 诗目与系年",
        "",
        "| 诗题 | poem_id | 年份 | 年份可信度 | 写作时地 | place_id | 足迹 | 依据与异说 |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
        "| 测试诗 | poem_ce_shi_ce_shi_shi_ren | 848 | low | 金陵（今江苏南京，秦淮） | place_jian_kang | 不进 | 测试行，代表年。题材：留空（测试） |",
        "",
      ].join("\n"),
      "utf8",
    );
    await writeFile(
      path.join(placesDir, "金陵.md"),
      placePage("place_jin_ling", "金陵", "江苏省南京市"),
      "utf8",
    );
    await writeFile(
      path.join(placesDir, "建康.md"),
      placePage("place_jian_kang", "建康", "江苏省南京市"),
      "utf8",
    );

    const problems = placeLabelProblems(
      await readCatalogRows(sourcesDir),
      await readPlacePages(placesDir),
    );
    assert.equal(problems.length, 1, "错位到别的地点页必须报一次：" + problems.join("；"));
    assert.match(problems[0], /金陵/);
    assert.match(problems[0], /建康/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("诗目表的「足迹」列与人物页站点双向一致", async () => {
  const [rows, peopleByName] = await Promise.all([
    readCatalogRows(SOURCES_DIR),
    readPersonStopPoems(PEOPLE_DIR),
  ]);
  assert.ok(peopleByName.size > 0, "应当读到人物页");

  const problems = footprintColumnProblems(rows, peopleByName);
  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("诗目表标了「进」却没有对应站点时，断言必须抓到", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "hm-footprint-column-"));
  try {
    const sourcesDir = path.join(root, "sources");
    const peopleDir = path.join(root, "people");
    await mkdir(sourcesDir);
    await mkdir(peopleDir);
    await writeFile(
      path.join(sourcesDir, "测试诗人-诗目与系年.md"),
      [
        "# 测试诗人 诗目与系年",
        "",
        "## 诗目与系年",
        "",
        "| 诗题 | poem_id | 年份 | 年份可信度 | 写作时地 | place_id | 足迹 | 依据与异说 |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
        "| 测试诗 | poem_ce_shi_ce_shi_shi_ren | 848 | low | 写作地待考 | — | 进 | 测试行，代表年。题材：留空（测试） |",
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
      ].join("\n"),
      "utf8",
    );

    const problems = footprintColumnProblems(
      await readCatalogRows(sourcesDir),
      await readPersonStopPoems(peopleDir),
    );
    assert.equal(problems.length, 1, "标「进」无站点必须报一次：" + problems.join("；"));
    assert.match(problems[0], /poem_ce_shi_ce_shi_shi_ren/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

function placePage(id, name, modern) {
  return [
    "---",
    "type: place",
    `id: ${id}`,
    `title: ${name}`,
    `name: ${name}`,
    "lat: 32.06",
    "lng: 118.80",
    `modern_location: ${modern}`,
    "---",
    "",
    `# ${name}`,
    "",
  ].join("\n");
}
