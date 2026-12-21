// 数据契约（SPEC 0005 / T19.3）：诗目与系年表是诗页系年的唯一权威，诗页是诗目的落点。
//
// 条数一律从真实产物与真实源页现取，不写死——每加一批诗，断言自动覆盖新数据。
// 钉住六条跨页不变量（导出层各自只守一半）：
//   1. 诗目表的每一行都能落到一张诗页：poem_id 存在、诗题逐字相同、作者与诗目文件同名；
//   2. 每一张诗页都在某张诗目表里登记过，且诗目表「足迹」列只用 进 / 不进 / 待考；
//   3. 诗目表按年份升序，无年份的行排末尾（ingest 契约，导出层不查）；
//   4. 诗目表的年份与导出产物的 writing_year 一致（诗目表是唯一权威，两处不许各说各话）；
//   5. 有作地（place_id 非「—」）的行，导出产物必须带 writing_place；有作地无作年的行
//      不得凭空长出 writing_year；
//   6. 诗页的 base_text 若声称「已逐字核对」，必须落在三种合法形态里：
//      部编版册次（小学一–六年级，T19.6b 起含初中七–九年级）／必背 75 首未标册次／
//      75+80 拓展篇目。76–155 段包含初中课本篇目（如梦令·八年级上册、过零丁洋·九年级
//      下册、己亥杂诗其五·七年级下册），所以第一态的年级不止一到六。

import { test } from "node:test";
import assert from "node:assert/strict";
import { exportHistory } from "../scripts/knowledge-compiler/index.ts";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const WIKI_ROOT = path.join(REPO_ROOT, "wiki");
const POEMS_DIR = path.join(WIKI_ROOT, "wiki/entities/poems");
const SOURCES_DIR = path.join(WIKI_ROOT, "wiki/sources");
const PEOPLE_DIR = path.join(WIKI_ROOT, "wiki/entities/people");
const PLACES_DIR = path.join(WIKI_ROOT, "wiki/entities/places");

function parseFrontmatter(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return {};
  const fields = {};
  for (const line of match[1].split("\n")) {
    const field = line.match(/^([A-Za-z_]+):\s*(.*)$/);
    if (field) fields[field[1]] = field[2].trim();
  }
  return fields;
}

async function readPoems() {
  const names = (await readdir(POEMS_DIR)).filter((name) => name.endsWith(".md"));
  const poems = [];
  for (const name of names) {
    const fields = parseFrontmatter(await readFile(path.join(POEMS_DIR, name), "utf8"));
    if (fields.type !== "poem") continue;
    poems.push({ file: name, id: fields.id, title: fields.title, author: fields.author, baseText: fields.base_text ?? "" });
  }
  return poems;
}

function parseCatalogTable(text) {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("|"));
  if (lines.length < 2) return [];
  const header = lines[0].split("|").slice(1, -1).map((cell) => cell.trim());
  const rows = [];
  for (const line of lines.slice(2)) {
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
    if (cells.length !== header.length) continue;
    rows.push(Object.fromEntries(header.map((key, index) => [key, cells[index]])));
  }
  return rows;
}

async function readCatalogs() {
  const names = (await readdir(SOURCES_DIR)).filter((name) => name.endsWith("-诗目与系年.md"));
  const rows = [];
  for (const name of names) {
    const author = name.replace(/-诗目与系年\.md$/, "");
    const text = await readFile(path.join(SOURCES_DIR, name), "utf8");
    for (const row of parseCatalogTable(text)) rows.push({ ...row, author, file: name });
  }
  return rows;
}

async function loadExport(label) {
  const outputParent = await mkdtemp(path.join(os.tmpdir(), `hm-catalog-${label}-`));
  const outputDir = path.join(outputParent, "json");
  try {
    await exportHistory({ wikiRoot: WIKI_ROOT, outputDir, scope: "footprints" });
    const names = (await readdir(outputDir)).filter((name) => name.endsWith(".json"));
    const poems = [];
    for (const name of names.filter((n) => n.startsWith("poem_"))) {
      poems.push(JSON.parse(await readFile(path.join(outputDir, name), "utf8")));
    }
    return { poems };
  } finally {
    await rm(outputParent, { recursive: true, force: true });
  }
}

test("诗目表的每一行都能落到一张诗页，且诗题、作者逐字对得上", async () => {
  const poems = await readPoems();
  const poemById = new Map(poems.map((poem) => [poem.id, poem]));
  const catalogs = await readCatalogs();
  const registered = new Set();
  const problems = [];

  for (const row of catalogs) {
    const poemId = row.poem_id;
    if (!poemId || poemId === "—") continue;
    if (registered.has(poemId)) {
      problems.push(`${row.file} / ${poemId}：诗目表重复登记`);
      continue;
    }
    registered.add(poemId);

    if (row["足迹"] !== "进" && row["足迹"] !== "不进" && row["足迹"] !== "待考") {
      problems.push(`${row.file} / ${poemId}：「足迹」列只能写 进 / 不进 / 待考，实际「${row["足迹"]}」`);
    }

    const isPlacePending = row["写作时地"] === "写作地待考";
    if (isPlacePending && row["place_id"] !== "—") {
      problems.push(`${row.file} / ${poemId}：写作地待考却写了 place_id「${row["place_id"]}」`);
    }
    if (!isPlacePending && (row["place_id"] === "—" || row["place_id"] === "")) {
      problems.push(`${row.file} / ${poemId}：写了写作地「${row["写作时地"]}」却没有 place_id`);
    }

    const poem = poemById.get(poemId);
    if (!poem) {
      problems.push(`${row.file} / ${poemId}：诗目表登记了诗，但 entities/poems 里没有这张诗页`);
      continue;
    }
    if (poem.title !== row["诗题"]) {
      problems.push(`${row.file} / ${poemId}：诗题「${row["诗题"]}」与诗页 title「${poem.title}」不一致`);
    }
    if (poem.author !== row.author) {
      problems.push(`${row.file} / ${poemId}：诗页作者「${poem.author}」与诗目文件作者「${row.author}」不一致`);
    }
  }

  for (const poem of poems) {
    if (!registered.has(poem.id)) {
      problems.push(`${poem.file}（${poem.id}）：诗页没有在作者的诗目与系年表里登记`);
    }
  }

  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("诗目表按年份升序排列，无年份的行排在末尾", async () => {
  const catalogs = await readCatalogs();
  const byFile = new Map();
  for (const row of catalogs) {
    if (!row.poem_id || row.poem_id === "—") continue;
    if (!byFile.has(row.file)) byFile.set(row.file, []);
    byFile.get(row.file).push(row);
  }

  const problems = [];
  for (const [file, rows] of byFile) {
    const years = rows.map((row) => (row["年份"] === "—" ? Infinity : Number(row["年份"])));
    for (let index = 1; index < years.length; index += 1) {
      if (years[index] < years[index - 1]) {
        problems.push(
          `${file}：${rows[index - 1].poem_id}（${rows[index - 1]["年份"]}）排在 ` +
            `${rows[index].poem_id}（${rows[index]["年份"]}）之前，年份没有升序`,
        );
      }
    }
  }
  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("诗目表的年份与导出产物的 writing_year 一致，写作地也一并回填", async () => {
  const [catalogs, { poems }] = await Promise.all([readCatalogs(), loadExport("stamps")]);
  const poemById = new Map(poems.map((poem) => [poem.poem_id, poem]));
  const problems = [];

  for (const row of catalogs) {
    const poemId = row.poem_id;
    if (!poemId || poemId === "—") continue;
    const product = poemById.get(poemId);
    if (!product) {
      problems.push(`${row.file} / ${poemId}：导出产物里没有这首诗`);
      continue;
    }

    const expectedYear = row["年份"] === "—" ? null : Number(row["年份"]);
    if (expectedYear === null) {
      if (product.writing_year !== undefined) {
        problems.push(`${row.file} / ${poemId}：诗目表年份为「—」，产物却写了 writing_year=${product.writing_year}`);
      }
    } else if (product.writing_year !== expectedYear) {
      problems.push(`${row.file} / ${poemId}：诗目表年份 ${expectedYear}，产物 writing_year=${product.writing_year}`);
    }

    const expectedPlace = row["place_id"] === "—" ? null : row["place_id"];
    if (expectedPlace === null) {
      if (product.writing_place !== undefined) {
        problems.push(`${row.file} / ${poemId}：诗目表没有 place_id，产物却写了写作地 ${product.writing_place.place_id}`);
      }
    } else if (product.writing_place?.place_id !== expectedPlace) {
      problems.push(`${row.file} / ${poemId}：诗目表 place_id=${expectedPlace}，产物写作地=${product.writing_place?.place_id ?? "（无）"}`);
    }
  }

  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("place_id 都指向真实地点页，且坐标在中国范围内", async () => {
  const catalogs = await readCatalogs();
  const names = await readdir(PLACES_DIR);
  const placeById = new Map();
  for (const name of names.filter((n) => n.endsWith(".md"))) {
    const fields = parseFrontmatter(await readFile(path.join(PLACES_DIR, name), "utf8"));
    if (fields.id) placeById.set(fields.id, fields);
  }

  const problems = [];
  for (const row of catalogs) {
    if (row["place_id"] === "—" || !row["place_id"]) continue;
    const place = placeById.get(row["place_id"]);
    if (!place) {
      problems.push(`${row.file} / ${row.poem_id}：place_id「${row["place_id"]}」没有对应地点页`);
      continue;
    }
    const lat = Number(place.lat);
    const lng = Number(place.lng);
    if (!(lat >= 18 && lat <= 54) || !(lng >= 73 && lng <= 135)) {
      problems.push(`${row.poem_id}：${row["place_id"]} 坐标越界（lat=${place.lat}, lng=${place.lng}）`);
    }
  }
  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("声称「已逐字核对」的 base_text 必须落在三种合法形态里", async () => {
  const poems = await readPoems();
  const forms = [
    /^75\+80 汇编 p\.(\d+)（部编版[一二三四五六七八九]年级[上下]册），已逐字核对 \d{4}-\d{2}-\d{2}$/,
    /^75\+80 汇编 p\.(\d+)（必背 75 首，底本未标册次），已逐字核对 \d{4}-\d{2}-\d{2}$/,
    /^75\+80 汇编 p\.(\d+)（75\+80 拓展篇目），已逐字核对 \d{4}-\d{2}-\d{2}$/,
  ];
  const offenders = [];
  for (const poem of poems) {
    if (!poem.baseText.includes("已逐字核对")) continue;
    if (!forms.some((form) => form.test(poem.baseText))) {
      offenders.push(`${poem.file}：${poem.baseText}`);
    }
  }
  assert.deepEqual(offenders, [], `以下 base_text 不属三种合法形态：\n${offenders.join("\n")}`);
});

test("每首诗都挂在作者人物页的 poem_ids 下，不会挂到别人名下", async () => {
  const [poems, { poems: products }] = await Promise.all([readPoems(), loadExport("ownership")]);
  const ownerByPoem = new Map(products.map((poem) => [poem.poem_id, poem.author_id]));
  const names = (await readdir(PEOPLE_DIR)).filter((n) => n.endsWith(".md"));
  const poemIdsByPerson = new Map();
  for (const name of names) {
    const fields = parseFrontmatter(await readFile(path.join(PEOPLE_DIR, name), "utf8"));
    if (!fields.id) continue;
    const raw = (fields.poem_ids ?? "").replace(/^\[|\]$/g, "");
    poemIdsByPerson.set(
      fields.id,
      new Set(raw.split(",").map((id) => id.trim()).filter(Boolean)),
    );
  }

  const problems = [];
  for (const poem of poems) {
    const owner = ownerByPoem.get(poem.id);
    if (!owner) {
      problems.push(`${poem.file}：产物里没有这首诗`);
      continue;
    }
    const owned = poemIdsByPerson.get(owner);
    if (!owned) {
      problems.push(`${poem.file}：作者 ${owner} 没有人物页`);
      continue;
    }
    if (!owned.has(poem.id)) {
      problems.push(`${poem.file}：作者 ${owner} 的 poem_ids 没有收录这首诗`);
    }
  }
  assert.deepEqual(problems, [], problems.join("；\n"));
});