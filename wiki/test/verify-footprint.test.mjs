// 回归测试：足迹验收器（wiki/scripts/verify-footprint-export.mjs）的判断逻辑。
//
// 背景：验收器是「假数据能不能绿」的最后一道闸。它自己写错时不会报错，
// 只会让坏产物通过——比导出器写错更危险。本测试把 §5.1 的关键判定固定下来：
// 真实产物必须 PASS，而每一类坏数据必须 FAIL 且命中对应的检查项。
//
// 做法：在临时目录里搭一个最小仓库骨架，直接进程内调用真实深模块接口
// `verifyFootprint`（不再拷贝脚本起子进程），改动只发生在临时目录，不碰真实仓库。

import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

import { verifyFootprint } from "../scripts/knowledge-compiler/verify.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const WIKI_ROOT = path.join(REPO_ROOT, "wiki");
const SYNC_SCRIPT_SOURCE = path.join(REPO_ROOT, "site/scripts/sync-history-data.mjs");
const REAL_JSON = path.join(WIKI_ROOT, "06_Exports/json");
const REAL_PEOPLE = path.join(WIKI_ROOT, "wiki/entities/people");
const REAL_SOURCES = path.join(WIKI_ROOT, "wiki/sources");
const PERSON_ID = "person_li_bai";

// 临时骨架：真实人物/诗产物（导出侧与 site 侧各一份，逐字节一致）+ 对应 wiki 人物页与诗目页。
async function withFixture(fn) {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "hm-verify-footprint-"));
  try {
    const wikiRoot = path.join(rootDir, "wiki");
    const exportDir = path.join(wikiRoot, "06_Exports/json");
    const siteDir = path.join(rootDir, "site/public/data/generated");
    const syncDir = path.join(rootDir, "site/scripts");
    const peopleDir = path.join(wikiRoot, "wiki/entities/people");
    const sourcesDir = path.join(wikiRoot, "wiki/sources");
    await mkdir(exportDir, { recursive: true });
    await mkdir(siteDir, { recursive: true });
    await mkdir(syncDir, { recursive: true });
    await mkdir(peopleDir, { recursive: true });
    await mkdir(sourcesDir, { recursive: true });

    // 复制 sync-history-data.mjs 以触发 verifyFootprint 第 8 项的「白名单已含 poem_」硬校验分支。
    await cp(SYNC_SCRIPT_SOURCE, path.join(syncDir, "sync-history-data.mjs"));

    const person = await readJson(path.join(REAL_JSON, `${PERSON_ID}.json`));
    const names = [`${PERSON_ID}.json`, ...person.poem_ids.map((id) => `${id}.json`)];
    for (const name of names) {
      await cp(path.join(REAL_JSON, name), path.join(exportDir, name));
      await cp(path.join(REAL_JSON, name), path.join(siteDir, name));
    }

    const personMdName = `${person.name}.md`;
    const catalogMdName = `${person.name}-诗目与系年.md`;
    await cp(path.join(REAL_PEOPLE, personMdName), path.join(peopleDir, personMdName));
    await cp(path.join(REAL_SOURCES, catalogMdName), path.join(sourcesDir, catalogMdName));

    await fn({ rootDir, wikiRoot, exportDir, siteDir, peopleDir, sourcesDir, names, person });
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

async function writeJsonBothSides(dirs, name, value) {
  const body = `${JSON.stringify(value, null, 2)}\n`;
  await writeFile(path.join(dirs.exportDir, name), body, "utf8");
  await writeFile(path.join(dirs.siteDir, name), body, "utf8");
}

async function runVerify(rootDir, args) {
  const strict = args.includes("--strict");
  const id = args.find((arg) => !arg.startsWith("--"));
  const wikiRoot = path.join(rootDir, "wiki");
  const report = await verifyFootprint(id, {
    strict,
    wikiRoot,
    outputDir: path.join(wikiRoot, "06_Exports/json"),
    siteDir: path.join(rootDir, "site/public/data/generated"),
  });
  const text = report.format();
  return {
    code: report.exitCode,
    stdout: report.exitCode === 2 ? "" : text,
    stderr: report.exitCode === 2 ? text : "",
  };
}

const outputOf = (result) => `${result.stdout}${result.stderr}`;

// ---------------------------------------------------------------- 真实产物

test("真实产物 + 已同步副本 → --strict PASS", async () => {
  await withFixture(async ({ rootDir }) => {
    const result = await runVerify(rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 0, output);
    assert.match(output, /RESULT: PASS/);
    assert.ok(
      output.split("\n").some((line) => line.includes("✓") && line.includes("site 同步副本")),
      `应通过逐字节比对，实际输出：${output}`,
    );
    assert.ok(
      output.split("\n").some((line) => line.includes("✓") && line.includes("诗目与系年")),
      `应通过第 9 项诗目与系年单向机检，实际输出：${output}`,
    );
  });
});

test("无参全量校验遍历全部 has_footprint=true 诗人；缺失 outputDir 返回退出码 2；siteDir: null 跳过同步核对", async () => {
  await withFixture(async (dirs) => {
    const passAll = await runVerify(dirs.rootDir, ["--strict"]);
    assert.equal(passAll.code, 0, outputOf(passAll));
    assert.match(outputOf(passAll), /RESULT: PASS/);
    assert.match(outputOf(passAll), /person_li_bai/);

    const noSync = await verifyFootprint("li_bai", {
      strict: true,
      wikiRoot: dirs.wikiRoot,
      outputDir: dirs.exportDir,
      siteDir: null,
    });
    assert.equal(noSync.ok, true, noSync.format());
    assert.ok(!noSync.checks.some((c) => c.label === "site 同步副本"), "siteDir: null 应跳过同步比对");

    const missingOut = await verifyFootprint(PERSON_ID, {
      wikiRoot: dirs.wikiRoot,
      outputDir: path.join(dirs.rootDir, "nonexistent-exports"),
      siteDir: null,
    });
    assert.equal(missingOut.exitCode, 2);

    const badPerson = { ...dirs.person, search_keys: [] };
    await writeJsonBothSides(dirs, `${PERSON_ID}.json`, badPerson);
    const failAll = await runVerify(dirs.rootDir, ["--strict"]);
    assert.equal(failAll.code, 1, outputOf(failAll));
    assert.match(outputOf(failAll), /RESULT: FAIL/);
    assert.match(outputOf(failAll), /search_keys/);
  });
});

// ---------------------------------------------------------------- 第 5 条：低可信站不连线

test("connects=false 的站坐标仍出现在 route 里 → FAIL，命中第 5 条", async () => {
  await withFixture(async (dirs) => {
    const person = dirs.person;
    person.stops[1].connects = false;
    await writeJsonBothSides(dirs, `${PERSON_ID}.json`, person);

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.match(output, /RESULT: FAIL/);
    assert.ok(
      output.split("\n").some((line) => line.includes("✗") && line.includes("低可信站不连线")),
      `应命中「低可信站不连线」，实际输出：${output}`,
    );
    assert.ok(
      output.includes("stops[1].place"),
      `错误信息应带字段路径 stops[1].place，实际输出：${output}`,
    );
  });
});

// ---------------------------------------------------------------- 第 6 条：只允许 MultiLineString

test("route geometry 改成裸 LineString → FAIL，命中第 6 条", async () => {
  await withFixture(async (dirs) => {
    const person = dirs.person;
    const feature = person.route.features[0];
    feature.geometry = {
      type: "LineString",
      coordinates: feature.geometry.coordinates[0],
    };
    await writeJsonBothSides(dirs, `${PERSON_ID}.json`, person);

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.ok(
      output.split("\n").some((line) => line.includes("✗") && line.includes("route 几何线型")),
      `应命中「route 几何线型」，实际输出：${output}`,
    );
    assert.ok(
      output.includes("route.features[0].geometry.type"),
      `错误信息应带字段路径 route.features[0].geometry.type，实际输出：${output}`,
    );
  });
});

// ---------------------------------------------------------------- 第 4 条：全角标点

test("诗行末标点改成半角逗号 → FAIL，命中第 4 条", async () => {
  await withFixture(async (dirs) => {
    const name = "poem_emei_shan_yue_ge_li_bai.json";
    const poem = await readJson(path.join(dirs.exportDir, name));
    poem.lines[0] = "峨眉山月半轮秋,";
    await writeJsonBothSides(dirs, name, poem);

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.ok(
      output
        .split("\n")
        .some((line) => line.includes("✗") && line.includes("诗正文 poem_emei_shan_yue_ge_li_bai")),
      `应命中「诗正文」失败项，实际输出：${output}`,
    );
    assert.ok(output.includes("第 1 行"), `错误信息应指出第 1 行，实际输出：${output}`);
    assert.ok(
      output.includes("lines[0]"),
      `错误信息应带字段路径 lines[0]，实际输出：${output}`,
    );
  });
});

// ---------------------------------------------------------------- 第 9 条：base_text 判据

test("base_text 写「底本…待核对」（不含「汇编」）→ 仍应 PASS", async () => {
  await withFixture(async (dirs) => {
    const name = "poem_emei_shan_yue_ge_li_bai.json";
    const poem = await readJson(path.join(dirs.exportDir, name));
    poem.base_text = "底本：唐诗三百首（PDF 未到位，待逐字核对）";
    await writeJsonBothSides(dirs, name, poem);

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 0, output);
    assert.match(output, /RESULT: PASS/);
  });
});

test("base_text 为空 → FAIL（不得因为含「核对」就放行）", async () => {
  await withFixture(async (dirs) => {
    const name = "poem_emei_shan_yue_ge_li_bai.json";
    const poem = await readJson(path.join(dirs.exportDir, name));
    poem.base_text = "";
    await writeJsonBothSides(dirs, name, poem);

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.ok(
      output.split("\n").some((line) => line.includes("✗") && line.includes("base_text")),
      `应命中 base_text 失败项，实际输出：${output}`,
    );
  });
});

// ---------------------------------------------------------------- 第 4 条：底本内外与核对状态（SPEC 0003）

test("底本外仍写「已逐字核对」→ FAIL（不得冒充核对过）", async () => {
  await withFixture(async (dirs) => {
    const name = "poem_emei_shan_yue_ge_li_bai.json";
    const poem = await readJson(path.join(dirs.exportDir, name));
    poem.base_text = "非 75+80 底本，正文据《全唐诗》卷一百六十二网络版，已逐字核对 2026-12-12";
    await writeJsonBothSides(dirs, name, poem);

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.match(output, /RESULT: FAIL/);
    assert.ok(
      output
        .split("\n")
        .some((line) => line.includes("✗") && line.includes("诗正文 poem_emei_shan_yue_ge_li_bai")),
      `应命中「诗正文」失败项，实际输出：${output}`,
    );
    assert.ok(
      output.includes("不得写「已逐字核对」"),
      `错误信息应指出底本外不得写「已逐字核对」，实际输出：${output}`,
    );
  });
});

test("底本外漏写「待逐字核对」→ FAIL", async () => {
  await withFixture(async (dirs) => {
    const name = "poem_emei_shan_yue_ge_li_bai.json";
    const poem = await readJson(path.join(dirs.exportDir, name));
    poem.base_text = "非 75+80 底本，正文据《全唐诗》卷一百六十二网络版，核对中";
    await writeJsonBothSides(dirs, name, poem);

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.ok(
      output.includes("必须写「待逐字核对」"),
      `错误信息应指出底本外必须写「待逐字核对」，实际输出：${output}`,
    );
  });
});

test("底本内写「已逐字核对」但缺印刷页码 → FAIL（不得用 PDF 页序冒充）", async () => {
  await withFixture(async (dirs) => {
    const name = "poem_emei_shan_yue_ge_li_bai.json";
    const poem = await readJson(path.join(dirs.exportDir, name));
    poem.base_text = "75+80 汇编（部编版二年级上册），已逐字核对 2026-12-12";
    await writeJsonBothSides(dirs, name, poem);

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.ok(
      output.includes("必须带印刷页码"),
      `错误信息应指出「已逐字核对」必须带印刷页码，实际输出：${output}`,
    );
  });
});

test("合规的底本外「待逐字核对」→ PASS", async () => {
  await withFixture(async (dirs) => {
    const name = "poem_emei_shan_yue_ge_li_bai.json";
    const poem = await readJson(path.join(dirs.exportDir, name));
    poem.base_text = "非 75+80 底本，正文据《全唐诗》卷一百六十二网络版，待逐字核对";
    await writeJsonBothSides(dirs, name, poem);

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 0, output);
    assert.match(output, /RESULT: PASS/);
  });
});

test("合规的底本内「已逐字核对 + p.页码」→ PASS（印刷页码不必是 PDF 页序）", async () => {
  await withFixture(async (dirs) => {
    const name = "poem_emei_shan_yue_ge_li_bai.json";
    const poem = await readJson(path.join(dirs.exportDir, name));
    poem.base_text = "75+80 汇编 p.186（75+80 拓展篇目），已逐字核对 2026-12-12";
    await writeJsonBothSides(dirs, name, poem);

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 0, output);
    assert.match(output, /RESULT: PASS/);
  });
});

// ---------------------------------------------------------------- 第 1/2/3/7 条

test("search_keys 首项不是 name → FAIL，命中第 1 条", async () => {
  await withFixture(async (dirs) => {
    const person = dirs.person;
    person.search_keys = ["太白", "李白"];
    await writeJsonBothSides(dirs, `${PERSON_ID}.json`, person);

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.ok(
      output.split("\n").some((line) => line.includes("✗") && line.includes("search_keys")),
      `应命中 search_keys，实际输出：${output}`,
    );
    assert.ok(
      output.includes("search_keys[0]"),
      `错误信息应带字段路径 search_keys[0]，实际输出：${output}`,
    );
  });
});

test("站点坐标越界（lat=60）→ FAIL，命中第 2 条", async () => {
  await withFixture(async (dirs) => {
    const person = dirs.person;
    const idx = person.stops.findIndex((stop) => stop.place?.name === "江夏");
    assert.ok(idx >= 0, "真实产物应含 727 江夏站");
    person.stops[idx].place.lat = 60;
    await writeJsonBothSides(dirs, `${PERSON_ID}.json`, person);

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.ok(
      output
        .split("\n")
        .some((line) => line.includes("✗") && line.includes("站点 727 江夏 坐标")),
      `应命中站点坐标，实际输出：${output}`,
    );
    assert.ok(
      output.includes(`stops[${idx}].place.lng/lat`),
      `错误信息应带字段路径 stops[${idx}].place，实际输出：${output}`,
    );
  });
});

test("诗页 author_id 与人物不符 → FAIL，命中第 3 条", async () => {
  await withFixture(async (dirs) => {
    const name = "poem_emei_shan_yue_ge_li_bai.json";
    const poem = await readJson(path.join(dirs.exportDir, name));
    poem.author_id = "person_du_fu";
    await writeJsonBothSides(dirs, name, poem);

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.ok(
      output
        .split("\n")
        .some((line) => line.includes("✗") && line.includes("站点 724 渝州 的诗页")),
      `应命中站点诗页，实际输出：${output}`,
    );
    assert.ok(
      output.includes("06_Exports/json/poem_emei_shan_yue_ge_li_bai.json"),
      `错误信息应带诗页相对路径，实际输出：${output}`,
    );
  });
});

test("solid 段跨过 connects=false 的站 → FAIL，命中第 7 条", async () => {
  await withFixture(async (dirs) => {
    const person = dirs.person;
    assert.ok(person.stops.length >= 3, "真实产物至少 3 站");
    // 首尾之间的中间站全部改为不可连线，但 route 仍画一条首→尾的实线（跨过它们）。
    for (let i = 1; i < person.stops.length - 1; i += 1) {
      person.stops[i].connects = false;
    }
    const firstPlace = person.stops[0].place;
    const lastPlace = person.stops.at(-1).place;
    person.route.features = [
      {
        type: "Feature",
        properties: { segment: "solid" },
        geometry: {
          type: "MultiLineString",
          coordinates: [
            [
              [firstPlace.lng, firstPlace.lat],
              [lastPlace.lng, lastPlace.lat],
            ],
          ],
        },
      },
    ];
    await writeJsonBothSides(dirs, `${PERSON_ID}.json`, person);

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.ok(
      output.split("\n").some((line) => line.includes("✗") && line.includes("分段与站点对齐")),
      `应命中分段与站点对齐，实际输出：${output}`,
    );
    assert.ok(
      output.includes("在 stops 中不相邻"),
      `错误信息应指出跨过不可连线站，实际输出：${output}`,
    );
  });
});

test("产物不是合法 JSON → 退出码 1 且末行是 RESULT: FAIL（不栈崩）", async () => {
  await withFixture(async (dirs) => {
    const file = path.join(dirs.exportDir, `${PERSON_ID}.json`);
    await writeFile(file, "{ not json", "utf8");

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.match(output, /RESULT: FAIL/);
    assert.ok(
      !output.includes("SyntaxError"),
      `不应把 JSON 语法错误栈直接抛给用户，实际输出：${output}`,
    );
  });
});

// ---------------------------------------------------------------- 第 8 条：逐字节

test("site 侧副本与导出产物不一致 → FAIL，命中第 8 条", async () => {
  await withFixture(async (dirs) => {
    const file = path.join(dirs.siteDir, `${PERSON_ID}.json`);
    const body = await readFile(file, "utf8");
    await writeFile(file, `${body} `, "utf8");

    const result = await runVerify(dirs.rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.ok(
      output.split("\n").some((line) => line.includes("✗") && line.includes("site 同步副本")),
      `应命中「site 同步副本」，实际输出：${output}`,
    );
  });
});

// ---------------------------------------------------------------- 第 9 条：诗目与系年单向机检（§10.9）

test("poem_ids 中某诗不在诗目表 poem_id 列 → FAIL，命中第 9 条", async () => {
  await withFixture(async ({ rootDir, sourcesDir, person }) => {
    const catalogFile = path.join(sourcesDir, `${person.name}-诗目与系年.md`);
    const before = await readFile(catalogFile, "utf8");
    const after = before
      .split("\n")
      .filter((line) => !line.includes("poem_zao_fa_baidicheng_li_bai"))
      .join("\n");
    assert.notEqual(after, before, "fixture 诗目页应含早发白帝城行");
    await writeFile(catalogFile, after, "utf8");

    const result = await runVerify(rootDir, [PERSON_ID]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.match(output, /RESULT: FAIL/);
    assert.ok(
      output.split("\n").some((line) => line.includes("✗") && line.includes("诗目与系年")),
      `应命中「诗目与系年」硬失败，实际输出：${output}`,
    );
    assert.ok(
      output.includes("poem_zao_fa_baidicheng_li_bai"),
      `错误信息应指出缺失的 poem_id，实际输出：${output}`,
    );
    assert.ok(
      output.includes("wiki/wiki/sources/李白-诗目与系年.md"),
      `错误信息应带诗目页相对路径，实际输出：${output}`,
    );
  });
});

// 按 poem_id 定位诗目表的行并整体重写——不写死行内年份：
// T19.7 把「无年份」的行回填成代表年，写死 "\u2014 | \u2014 | 写作地待考 | \u2014" 的 fixture 会失配。
function catalogRowIndex(lines, poemId) {
  return lines.findIndex(
    (line) => line.startsWith("|") && line.split("|")[2]?.trim() === poemId,
  );
}

function readCatalogCells(line) {
  return line.split("|").slice(1, -1).map((cell) => cell.trim());
}

function renderCatalogRow(cells) {
  return "| " + cells.join(" | ") + " |";
}

test("poem_ids 中某诗在诗目表被标「待考」→ FAIL，命中第 9 条", async () => {
  await withFixture(async ({ rootDir, sourcesDir, person }) => {
    const catalogFile = path.join(sourcesDir, `${person.name}-诗目与系年.md`);
    const before = await readFile(catalogFile, "utf8");
    const lines = before.split("\n");
    const index = catalogRowIndex(lines, "poem_gu_lang_yue_xing_li_bai");
    assert.ok(index >= 0, "fixture 诗目页应含《古朗月行（节选）》一行");
    const cells = readCatalogCells(lines[index]);
    cells[6] = "待考"; // 「足迹」列
    lines[index] = renderCatalogRow(cells);
    await writeFile(catalogFile, lines.join("\n"), "utf8");

    const result = await runVerify(rootDir, [PERSON_ID]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.match(output, /RESULT: FAIL/);
    assert.ok(
      output.split("\n").some((line) => line.includes("✗") && line.includes("诗目与系年")),
      `应命中「诗目与系年」硬失败，实际输出：${output}`,
    );
    assert.ok(
      output.includes("poem_gu_lang_yue_xing_li_bai") && output.includes("待考"),
      `错误信息应指出被标待考的 poem_id，实际输出：${output}`,
    );
  });
});

test("诗目表表头不是 §10.3 固定 8 列（如误写成「写作地」）→ FAIL 并列出实际表头", async () => {
  await withFixture(async ({ rootDir, sourcesDir, person }) => {
    const catalogFile = path.join(sourcesDir, `${person.name}-诗目与系年.md`);
    const before = await readFile(catalogFile, "utf8");
    const validHeader = "| 诗题 | poem_id | 年份 | 年份可信度 | 写作时地 | place_id | 足迹 | 依据与异说 |";
    const badHeader = "| 诗题 | poem_id | 年份 | 年份可信度 | 写作地 | place_id | 足迹 |";
    assert.ok(before.includes(validHeader), "fixture 诗目页应含标准 8 列表头");
    await writeFile(catalogFile, before.replace(validHeader, badHeader), "utf8");

    const result = await runVerify(rootDir, [PERSON_ID]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.match(output, /RESULT: FAIL/);
    assert.ok(
      output.split("\n").some((line) => line.includes("✗") && line.includes("诗目与系年")),
      `应命中「诗目与系年」表头硬失败，实际输出：${output}`,
    );
    assert.ok(
      output.includes("诗题 | poem_id | 年份 | 年份可信度 | 写作地 | place_id | 足迹"),
      `错误信息应列出实际表头，实际输出：${output}`,
    );
  });
});

test("诗目页缺少「## 诗目与系年」或表格结构损坏（缺分隔行 / 列数不等于 8）→ FAIL", async () => {
  // 子例 1：数据行列数不是 8（单元格内出现未转义 | 或漏列，导致列错位）
  await withFixture(async ({ rootDir, sourcesDir, person }) => {
    const catalogFile = path.join(sourcesDir, `${person.name}-诗目与系年.md`);
    const before = await readFile(catalogFile, "utf8");
    const lines = before.split("\n");
    const index = catalogRowIndex(lines, "poem_gu_lang_yue_xing_li_bai");
    assert.ok(index >= 0, "fixture 诗目页应含《古朗月行（节选）》一行");
    const cells = readCatalogCells(lines[index]);
    cells.splice(5, 2); // 去掉 place_id 与「依据与异说」，列数不再是 8
    lines[index] = renderCatalogRow(cells);
    await writeFile(catalogFile, lines.join("\n"), "utf8");

    const result = await runVerify(rootDir, [PERSON_ID]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.ok(
      output.split("\n").some((line) => line.includes("✗") && line.includes("诗目与系年")),
      `列数损坏应 FAIL，实际输出：${output}`,
    );
  });

  // 子例 2：缺 GFM 分隔行（| --- | ... |），不得静默吞掉第一行数据
  await withFixture(async ({ rootDir, sourcesDir, person }) => {
    const catalogFile = path.join(sourcesDir, `${person.name}-诗目与系年.md`);
    const before = await readFile(catalogFile, "utf8");
    const after = before
      .split("\n")
      .filter((line) => !line.startsWith("| --- |"))
      .join("\n");
    await writeFile(catalogFile, after, "utf8");

    const result = await runVerify(rootDir, [PERSON_ID]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.match(output, /分隔行|解析失败/);
  });

  // 子例 3：「足迹」列写非法取值（如「待定」冒充，试图绕过「待考」拦截）→ FAIL
  await withFixture(async ({ rootDir, sourcesDir, person }) => {
    const catalogFile = path.join(sourcesDir, `${person.name}-诗目与系年.md`);
    const before = await readFile(catalogFile, "utf8");
    await writeFile(
      catalogFile,
      before.replace("| place_yangzhou | 进 |", "| place_yangzhou | 待定 |"),
      "utf8",
    );

    const result = await runVerify(rootDir, [PERSON_ID]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.ok(
      output.split("\n").some((line) => line.includes("✗") && line.includes("诗目与系年")),
      `非法「足迹」取值应 FAIL，实际输出：${output}`,
    );
  });

  // 子例 4：末尾行漏写开头 "|"（不得静默截断丢行）→ FAIL
  await withFixture(async ({ rootDir, sourcesDir, person }) => {
    const catalogFile = path.join(sourcesDir, `${person.name}-诗目与系年.md`);
    const before = await readFile(catalogFile, "utf8");
    await writeFile(
      catalogFile,
      before.replace(
        "| 古朗月行（节选） |",
        "古朗月行（节选） |",
      ),
      "utf8",
    );

    const result = await runVerify(rootDir, [PERSON_ID]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.match(output, /首尾 "\|"/);
  });

  // 子例 5：GFM 单短横分隔行（| - | ... |）合法 → --strict PASS
  await withFixture(async ({ rootDir, sourcesDir, person }) => {
    const catalogFile = path.join(sourcesDir, `${person.name}-诗目与系年.md`);
    const before = await readFile(catalogFile, "utf8");
    await writeFile(
      catalogFile,
      before.replace(
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
        "| - | -- | - | :-- | --: | :-: | - | --- |",
      ),
      "utf8",
    );

    const result = await runVerify(rootDir, [PERSON_ID, "--strict"]);
    assert.equal(result.code, 0, outputOf(result));
  });
});

test("骨架站行（诗题=—）：合法行 --strict PASS 且不误报 WARN；违反不变量（带 poem_id / 非进 / 诗行 poem_id=—）→ FAIL", async () => {
  // 合法骨架站行：诗题=—、poem_id=—、足迹=进（§10.5）→ --strict 0 提醒 PASS
  await withFixture(async ({ rootDir, sourcesDir, person }) => {
    const catalogFile = path.join(sourcesDir, `${person.name}-诗目与系年.md`);
    const before = await readFile(catalogFile, "utf8");
    const target = "| 早发白帝城 | poem_zao_fa_baidicheng_li_bai | 759 | high | 白帝城 | place_baidicheng | 进 |";
    const skeletonRow =
      "| — | — | 742 | high | 长安 | place_changan | 进 | 天宝元年奉诏入京供奉翰林 |\n" + target;
    await writeFile(catalogFile, before.replace(target, skeletonRow), "utf8");

    const result = await runVerify(rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 0, output);
    assert.match(output, /RESULT: PASS/);
  });

  // 损坏 1：骨架站行（诗题=—）填了真实 poem_id → FAIL
  await withFixture(async ({ rootDir, sourcesDir, person }) => {
    const catalogFile = path.join(sourcesDir, `${person.name}-诗目与系年.md`);
    const before = await readFile(catalogFile, "utf8");
    const target = "| 早发白帝城 | poem_zao_fa_baidicheng_li_bai | 759 | high | 白帝城 | place_baidicheng | 进 |";
    const badSkeleton =
      "| — | poem_extra_li_bai | 742 | high | 长安 | place_changan | 进 | 骨架站误填诗 id |\n" + target;
    await writeFile(catalogFile, before.replace(target, badSkeleton), "utf8");

    const result = await runVerify(rootDir, [PERSON_ID]);
    assert.equal(result.code, 1, outputOf(result));
  });

  // 损坏 2：骨架站行（诗题=—）「足迹」不是「进」→ FAIL
  await withFixture(async ({ rootDir, sourcesDir, person }) => {
    const catalogFile = path.join(sourcesDir, `${person.name}-诗目与系年.md`);
    const before = await readFile(catalogFile, "utf8");
    const target = "| 早发白帝城 | poem_zao_fa_baidicheng_li_bai | 759 | high | 白帝城 | place_baidicheng | 进 |";
    const badSkeleton =
      "| — | — | 742 | high | 长安 | place_changan | 不进 | 骨架站足迹只能是进 |\n" + target;
    await writeFile(catalogFile, before.replace(target, badSkeleton), "utf8");

    const result = await runVerify(rootDir, [PERSON_ID]);
    assert.equal(result.code, 1, outputOf(result));
  });

  // 损坏 3：普通诗行（诗题≠—）把 poem_id 写成「—」→ FAIL（不得借骨架占位符绕过机检）
  await withFixture(async ({ rootDir, sourcesDir, person }) => {
    const catalogFile = path.join(sourcesDir, `${person.name}-诗目与系年.md`);
    const before = await readFile(catalogFile, "utf8");
    const target = "| 早发白帝城 | poem_zao_fa_baidicheng_li_bai | 759 | high | 白帝城 | place_baidicheng | 进 |";
    const badPoemRow =
      "| 蜀道难 | — | 742 | low | 长安 | place_changan | 不进 | 诗行漏写 poem_id |\n" + target;
    await writeFile(catalogFile, before.replace(target, badPoemRow), "utf8");

    const result = await runVerify(rootDir, [PERSON_ID]);
    assert.equal(result.code, 1, outputOf(result));
  });
});

test("诗目表有真实 poem_id 但不在 poem_ids → 非 strict 为 WARN（PASS），--strict 升级为 FAIL", async () => {
  await withFixture(async ({ rootDir, sourcesDir, person }) => {
    const catalogFile = path.join(sourcesDir, `${person.name}-诗目与系年.md`);
    const before = await readFile(catalogFile, "utf8");
    const lines = before.split("\n");
    const index = catalogRowIndex(lines, "poem_gu_lang_yue_xing_li_bai");
    assert.ok(index >= 0, "fixture 诗目页应含《古朗月行（节选）》一行");
    lines.splice(
      index,
      0,
      "| 蜀道难 | poem_shu_dao_nan_li_bai | — | — | 写作地待考 | — | 待考 | 系年存异说，尚未录诗 |",
    );
    await writeFile(catalogFile, lines.join("\n"), "utf8");

    const normal = await runVerify(rootDir, [PERSON_ID]);
    const normalOut = outputOf(normal);
    assert.equal(normal.code, 0, normalOut);
    assert.match(normalOut, /RESULT: PASS/);
    assert.ok(
      normalOut
        .split("\n")
        .some(
          (line) =>
            line.includes("!") &&
            line.includes("诗目与系年") &&
            line.includes("poem_shu_dao_nan_li_bai"),
        ),
      `非 strict 下应输出「! 诗目与系年」并列出多出的 poem_id，实际输出：${normalOut}`,
    );

    const strictResult = await runVerify(rootDir, [PERSON_ID, "--strict"]);
    const strictOut = outputOf(strictResult);
    assert.equal(strictResult.code, 1, strictOut);
    assert.match(strictOut, /RESULT: FAIL/);
  });
});

test("人物页有站点但找不到对应诗目页 → 两种模式都 FAIL（SPEC 0005：诗目表是系年唯一权威）", async () => {
  await withFixture(async ({ rootDir, sourcesDir, person }) => {
    await rm(path.join(sourcesDir, `${person.name}-诗目与系年.md`));

    const normal = await runVerify(rootDir, [PERSON_ID]);
    const normalOut = outputOf(normal);
    assert.equal(normal.code, 1, normalOut);
    assert.match(normalOut, /RESULT: FAIL/);
    assert.ok(
      normalOut.includes("wiki/wiki/sources/李白-诗目与系年.md"),
      `缺失诗目页应报错并带路径，实际输出：${normalOut}`,
    );

    const strictResult = await runVerify(rootDir, [PERSON_ID, "--strict"]);
    const strictOut = outputOf(strictResult);
    assert.equal(strictResult.code, 1, strictOut);
    assert.match(strictOut, /RESULT: FAIL/);
  });
});

test("人物页缺失 → FAIL（不栈崩）；零站人物有诗无诗目页 → --strict FAIL", async () => {
  // 子例 1：人物页 wiki/wiki/entities/people/<name>.md 缺失 → FAIL，不抛 ENOENT 栈
  await withFixture(async ({ rootDir, peopleDir, person }) => {
    await rm(path.join(peopleDir, `${person.name}.md`));

    const result = await runVerify(rootDir, [PERSON_ID]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.match(output, /RESULT: FAIL/);
    assert.ok(!output.includes("ENOENT"), `不应抛裸 ENOENT 栈，实际输出：${output}`);
    assert.ok(
      output.includes("wiki/wiki/entities/people/李白.md"),
      `错误信息应带人物页相对路径，实际输出：${output}`,
    );
  });

  // 子例 2：零站人物但录了诗、未建诗目页 → --strict FAIL（SPEC 0005：录诗就必须有诗目表）
  await withFixture(async (dirs) => {
    const { rootDir, peopleDir, sourcesDir, person } = dirs;
    await rm(path.join(sourcesDir, `${person.name}-诗目与系年.md`));

    const personMdFile = path.join(peopleDir, `${person.name}.md`);
    const before = await readFile(personMdFile, "utf8");
    const cut = before.indexOf("## 足迹");
    await writeFile(personMdFile, `${before.slice(0, cut).trimEnd()}\n`, "utf8");

    person.has_footprint = false;
    person.stops = [];
    person.route = { type: "FeatureCollection", features: [] };
    await writeJsonBothSides(dirs, `${PERSON_ID}.json`, person);

    const result = await runVerify(rootDir, [PERSON_ID, "--strict"]);
    const output = outputOf(result);
    assert.equal(result.code, 1, output);
    assert.match(output, /RESULT: FAIL/);
    assert.ok(
      output.includes("wiki/wiki/sources/李白-诗目与系年.md"),
      `零站但仍录了诗、缺诗目页时应报错并带路径，实际输出：${output}`,
    );
  });
});
