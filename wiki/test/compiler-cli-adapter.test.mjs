// 回归测试：知识编译器 CLI 必须是薄适配器。
//
// 风险背景：T22 已将导出/校验迁入 knowledge-compiler；合并 1e0dfea 时
// export-history-data.ts 被解析回 4,134 行的旧 STORY_CONFIGS 静态注册表，
// 使生产 export:history 与测试/技能文档使用的新编译器脱节。本测试锁定
// 三个 CLI 只委托给 knowledge-compiler，禁止重新引入静态注册表。

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

const SCRIPTS = path.resolve(import.meta.dirname, "../scripts");

const adapters = [
  {
    file: "export-history-data.ts",
    importPath: "./knowledge-compiler/index.ts",
    call: "exportHistory",
  },
  {
    file: "verify-story-export.mjs",
    importPath: "./knowledge-compiler/verify.mjs",
    call: "verifyStory",
  },
  {
    file: "verify-footprint-export.mjs",
    importPath: "./knowledge-compiler/verify.mjs",
    call: "verifyFootprint",
  },
];

test("知识编译器 CLI 保持薄适配器，不得回退为静态注册表", async () => {
  for (const { file, importPath, call } of adapters) {
    const source = await readFile(path.join(SCRIPTS, file), "utf8");
    assert.ok(
      source.includes(importPath),
      `${file} 必须从 ${importPath} 导入，不允许脱离 knowledge-compiler`,
    );
    assert.ok(
      source.includes(`${call}(`),
      `${file} 必须调用 ${call}() 委托给知识编译器`,
    );
    assert.doesNotMatch(
      source,
      /STORY_CONFIGS|PERSON_FILE_BY_ID|FACTION_FILE_BY_ID|PLACE_FILE_BY_ID/,
      `${file} 不得重新引入静态注册表`,
    );
    assert.ok(
      source.split("\n").length < 100,
      `${file} 应为薄适配器（当前超过 100 行）`,
    );
  }
});
