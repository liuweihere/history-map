// 回归测试：足迹验收器（wiki/scripts/verify-footprint-export.mjs）的判断逻辑。
//
// 背景：验收器是「假数据能不能绿」的最后一道闸。它自己写错时不会报错，
// 只会让坏产物通过——比导出器写错更危险。本测试把 §5.1 的关键判定固定下来：
// 真实产物必须 PASS，而每一类坏数据必须 FAIL 且命中对应的检查项。
//
// 做法：在临时目录里搭一个最小仓库骨架（wiki/scripts + wiki/06_Exports/json +
// site/scripts + site/public/data/generated），把验收器本身复制进去，再把真实
// 导出产物复制成 fixture。脚本按自身 __dirname 定位根目录，因此跑的是**真实
// 脚本**，不是测试里重写的另一份逻辑；改动只发生在临时目录，不碰真实仓库。
//
// 为什么 site 侧要放一份与源一致的副本：T3 阶段同步白名单（T4）还没加
// poem_/person_，真实 site/public/data/generated 下没有足迹副本；本测试直接
// 构造「已同步」的终态，避免依赖 T4 的进度，同时覆盖第 8 项逐字节比对。

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const WIKI_ROOT = path.join(REPO_ROOT, "wiki");
const SCRIPT_SOURCE = path.join(WIKI_ROOT, "scripts/verify-footprint-export.mjs");
const SYNC_SCRIPT_SOURCE = path.join(REPO_ROOT, "site/scripts/sync-history-data.mjs");
const REAL_JSON = path.join(WIKI_ROOT, "06_Exports/json");
const PERSON_ID = "person_li_bai";

// 临时骨架：脚本 + 真实人物/诗产物（导出侧与 site 侧各一份，逐字节一致）。
async function withFixture(fn) {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "hm-verify-footprint-"));
  try {
    const exportDir = path.join(rootDir, "wiki/06_Exports/json");
    const siteDir = path.join(rootDir, "site/public/data/generated");
    const scriptDir = path.join(rootDir, "wiki/scripts");
    const syncDir = path.join(rootDir, "site/scripts");
    await mkdir(exportDir, { recursive: true });
    await mkdir(siteDir, { recursive: true });
    await mkdir(scriptDir, { recursive: true });
    await mkdir(syncDir, { recursive: true });

    await cp(SCRIPT_SOURCE, path.join(scriptDir, "verify-footprint-export.mjs"));
    await cp(SYNC_SCRIPT_SOURCE, path.join(syncDir, "sync-history-data.mjs"));

    const person = await readJson(path.join(REAL_JSON, `${PERSON_ID}.json`));
    const names = [`${PERSON_ID}.json`, ...person.poem_ids.map((id) => `${id}.json`)];
    for (const name of names) {
      await cp(path.join(REAL_JSON, name), path.join(exportDir, name));
      await cp(path.join(REAL_JSON, name), path.join(siteDir, name));
    }

    await fn({ rootDir, exportDir, siteDir, names, person });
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
  const script = path.join(rootDir, "wiki/scripts/verify-footprint-export.mjs");
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [script, ...args], {
      encoding: "utf8",
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    return {
      code: error.code ?? 1,
      stdout: error.stdout ?? "",
      stderr: error.stderr ?? "",
    };
  }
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
  });
});

test("缺少参数 → 退出码 2（用法错误，不得与 FAIL 混淆）", async () => {
  await withFixture(async ({ rootDir }) => {
    const result = await runVerify(rootDir, []);
    assert.equal(result.code, 2, outputOf(result));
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
