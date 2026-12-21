// 题材是第二层标签（SPEC 0005 / ADR 0016 Amendment）：闭集校验在导出层 fail-closed。
//
// 题材是内容判断，写错词不该在站点上静默消失——本测试钉住三条：
//   1. 闭集之外的题材词，导出直接失败，并把闭集列进错误信息；
//   2. 诗页仍必须含「诗文」（形式标签不能被题材顶掉）；
//   3. 合法题材原样透传到诗产物，前端只筛选、不推断（ADR 0015）。

import { test } from "node:test";
import assert from "node:assert/strict";
import { exportHistory } from "../scripts/knowledge-compiler/index.ts";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const WIKI_ROOT = path.join(REPO_ROOT, "wiki");

const POEM_REL = "wiki/entities/poems/题材测试诗.md";

function poemPage(tags) {
  return `---
type: poem
id: poem_ti_cai_ce_shi
title: 题材测试诗
author: 测试诗人
author_id: person_ce_shi_shi_ren
base_text: 75+80 汇编 p.2（75+80 拓展篇目），已逐字核对 2026-12-13
review_status: draft
child_ready: true
created: 2026-12-13
updated: 2026-12-13
tags: [${tags}]
source_refs: [source_ce_shi_shi_ren_poem_catalog]
---

# 题材测试诗

## 原文

测试诗句一，
测试诗句二。
`;
}

async function withFixture(label, fn) {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), `hm-theme-${label}-`));
  try {
    await cp(path.join(WIKI_ROOT, "wiki"), path.join(rootDir, "wiki"), { recursive: true });
    await cp(path.join(WIKI_ROOT, "raw"), path.join(rootDir, "raw"), { recursive: true });
    await fn(rootDir);
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
}

test("闭集之外的题材词：导出硬失败，错误信息列出题材闭集", async () => {
  await withFixture("unknown", async (rootDir) => {
    await writeFile(path.join(rootDir, POEM_REL), poemPage("诗文, 悲秋"), "utf8");

    await assert.rejects(
      () => exportHistory({ wikiRoot: rootDir, outputDir: path.join(rootDir, "out"), scope: "footprints" }),
      (error) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /悲秋/, "错误信息应指出写错的词");
        assert.match(error.message, /题材测试诗/, "错误信息应指出是哪一页");
        for (const theme of ["山水", "送别", "思乡", "边塞", "咏物", "田园", "怀古", "讽喻", "羁旅", "节日", "哲理", "爱国"]) {
          assert.ok(error.message.includes(theme), `错误信息应列出题材闭集，缺 ${theme}`);
        }
        return true;
      },
      "写闭集之外的题材必须报错，不许静默消失",
    );
  });
});

test("诗页写了题材却漏掉「诗文」：导出硬失败", async () => {
  await withFixture("no-form", async (rootDir) => {
    await writeFile(path.join(rootDir, POEM_REL), poemPage("送别"), "utf8");

    await assert.rejects(
      () => exportHistory({ wikiRoot: rootDir, outputDir: path.join(rootDir, "out"), scope: "footprints" }),
      (error) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /诗文/, "错误信息应指出诗页必须含「诗文」");
        return true;
      },
      "题材不能顶掉形式标签",
    );
  });
});

test("合法题材原样透传到诗产物（前端只筛选、不推断）", async () => {
  await withFixture("ok", async (rootDir) => {
    await writeFile(path.join(rootDir, POEM_REL), poemPage("诗文, 送别, 思乡"), "utf8");

    await exportHistory({ wikiRoot: rootDir, outputDir: path.join(rootDir, "out"), scope: "footprints" });
    const poem = JSON.parse(
      await readFile(path.join(rootDir, "out/poem_ti_cai_ce_shi.json"), "utf8"),
    );
    assert.deepEqual(poem.tags, ["诗文", "送别", "思乡"], "题材是数据：导出原样透传，不改写不排序");
  });
});
