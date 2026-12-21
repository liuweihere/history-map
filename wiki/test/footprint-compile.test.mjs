// 回归测试：诗与人物足迹编译层（spec 0001 §2.1 / §2.2 / §3.1–§3.4）的 fail-closed 分支。
//
// 背景：T2 给 export-history-data.ts 加了约 600 行足迹/诗编译逻辑。这些分支
// 违反时**必须抛错**（写坏数据比导出失败危险得多）；本测试把每一条固定下来，
// 防止日后重构时静默放行（T2 review 的 N6 项）。
//
// 做法照 site/test/export-data-loss-regression.test.mjs 的成熟模式：用
// mkdtemp 建临时仓库骨架，复制 runExport 会读的两棵目录（wiki/ + raw/），
// 再注入 outputDir 跑真实生产入口 runExport，不触碰真实 06_Exports/json。
// 每个用例只破坏一个点，其余数据保持合法，保证失败原因可归因。
//
// 注：Node 24 原生剥离 TypeScript 类型，因此直接 `node --test <本文件>` 即可
// 载入 export-history-data.ts，不需要 `--import tsx`（npm test 里是 tsx，
// 两种跑法都验证过）。fixture 必须包含真实故事源，因为故事编译发生在足迹
// 编译之前——缺故事源时会在故事阶段先抛 ENOENT，掩盖足迹分支。

import { test } from "node:test";
import assert from "node:assert/strict";
import { exportHistory } from "../scripts/knowledge-compiler/index.ts";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const WIKI_ROOT = path.join(REPO_ROOT, "wiki");
const REAL_JSON = path.join(WIKI_ROOT, "06_Exports/json");

const POEMS_REL = "wiki/entities/poems";
const PEOPLE_REL = "wiki/entities/people";
const PLACES_REL = "wiki/entities/places";
const LIBAI_REL = `${PEOPLE_REL}/李白.md`;
const YUZHOU_REL = `${PLACES_REL}/渝州.md`;

// 一份结构合法的诗页；每个用例只改一处。
const VALID_POEM = `---
type: poem
id: poem_test_one
title: 测试诗
author: 李白
author_id: person_li_bai
base_text: 75+80 汇编（待核对）
review_status: draft
child_ready: true
tags: [唐诗]
---

# 测试诗

## 原文

测试诗句一，
测试诗句二。
`;

// 临时仓库骨架：mkdtemp 成功后才两棵目录复制；任何一步失败都会清理临时目录。
async function withFixture(label, fn) {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), `hm-footprint-${label}-`));
  try {
    await cp(path.join(WIKI_ROOT, "wiki"), path.join(rootDir, "wiki"), { recursive: true });
    await cp(path.join(WIKI_ROOT, "raw"), path.join(rootDir, "raw"), { recursive: true });
    await fn(rootDir);
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
}

const outDirOf = (rootDir) => path.join(rootDir, "out");

// 清空诗目录只留一份指定诗页（诗编译先于足迹，诗错不会被足迹错掩盖）。
async function isolatePoem(rootDir, page) {
  const poemsDir = path.join(rootDir, POEMS_REL);
  await rm(poemsDir, { recursive: true, force: true });
  await mkdir(poemsDir, { recursive: true });
  await writeFile(path.join(poemsDir, "测试诗.md"), page, "utf8");
  return `${POEMS_REL}/测试诗.md`;
}

// 定点替换页面片段；替换不到直接失败，防止 fixture 悄悄过期导致用例假绿。
async function editPage(rootDir, relPath, from, to) {
  const file = path.join(rootDir, relPath);
  const before = await readFile(file, "utf8");
  assert.ok(before.includes(from), `fixture 里找不到待替换片段：${from}`);
  const after = before.replace(from, to);
  assert.notEqual(after, before);
  await writeFile(file, after, "utf8");
}

// 去掉全部人物页的 poem_ids 与「## 足迹」：模拟「这个仓库还没有任何足迹内容」。
// 不针对具体诗人，第二个、第三个诗人加入后依然成立。
async function stripFootprintsFromAllPeople(rootDir) {
  const dir = path.join(rootDir, PEOPLE_REL);
  const names = (await readdir(dir)).filter((name) => name.endsWith(".md"));
  for (const name of names) {
    const file = path.join(dir, name);
    const body = await readFile(file, "utf8");
    const cut = body.indexOf("## 足迹");
    const head = cut >= 0 ? body.slice(0, cut) : body;
    const stripped = head.replace(/^poem_ids: \[.*\]\n/m, "").trimEnd();
    await writeFile(file, `${stripped}\n`, "utf8");
  }
}

// 断言：抛错，且错误信息含相对路径与指定关键字（可归因、可定位）。
async function expectReject(rootDir, relPath, pattern, note) {
  await assert.rejects(
    () => exportHistory({ wikiRoot: rootDir, outputDir: outDirOf(rootDir), scope: "footprints" }),
    (error) => {
      assert.ok(error instanceof Error, `${note}：应抛 Error`);
      assert.ok(
        error.message.includes(relPath),
        `${note}：错误信息应含相对路径 ${relPath}，实际：${error.message}`,
      );
      assert.match(error.message, pattern, `${note}：错误关键字不匹配，实际：${error.message}`);
      return true;
    },
    note,
  );
}

// 捕获 exportHistory 的统计返回并转换为等价两行断言数组。
async function exportCapturingLog(rootDir, outputDir, scope = "all") {
  const res = await exportHistory({ wikiRoot: rootDir, outputDir, scope });
  return {
    res,
    lines: [
      `Exported ${res.counts.stories} history story bundle(s) successfully.`,
      `Exported ${res.counts.poems} poem(s) and ${res.counts.footprints} footprint(s).`,
    ],
  };
}

// ---------------------------------------------------------------- 诗页 fail-closed

for (const section of ["释义", "译文", "赏析", "注释"]) {
  test(`诗页出现禁止小节「## ${section}」→ 抛错`, async () => {
    await withFixture(`poem-forbidden-${section}`, async (rootDir) => {
      const relPath = await isolatePoem(
        rootDir,
        VALID_POEM.replace("## 原文", `## ${section}\n\n多余内容。\n\n## 原文`),
      );
      // 必须命中 FORBIDDEN 分支的专属措辞：仅断言「含 ## 释义」的话，删掉该分支后
      // 仍会被更宽的「只允许 ## 原文」守卫兜住，测试不会变红。
      await expectReject(
        rootDir,
        relPath,
        new RegExp(`出现禁止小节「## ${section}」`),
        `禁止小节 ${section}`,
      );
    });
  });
}

test("诗页出现其它多余小节（## 背景）→ 抛错", async () => {
  await withFixture("poem-extra-section", async (rootDir) => {
    const relPath = await isolatePoem(rootDir, `${VALID_POEM}\n## 背景\n\n这是多余的小节。\n`);
    await expectReject(rootDir, relPath, /只允许「## 原文」/, "多余小节");
  });
});

test("诗页缺「## 原文」→ 抛错", async () => {
  await withFixture("poem-missing-yuanwen", async (rootDir) => {
    const relPath = await isolatePoem(
      rootDir,
      `---
type: poem
id: poem_test_one
title: 测试诗
author: 李白
author_id: person_li_bai
base_text: 75+80 汇编（待核对）
---

# 测试诗
`,
    );
    await expectReject(rootDir, relPath, /缺少「## 原文」/, "缺原文小节");
  });
});

test("诗页「## 原文」正文为空 → 抛错", async () => {
  await withFixture("poem-empty-yuanwen", async (rootDir) => {
    const relPath = await isolatePoem(
      rootDir,
      VALID_POEM.replace("测试诗句一，\n测试诗句二。\n", "\n"),
    );
    await expectReject(rootDir, relPath, /正文为空/, "原文为空");
  });
});

test("诗页 type 不是 poem → 抛错", async () => {
  await withFixture("poem-bad-type", async (rootDir) => {
    const relPath = await isolatePoem(rootDir, VALID_POEM.replace("type: poem", "type: entity"));
    await expectReject(rootDir, relPath, /type 必须是 "poem"/, "type 非 poem");
  });
});

test("诗 id 含非法字符（路径穿越）→ 抛错", async () => {
  await withFixture("poem-bad-id", async (rootDir) => {
    const relPath = await isolatePoem(
      rootDir,
      VALID_POEM.replace("id: poem_test_one", "id: poem_a/../x"),
    );
    await expectReject(rootDir, relPath, /只能包含小写字母\/数字\/下划线/, "非法 id");
  });
});

// ---------------------------------------------------------------- 人物足迹 fail-closed

test("人物页含「## 足迹」但 type 不是 person → 抛错（T2 B1）", async () => {
  await withFixture("person-bad-type", async (rootDir) => {
    await editPage(rootDir, LIBAI_REL, "type: person", "type: entity");
    await expectReject(rootDir, LIBAI_REL, /type 必须是 "person"/, "足迹页 type 非 person");
  });
});

const HEADER_FULL =
  "| 年份 | 年份可信度 | 写作地 | place_id | 地点可信度 | 类型 | 诗 | 一句 |";
const HEADER_MISSING = "| 年份 | 年份可信度 | 写作地 | place_id | 地点可信度 | 类型 | 诗 |";
const HEADER_EXTRA =
  "| 年份 | 年份可信度 | 写作地 | place_id | 地点可信度 | 类型 | 诗 | 一句 | 备注 |";

for (const { label, actual } of [
  { label: "少一列", actual: HEADER_MISSING },
  { label: "多一列", actual: HEADER_EXTRA },
]) {
  test(`「## 足迹」表头${label} → 抛错并列出实际表头`, async () => {
    await withFixture(`footprint-header-${label}`, async (rootDir) => {
      await editPage(rootDir, LIBAI_REL, HEADER_FULL, actual);
      const actualHeaderText = actual
        .split("|")
        .map((cell) => cell.trim())
        .filter(Boolean)
        .join(" | ");
      await assert.rejects(
        () => exportHistory({ wikiRoot: rootDir, outputDir: outDirOf(rootDir), scope: "footprints" }),
        (error) => {
          assert.ok(error.message.includes(LIBAI_REL), `错误信息应含 ${LIBAI_REL}`);
          assert.match(error.message, /表头必须逐字为/);
          // 错误信息必须把「实际表头」贴出来，否则改表的人不知道该删/补哪一列。
          assert.ok(
            error.message.includes(actualHeaderText),
            `错误信息应列出实际表头，实际：${error.message}`,
          );
          return true;
        },
        `表头${label}`,
      );
    });
  });
}

test("站点年份倒序 → 抛错", async () => {
  await withFixture("footprint-year-desc", async (rootDir) => {
    // 取真实人物页里相邻的两行（724 渝州、725 天门山），换序即构成年份倒序。
    const row724 =
      "| 724 | high | 渝州（今重庆） | place_yuzhou | high | 诗文站 | poem_emei_shan_yue_ge_li_bai | 峨眉山月半轮秋，影入平羌江水流 |";
    const row725 =
      "| 725 | medium | 天门山（今安徽马鞍山） | place_tian_men_shan | high | 诗文站 | poem_wang_tian_men_shan_li_bai | 两岸青山相对出，孤帆一片日边来 |";
    await editPage(rootDir, LIBAI_REL, `${row724}\n${row725}`, `${row725}\n${row724}`);
    await expectReject(rootDir, LIBAI_REL, /严格升序且不重复/, "年份倒序");
  });
});

test("站点年份重复 → 抛错", async () => {
  await withFixture("footprint-year-dup", async (rootDir) => {
    await editPage(rootDir, LIBAI_REL, "| 727 | medium | 江夏（今武汉）", "| 724 | medium | 江夏（今武汉）");
    await expectReject(rootDir, LIBAI_REL, /严格升序且不重复/, "年份重复");
  });
});

test("站点 place_id 引用不存在的地点 → 抛错", async () => {
  await withFixture("footprint-place-missing", async (rootDir) => {
    await editPage(rootDir, LIBAI_REL, "| place_yuzhou |", "| place_nowhere |");
    await expectReject(rootDir, LIBAI_REL, /不在地点索引里/, "place_id 不存在");
  });
});

for (const { label, from, to } of [
  { label: "lat60", from: "lat: 29.56", to: "lat: 60" },
  { label: "lng200", from: "lng: 106.55", to: "lng: 200" },
]) {
  test(`站点坐标越界（${label}）→ 抛错`, async () => {
    await withFixture(`footprint-bbox-${label}`, async (rootDir) => {
      await editPage(rootDir, YUZHOU_REL, from, to);
      await expectReject(rootDir, LIBAI_REL, /坐标越界/, `坐标越界 ${label}`);
    });
  });
}

test("骨架站的「诗」列写了 poem_id（应写 —）→ 抛错", async () => {
  await withFixture("footprint-skeleton-with-poem", async (rootDir) => {
    await editPage(
      rootDir,
      LIBAI_REL,
      "| 759 | high | 白帝城（今重庆奉节） | place_baidicheng | high | 诗文站 |",
      "| 759 | high | 白帝城（今重庆奉节） | place_baidicheng | high | 骨架站 |",
    );
    await expectReject(rootDir, LIBAI_REL, /骨架站的「诗」列必须写「—」/, "骨架站写了诗");
  });
});

test("诗文站的诗不在人物页 poem_ids 里 → 抛错（T2 N3）", async () => {
  await withFixture("footprint-poem-not-in-ids", async (rootDir) => {
    await editPage(
      rootDir,
      LIBAI_REL,
      "poem_ids: [poem_emei_shan_yue_ge_li_bai, ",
      "poem_ids: [",
    );
    await expectReject(rootDir, LIBAI_REL, /未出现在本页 poem_ids 里/, "poem_ids 缺诗");
  });
});

// ---------------------------------------------------------------- 连线与降级语义

test("年份可信度 low 的站 connects=false，不进出线几何，且产生 dashed 段", async () => {
  await withFixture("footprint-low-stop", async (rootDir) => {
    // 真实人物页自带低可信站（T16.2 的 750 庐山、T16.3 的 740 兰陵）；本用例只保留自己新改的 727，
    // 先把既有低可信站逐行还原为可连线，避免多个 low 站把虚线合并成多段（只改锚定行，不放松断言）。
    await editPage(rootDir, LIBAI_REL, "| 750 | low | 庐山（今江西九江）", "| 750 | high | 庐山（今江西九江）");
    await editPage(rootDir, LIBAI_REL, "| 740 | low | 兰陵（今山东兰陵）", "| 740 | high | 兰陵（今山东兰陵）");
    // 把 727 江夏站改为 low，并在末站后补一个 760 洛阳站（保底 ≥4 站，确保既有 solid 又有 dashed 段）。
    await editPage(rootDir, LIBAI_REL, "| 727 | medium | 江夏（今武汉）", "| 727 | low | 江夏（今武汉）");
    await editPage(
      rootDir,
      LIBAI_REL,
      "| 759 | high | 白帝城（今重庆奉节） | place_baidicheng | high | 诗文站 | poem_zao_fa_baidicheng_li_bai | 轻舟已过万重山 |",
      "| 759 | high | 白帝城（今重庆奉节） | place_baidicheng | high | 诗文站 | poem_zao_fa_baidicheng_li_bai | 轻舟已过万重山 |\n| 760 | high | 洛阳（今洛阳） | place_luoyang | high | 骨架站 | — | 晚年在洛阳一带 |",
    );

    const outputDir = outDirOf(rootDir);
    await exportHistory({ wikiRoot: rootDir, outputDir, scope: "footprints" });
    const person = JSON.parse(await readFile(path.join(outputDir, "person_li_bai.json"), "utf8"));

    const lowIdx = person.stops.findIndex((stop) => stop.year === 727);
    assert.ok(lowIdx > 0 && lowIdx < person.stops.length - 1, "727 low 站应夹在可考站之间");
    assert.equal(person.stops[lowIdx].connects, false, "low 站必须 connects=false 且保留在 stops 里");
    // 真实人物页可能自带低可信站（如 750 庐山），断言按「全部 connects=false 的站」取集合，
    // 不假设只有本测试新改的这一个。
    const lowIndexes = person.stops.flatMap((stop, idx) => (stop.connects ? [] : [idx]));
    assert.ok(lowIndexes.includes(lowIdx), "727 站应属于 connects=false 的站");
    assert.ok(
      person.stops.every((stop, idx) => (lowIndexes.includes(idx) ? !stop.connects : stop.connects)),
      "非低可信站均应 connects=true",
    );

    assert.equal(person.route.features.length, 2, "应有 solid + dashed 两个 feature");
    const segments = person.route.features.map((feature) => feature.properties.segment).sort();
    assert.deepEqual(segments, ["dashed", "solid"]);

    const allPairs = person.route.features.flatMap((feature) =>
      feature.geometry.coordinates.flatMap((line) => line),
    );
    for (const idx of lowIndexes) {
      const lowPlace = person.stops[idx].place;
      assert.ok(
        !allPairs.some(([lng, lat]) => lng === lowPlace.lng && lat === lowPlace.lat),
        `low 站 ${person.stops[idx].year} 坐标不应出现在 route 里，实际：${JSON.stringify(allPairs)}`,
      );
    }

    // 虚线从 low 站之前的最后一个可连线站，直接跨到它之后第一个可连线站。
    const prevPlace = person.stops[lowIdx - 1].place;
    const nextConnectedIdx = person.stops.findIndex((stop, idx) => idx > lowIdx && stop.connects);
    assert.ok(nextConnectedIdx > lowIdx, "low 站之后应还有可连线站");
    const nextPlace = person.stops[nextConnectedIdx].place;
    const dashed = person.route.features.find((feature) => feature.properties.segment === "dashed");
    assert.deepEqual(
      dashed.geometry.coordinates,
      [
        [
          [prevPlace.lng, prevPlace.lat],
          [nextPlace.lng, nextPlace.lat],
        ],
      ],
      "虚线直接跨过被排除的 low 站",
    );
  });
});

test("零站人物（有 poem_ids 无「## 足迹」）→ has_footprint=false、无路线、年份仍取诗目表（SPEC 0005）", async () => {
  await withFixture("footprint-zero-stop", async (rootDir) => {
    const file = path.join(rootDir, LIBAI_REL);
    const before = await readFile(file, "utf8");
    const cut = before.indexOf("## 足迹");
    assert.ok(cut > 0, "fixture 应含「## 足迹」小节");
    const poemIdsLine = before.match(/^poem_ids: \[([^\]]*)\]$/m);
    assert.ok(poemIdsLine, "fixture 应含 poem_ids 行");
    const expectedPoemCount = poemIdsLine[1].split(",").map((id) => id.trim()).filter(Boolean).length;
    await writeFile(file, `${before.slice(0, cut).trimEnd()}\n`, "utf8");

    const outputDir = outDirOf(rootDir);
    await exportHistory({ wikiRoot: rootDir, outputDir, scope: "footprints" });
    const person = JSON.parse(await readFile(path.join(outputDir, "person_li_bai.json"), "utf8"));

    assert.equal(person.has_footprint, false);
    assert.deepEqual(person.stops, []);
    assert.deepEqual(person.route, { type: "FeatureCollection", features: [] });
    assert.equal(person.poem_ids.length, expectedPoemCount, "零站人物仍保留诗单");

    // SPEC 0005：年份以「诗目与系年」表为准，不成站的诗同样有年份
    // （否则一次性导入上百首后，星槎里会全部堆到列表末尾）。
    let datedPoems = 0;
    for (const poemId of person.poem_ids) {
      const poem = JSON.parse(await readFile(path.join(outputDir, `${poemId}.json`), "utf8"));
      if (Object.prototype.hasOwnProperty.call(poem, "writing_year")) {
        datedPoems += 1;
        assert.equal(typeof poem.writing_year, "number");
        assert.ok(["high", "medium", "low"].includes(poem.year_certainty));
      }
      // 写作地也由诗目表回填；但诗目表没有「地点可信度」列，故不写 place_certainty。
      if (Object.prototype.hasOwnProperty.call(poem, "writing_place")) {
        assert.ok(typeof poem.writing_place.place_id === "string");
        assert.ok(
          !Object.prototype.hasOwnProperty.call(poem, "place_certainty"),
          `${poemId} 非站诗不编造地点可信度`,
        );
      }
    }
    assert.ok(datedPoems > 0, "零站人物的诗也应有年份（来自诗目表）");
  });
});

test("正常足迹：两次导出产物逐字节一致（确定性）", async () => {
  await withFixture("footprint-deterministic", async (rootDir) => {
    const firstDir = path.join(rootDir, "out-1");
    const secondDir = path.join(rootDir, "out-2");
    await exportHistory({ wikiRoot: rootDir, outputDir: firstDir, scope: "footprints" });
    await exportHistory({ wikiRoot: rootDir, outputDir: secondDir, scope: "footprints" });

    const firstFiles = (await readdir(firstDir)).sort();
    const secondFiles = (await readdir(secondDir)).sort();
    assert.deepEqual(firstFiles, secondFiles, "两次导出文件集合应一致");

    for (const name of firstFiles) {
      const a = await readFile(path.join(firstDir, name));
      const b = await readFile(path.join(secondDir, name));
      assert.ok(a.equals(b), `${name} 两次导出字节不一致`);
    }
    assert.ok(firstFiles.includes("person_li_bai.json"));
    assert.ok(firstFiles.includes("poem_emei_shan_yue_ge_li_bai.json"));
  });
});

// ---------------------------------------------------------------- 既有故事包不受影响

test("无诗无足迹时，既有故事包仍逐字节不变（足迹编译不污染故事导出）", async () => {
  await withFixture("stories-unaffected", async (rootDir) => {
    await rm(path.join(rootDir, POEMS_REL), { recursive: true, force: true });
    await stripFootprintsFromAllPeople(rootDir);

    const outputDir = outDirOf(rootDir);
    const { res, lines } = await exportCapturingLog(rootDir, outputDir, "all");

    const expectedStories = res.counts.stories;
    assert.ok(expectedStories > 0, "全量导出应包含现有全部故事包");
    assert.ok(
      lines.includes(`Exported ${expectedStories} history story bundle(s) successfully.`),
      `日志应含故事导出行，实际：${JSON.stringify(lines)}`,
    );
    assert.ok(
      lines.includes("Exported 0 poem(s) and 0 footprint(s)."),
      `日志应含诗/足迹 0 行，实际：${JSON.stringify(lines)}`,
    );

    const generated = await readdir(outputDir);
    assert.equal(generated.filter((name) => name.startsWith("poem_")).length, 0);
    assert.equal(generated.filter((name) => name.startsWith("person_")).length, 0);

    const relevant = (name) => /^(story-|event_)/.test(name) || name === "timeline-rail.json";
    const generatedStoryFiles = generated.filter(relevant).sort();
    const realStoryFiles = (await readdir(REAL_JSON)).filter(relevant).sort();
    assert.deepEqual(generatedStoryFiles, realStoryFiles, "故事包文件集合应与既有产物一致");
    assert.equal(
      realStoryFiles.filter((name) => name.startsWith("story-")).length,
      expectedStories,
      "既有 story-*.json 数量应与自动发现编译结果一致（说明 06_Exports 未过期）",
    );

    for (const name of realStoryFiles) {
      const exported = await readFile(path.join(outputDir, name));
      const committed = await readFile(path.join(REAL_JSON, name));
      assert.ok(
        exported.equals(committed),
        `${name} 与既有故事产物不再逐字节一致——足迹编译污染了故事导出`,
      );
    }
  });
});
