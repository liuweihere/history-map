// 数据契约（SPEC 0005 / T19.4）：人物页的三处诗单镜像必须与 poem_ids 同步。
//
// 扩建既有诗人时最容易漏的不是诗页，而是人物页上的三处镜像：
// poem_ids / keywords / related。导出器只认 poem_ids——漏了 related 或 keywords，
// 页面照样导出成功、站点照常渲染，只是「相关诗」与「代表诗题」静默落后于诗单，
// 而这两处在既有诗人页里一向与诗单逐项对齐。
//
// 条数一律从真实页面现取，不写死——每加一批诗，断言自动覆盖新数据。
// 钉住三条跨页不变量：
//   1. related 恰好等于 poem_ids 里每首诗的标题，且顺序一致；
//   2. keywords 非空（代表诗题是人工摘选，可以是底本外的名篇，所以只钉非空、不钉子集）；
//   3. source_refs 含本人的诗目与系年来源页（录了诗就必须有那张表，verify #9 的上游）。

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const PEOPLE_DIR = path.join(REPO_ROOT, "wiki/wiki/entities/people");
const POEMS_DIR = path.join(REPO_ROOT, "wiki/wiki/entities/poems");

function unquote(value) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

// 只解析本测试用到的标量与数组字段：行内 [a, b] 与块状 "\n  - a" 两种写法都吃。
function parseFrontmatter(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return {};
  const fields = {};
  let currentKey = null;
  for (const line of match[1].split("\n")) {
    const blockItem = line.match(/^\s{2}-\s*(.+)$/);
    if (blockItem && currentKey) {
      fields[currentKey].push(unquote(blockItem[1].trim()));
      continue;
    }
    const keyValue = line.match(/^([A-Za-z_]+):\s*(.*)$/);
    if (!keyValue) continue;
    currentKey = keyValue[1];
    const raw = keyValue[2].trim();
    if (raw.startsWith("[") && raw.endsWith("]")) {
      fields[currentKey] = raw
        .slice(1, -1)
        .split(",")
        .map((item) => unquote(item.trim()))
        .filter(Boolean);
      currentKey = null;
    } else if (raw === "") {
      fields[currentKey] = [];
    } else {
      fields[currentKey] = unquote(raw);
      currentKey = null;
    }
  }
  return fields;
}

async function readPoemTitles() {
  const names = (await readdir(POEMS_DIR)).filter((name) => name.endsWith(".md"));
  const titles = new Map();
  for (const name of names) {
    const fields = parseFrontmatter(await readFile(path.join(POEMS_DIR, name), "utf8"));
    if (fields.type !== "poem" || !fields.id) continue;
    titles.set(fields.id, fields.title);
  }
  return titles;
}

async function readPoetPages() {
  const names = (await readdir(PEOPLE_DIR)).filter((name) => name.endsWith(".md"));
  const pages = [];
  for (const name of names) {
    const fields = parseFrontmatter(await readFile(path.join(PEOPLE_DIR, name), "utf8"));
    if (fields.type !== "person") continue;
    const poemIds = Array.isArray(fields.poem_ids) ? fields.poem_ids : [];
    if (poemIds.length === 0) continue;
    pages.push({ file: name, fields, poemIds });
  }
  return pages;
}

test("人物页的 related 与 poem_ids 逐首同序，keywords 非空，source_refs 指向本人的诗目页", async () => {
  const [poets, poemTitles] = await Promise.all([readPoetPages(), readPoemTitles()]);
  assert.ok(poets.length > 0, "应当有录了诗的人物页");

  const problems = [];
  for (const { file, fields, poemIds } of poets) {
    const expectedTitles = [];
    for (const poemId of poemIds) {
      const title = poemTitles.get(poemId);
      if (!title) {
        problems.push(`${file}：poem_ids 里的 ${poemId} 没有对应诗页`);
        continue;
      }
      expectedTitles.push(title);
    }

    const related = Array.isArray(fields.related) ? fields.related : [];
    if (related.length !== expectedTitles.length || related.some((item, i) => item !== expectedTitles[i])) {
      problems.push(
        `${file}：related [${related.join("、")}] 与 poem_ids 的诗题 [${expectedTitles.join("、")}] 不同序或不同步`,
      );
    }

    const keywords = Array.isArray(fields.keywords) ? fields.keywords : [];
    if (keywords.length === 0) {
      problems.push(`${file}：keywords 为空（录了诗就要有代表诗题，可以是底本外的名篇）`);
    }

    const expectedSourceRef = `source_${String(fields.id).replace(/^person_/, "")}_poem_catalog`;
    const sourceRefs = Array.isArray(fields.source_refs) ? fields.source_refs : [];
    if (!sourceRefs.includes(expectedSourceRef)) {
      problems.push(`${file}：source_refs 缺 ${expectedSourceRef}`);
    }
  }

  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("诗页文件名是「诗题」或「诗题（作者）」；加了作者括注就必须有同题/同题的兄弟页", async () => {
  const names = (await readdir(POEMS_DIR)).filter((name) => name.endsWith(".md"));
  const pages = [];
  for (const name of names) {
    const fields = parseFrontmatter(await readFile(path.join(POEMS_DIR, name), "utf8"));
    if (fields.type !== "poem" || !fields.id) continue;
    pages.push({
      stem: name.replace(/\.md$/, ""),
      title: fields.title,
      author: fields.author,
      base: String(fields.title).split("（")[0],
    });
  }
  assert.ok(pages.length > 0, "应当有诗页");

  const baseTitles = new Map();
  for (const page of pages) {
    baseTitles.set(page.base, (baseTitles.get(page.base) ?? 0) + 1);
  }

  const problems = [];
  for (const page of pages) {
    const expectedQualified = `${page.title}（${page.author}）`;
    if (page.stem === page.title) continue;
    if (page.stem !== expectedQualified) {
      problems.push(
        `${page.stem}.md：文件名既不是诗题「${page.title}」，也不是「${expectedQualified}」`,
      );
      continue;
    }
    // 带作者括注的唯一理由：同名 / 同底本组诗题在库里不止一页（AGENTS 硬约束 #9）。
    if ((baseTitles.get(page.base) ?? 0) < 2) {
      problems.push(
        `${page.stem}.md：加了作者括注，但底本内没有同题「${page.base}」的兄弟页`,
      );
    }
  }

  assert.deepEqual(problems, [], problems.join("；\n"));
});
