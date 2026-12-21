import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { verifyStory } from "../scripts/knowledge-compiler/verify.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const WIKI_ROOT = path.join(REPO_ROOT, "wiki");
const REAL_JSON = path.join(WIKI_ROOT, "06_Exports/json");
const STORY_ID = "story_036_zhou_ping_wang_dong_qian";
const STORY_FILE = "story-036-zhou-ping-wang-dong-qian.json";
const EVENT_FILE = "event_zhou_ping_wang_dong_qian_770_bce.json";

async function withStoryFixture(fn) {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "hm-verify-story-"));
  try {
    const outputDir = path.join(rootDir, "out");
    const siteDir = path.join(rootDir, "site");
    await mkdir(outputDir, { recursive: true });
    await mkdir(siteDir, { recursive: true });
    for (const file of [STORY_FILE, EVENT_FILE, "timeline-rail.json"]) {
      await cp(path.join(REAL_JSON, file), path.join(outputDir, file));
      await cp(path.join(REAL_JSON, file), path.join(siteDir, file));
    }
    await fn({ rootDir, outputDir, siteDir });
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
}

test("verifyStory：真实故事 --strict PASS；siteDir: null 跳过同步核对", async () => {
  await withStoryFixture(async ({ outputDir, siteDir }) => {
    const rep = await verifyStory(STORY_ID, { strict: true, outputDir, siteDir });
    assert.equal(rep.ok, true, rep.format());
    assert.equal(rep.exitCode, 0);
    assert.match(rep.format(), /RESULT: PASS/);

    const noSync = await verifyStory(STORY_ID, { strict: true, outputDir, siteDir: null });
    assert.equal(noSync.ok, true, noSync.format());
    assert.ok(!noSync.checks.some((c) => c.label === "site 同步副本"));
  });
});

test("verifyStory：缺少 storyId 或导出目录不存在返回 exitCode 2", async () => {
  const missingArg = await verifyStory("", { strict: true });
  assert.equal(missingArg.exitCode, 2);

  const missingDir = await verifyStory(STORY_ID, {
    outputDir: path.join(os.tmpdir(), "hm-missing-exports-dir-xyz"),
    siteDir: null,
  });
  assert.equal(missingDir.exitCode, 2);
});

test("verifyStory：地图注脚含裸反引号 FAIL；非四字标签在 --strict 下 FAIL", async () => {
  await withStoryFixture(async ({ outputDir, siteDir }) => {
    const storyPath = path.join(outputDir, STORY_FILE);
    const story = JSON.parse(await readFile(storyPath, "utf8"));
    story.scene.caption = "包含 `裸反引号` 的注脚";
    story.narration_flow[0].label = "超长五个字";
    await writeFile(storyPath, `${JSON.stringify(story, null, 2)}\n`, "utf8");
    await cp(storyPath, path.join(siteDir, STORY_FILE));

    const rep = await verifyStory(STORY_ID, { strict: true, outputDir, siteDir });
    assert.equal(rep.ok, false);
    assert.equal(rep.exitCode, 1);
    assert.match(rep.format(), /裸反引号/);
    assert.match(rep.format(), /严格四字/);
  });
});
