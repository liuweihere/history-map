// 数据契约（SPEC 0005 / T19.6b 收尾）：75+80 底本 155 首必须逐号登记，
// 序号是「整个 T19 是否真的完成」的唯一机器可查的总验收。
//
// 此前各批把序号写在「底本与核对状态」里，但写法不统一（有的写在页数后、
// 有的只写页码、有的把三首早期录入合并成一行），因此没有任何脚本能回答
// 「还差哪几号」。本测试把口径钉死：每首底本内的诗有一行登记，序号写在
// 「底本」之后；1–155 恰好各登记一次，且诗题能在同一位诗人的诗目表里找到。
//
// 条数不写死：分母是 SPEC 0005 的底本总数（155），不是某一批的诗数；
// 新增一批诗不需要改本文件。

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

import { readCatalogRows } from "./support/catalog-invariants.mjs";
import {
  CORPUS_SIZE,
  coverageProblems,
  readCorpusRegistrations,
  registrationTitleProblems,
} from "./support/corpus-coverage.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const SOURCES_DIR = path.join(REPO_ROOT, "wiki/wiki/sources");

test("底本 155 首逐号登记，无缺号、无重号", async () => {
  const registrations = await readCorpusRegistrations(SOURCES_DIR);
  assert.ok(registrations.entries.length > 0, "应当读到底本登记行");
  const problems = coverageProblems(registrations);
  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("登记行的诗题在诗目表里有一行", async () => {
  const [registrations, rows] = await Promise.all([
    readCorpusRegistrations(SOURCES_DIR),
    readCatalogRows(SOURCES_DIR),
  ]);
  const problems = registrationTitleProblems(registrations.entries, rows);
  assert.deepEqual(problems, [], problems.join("；\n"));
});

test("缺号、重号、漏写序号都必须被断言抓到", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "hm-corpus-coverage-"));
  try {
    const sourcesDir = path.join(root, "sources");
    await mkdir(sourcesDir);
    await writeFile(
      path.join(sourcesDir, "测试诗人-诗目与系年.md"),
      [
        "# 测试诗人 诗目与系年",
        "",
        "## 诗目与系年",
        "",
        "| 诗题 | poem_id | 年份 | 年份可信度 | 写作时地 | place_id | 足迹 | 依据与异说 |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
        "| 测试诗甲 | poem_ce_shi_jia_ce_shi_shi_ren | 800 | low | 写作地待考 | — | 不进 | 代表年。题材：留空（测试） |",
        "| 测试诗乙 | poem_ce_shi_yi_ce_shi_shi_ren | 801 | low | 写作地待考 | — | 不进 | 代表年。题材：留空（测试） |",
        "",
        "## 底本与核对状态",
        "",
        "- 《测试诗甲》：底本 #1，p.2，已逐字核对 2026-12-13。",
        "- 《测试诗乙》：底本 #1，p.4，已逐字核对 2026-12-13。",
        "",
        "## 存疑",
        "",
        "- 无",
        "",
      ].join("\n"),
      "utf8",
    );

    const registrations = await readCorpusRegistrations(sourcesDir);
    const problems = coverageProblems({ ...registrations, corpusSize: 3 });
    assert.ok(
      problems.some((problem) => problem.includes("#1 登记了两次")),
      "重号必须报：" + problems.join("；"),
    );
    assert.ok(
      problems.some((problem) => problem.includes("还缺 2 个") && problem.includes("2、3")),
      "缺号必须报：" + problems.join("；"),
    );

    await writeFile(
      path.join(sourcesDir, "另一位-诗目与系年.md"),
      [
        "# 另一位 诗目与系年",
        "",
        "## 底本与核对状态",
        "",
        "- 《没写序号的诗》：底本 p.6，已逐字核对 2026-12-13。",
        "",
      ].join("\n"),
      "utf8",
    );
    const withUnnumbered = await readCorpusRegistrations(sourcesDir);
    const problems2 = coverageProblems({ ...withUnnumbered, corpusSize: 3 });
    assert.ok(
      problems2.some((problem) => problem.includes("没有写底本序号")),
      "漏写序号必须报：" + problems2.join("；"),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
