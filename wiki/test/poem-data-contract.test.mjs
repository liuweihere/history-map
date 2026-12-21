// 数据契约（SPEC 0005 / T19.2）：这一批不改导出行为，只往 wiki 里加数据。
//
// 所以测试不盯「某首新诗在不在」（那会把条数写死，每加一批就要改一次），
// 而盯**对全部诗都成立的不变量**，条数一律从真实产物现取：
//   1. 诗页标签在闭集内（ADR 0015 / 0016），且都含形式标签「诗文」；
//   2. base_text 都写明底本与核对状态（AGENTS 硬约束 #5）；
//   3. 底本「必背 75 首」段（印刷页 ≤ 150）的诗不得标成「75+80 拓展篇目」——
//      「拓展篇目」是 76–155 号段的说法，标错会让「这首诗在不在课本里」
//      这个判断静默失真；
//   4. 诗目与系年表的「写作时地」与 place_id 必须成对：写了地名却没 place_id，
//      导出层不报错，只是产物里少一个 writing_place——「有作地无作年也要回填
//      写作地」（T19.0）会静默失效。
//
// 这四条都只读导出产物与 wiki 源页，不碰导出器内部实现。

import { test } from "node:test";
import assert from "node:assert/strict";
import { exportHistory } from "../scripts/knowledge-compiler/index.ts";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
// 导出器的 rootDir 是 wiki/（内容在其下的 wiki/ 与 raw/ 两个子目录）。
const WIKI_ROOT = path.join(REPO_ROOT, "wiki");

// 星槎标签闭集（ADR 0015 / 0016：形式 + 主题轴 + 题材轴）。
const SUBJECT_TAGS = ["人物", "山河/都城", "器物/发明", "制度/战事"];
const THEME_TAGS = [
  "山水", "送别", "思乡", "边塞", "咏物", "田园",
  "怀古", "讽喻", "羁旅", "节日", "哲理", "爱国",
];
const POEM_TAGS = new Set(["诗文", ...SUBJECT_TAGS, ...THEME_TAGS]);

// 底本「必背 75 首」段的印刷页上界（75 首按 2n 编号，第 75 首在 p.150；
// 76 号起另起 80 首拓展段，从 p.154 开始）。
const SIXTY_POEM_SECTION_LAST_PAGE = 150;

async function exportToTemp(label) {
  const outputParent = await mkdtemp(path.join(os.tmpdir(), `hm-contract-${label}-`));
  const outputDir = path.join(outputParent, "json");
  await exportHistory({ wikiRoot: WIKI_ROOT, outputDir, scope: "footprints" });
  return { outputParent, outputDir };
}

async function readJsonDir(dir) {
  const files = (await readdir(dir)).filter((name) => name.endsWith(".json"));
  const entries = [];
  for (const name of files) {
    entries.push({ name, json: JSON.parse(await readFile(path.join(dir, name), "utf8")) });
  }
  return entries;
}

async function loadExport(label) {
  const { outputParent, outputDir } = await exportToTemp(label);
  try {
    const entries = await readJsonDir(outputDir);
    return {
      poems: entries.filter((e) => e.name.startsWith("poem_")).map((e) => e.json),
      people: entries.filter((e) => e.name.startsWith("person_")).map((e) => e.json),
    };
  } finally {
    await rm(outputParent, { recursive: true, force: true });
  }
}

test("真实产物的诗页标签都在闭集内，且都带形式标签「诗文」", async () => {
  const { poems } = await loadExport("tags");

  assert.ok(poems.length > 0, "真实产物里应当有诗");
  for (const poem of poems) {
    assert.ok(Array.isArray(poem.tags) && poem.tags.length > 0, `${poem.poem_id} 缺 tags`);
    for (const tag of poem.tags) {
      assert.ok(
        POEM_TAGS.has(tag),
        `${poem.poem_id}（${poem.title}）的标签 ${JSON.stringify(tag)} 不在闭集内`,
      );
    }
    assert.ok(
      poem.tags.includes("诗文"),
      `${poem.poem_id}（${poem.title}）缺形式标签「诗文」——题材不能顶掉形式`,
    );
  }
});

test("每首诗的 base_text 都写明底本与核对状态", async () => {
  const { poems } = await loadExport("base-text");

  for (const poem of poems) {
    const baseText = poem.base_text ?? "";
    assert.ok(baseText.trim().length > 0, `${poem.poem_id} 的 base_text 为空`);
    assert.ok(
      /汇编|底本/.test(baseText),
      `${poem.poem_id} 的 base_text 没写明底本：${baseText}`,
    );
    assert.ok(
      /核对/.test(baseText),
      `${poem.poem_id} 的 base_text 没写核对状态（诚实原则）：${baseText}`,
    );
  }
});

test("必背 75 首段（印刷页 ≤ 150）的诗不得标成「75+80 拓展篇目」", async () => {
  const { poems } = await loadExport("section");

  const offenders = [];
  for (const poem of poems) {
    const baseText = poem.base_text ?? "";
    const match = baseText.match(/p\.(\d+)/);
    if (!match) continue; // 非底本页目（无印刷页）不在本断言范围
    const printPage = Number(match[1]);
    if (printPage <= SIXTY_POEM_SECTION_LAST_PAGE && baseText.includes("拓展篇目")) {
      offenders.push(`${poem.poem_id}（${poem.title}）p.${printPage}`);
    }
  }

  assert.deepEqual(
    offenders,
    [],
    `「拓展篇目」只属于 76–155 号段；以下诗在必背 75 首段却被标成拓展篇目：${offenders.join("、")}`,
  );
});

test("诗目表的「写作时地」与 place_id 成对出现", async () => {
  const sourcesDir = path.join(WIKI_ROOT, "wiki/sources");
  const files = (await readdir(sourcesDir)).filter((name) => name.endsWith("-诗目与系年.md"));
  assert.ok(files.length > 0, "应当有诗目与系年表");

  const problems = [];
  for (const fileName of files) {
    const lines = (await readFile(path.join(sourcesDir, fileName), "utf8"))
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("|"));
    for (const line of lines) {
      const cells = line.slice(1, -1).split("|").map((cell) => cell.trim());
      if (cells.length !== 8) continue;
      if (cells[0] === "诗题" || /^:?-+/.test(cells[0])) continue;
      const [, poemId, , , place, placeId] = cells;
      if (place !== "写作地待考" && (placeId === "-" || placeId === "—" || placeId === "")) {
        problems.push(`${fileName} / ${poemId}：写了写作地「${place}」却没有 place_id`);
      }
      if (place === "写作地待考" && placeId !== "—") {
        problems.push(`${fileName} / ${poemId}：写作地待考却写了 place_id「${placeId}」`);
      }
    }
  }

  assert.deepEqual(problems, [], problems.join("；"));
});

test("每首导出的诗都能在作者人物产物的 poem_ids 里找到", async () => {
  const { poems, people } = await loadExport("ownership");
  const ownedBy = new Map();
  for (const person of people) {
    for (const poemId of person.poem_ids ?? []) ownedBy.set(poemId, person.person_id);
  }

  for (const poem of poems) {
    assert.equal(
      ownedBy.get(poem.poem_id),
      poem.author_id,
      `${poem.poem_id} 没有被作者 ${poem.author_id} 的 poem_ids 收录`,
    );
  }
});
