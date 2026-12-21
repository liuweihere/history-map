import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { exportHistory } from "../scripts/knowledge-compiler/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WIKI_ROOT = path.resolve(__dirname, "..");

async function withWikiFixture(label, fn) {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), `hm-kc-${label}-`));
  try {
    await cp(path.join(WIKI_ROOT, "wiki"), path.join(rootDir, "wiki"), { recursive: true });
    await cp(path.join(WIKI_ROOT, "raw"), path.join(rootDir, "raw"), { recursive: true });
    await fn(rootDir);
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
}

test("自动发现 fail-closed：事件页缺失或重复 story_id、孤立 child_story、map_layer 缺失非口述来源均抛错", async () => {
  await withWikiFixture("missing-story-id", async (rootDir) => {
    const evPath = path.join(rootDir, "wiki/entities/events/前770-周平王东迁.md");
    const orig = await readFile(evPath, "utf8");
    await writeFile(evPath, orig.replace(/^story_id: .+\n/m, ""), "utf8");
    await assert.rejects(() => exportHistory({ wikiRoot: rootDir, scope: "stories" }), /missing frontmatter story_id/);
  });

  await withWikiFixture("dup-story-id", async (rootDir) => {
    const evPath = path.join(rootDir, "wiki/entities/events/前685-管鲍之交.md");
    const orig = await readFile(evPath, "utf8");
    await writeFile(evPath, orig.replace(/^story_id: .+$/m, "story_id: story_036_zhou_ping_wang_dong_qian"), "utf8");
    await assert.rejects(() => exportHistory({ wikiRoot: rootDir, scope: "stories" }), /duplicate story_id/);
  });

  await withWikiFixture("orphan-child-story", async (rootDir) => {
    const orphanPath = path.join(rootDir, "wiki/synthesis/child-stories/orphan-age7.md");
    await writeFile(
      orphanPath,
      "---\ntype: child_story\nid: story_orphan_age7\ntitle: 孤儿\ncreated: 2026-12-21\nupdated: 2026-12-21\nreview_status: draft\nsource_refs: []\nevent: event_nonexistent_999_ce\nage_level: 7\ncontent_mode: 正史改写\nchild_ready: true\ntags: [人物]\n---\n",
      "utf8",
    );
    await assert.rejects(() => exportHistory({ wikiRoot: rootDir, scope: "stories" }), /orphan child_story/);
  });

  await withWikiFixture("map-layer-no-non-oral-source", async (rootDir) => {
    const mapPath = path.join(rootDir, "wiki/entities/map-layers/前770-周平王东迁-地图计划.md");
    const orig = await readFile(mapPath, "utf8");
    const stripped = orig.replace(
      /^source_refs:\s*\n(?:\s+-\s+.+\n?)+/m,
      "source_refs:\n  - source_zhou_ping_wang_dong_qian_child_retelling\n",
    );
    await writeFile(mapPath, stripped, "utf8");
    await assert.rejects(
      () => exportHistory({ wikiRoot: rootDir, scope: "stories" }),
      /at least one non-oral L2 source page/,
    );
  });
});

test("按作用域发布与默认 outputDir 派生：scope='footprints' 不碰既有故事产物且默认写入 <wikiRoot>/06_Exports/json", async () => {
  await withWikiFixture("scoped-footprints", async (rootDir) => {
    const defaultOut = path.join(rootDir, "06_Exports/json");
    await mkdir(defaultOut, { recursive: true });
    const sentinel = path.join(defaultOut, "story-sentinel.json");
    await writeFile(sentinel, '{"sentinel":true}\n', "utf8");
    const rail = path.join(defaultOut, "timeline-rail.json");
    await writeFile(rail, '{"milestones":[]}\n', "utf8");

    const res = await exportHistory({ wikiRoot: rootDir, scope: "footprints" });
    assert.equal(res.outputDir, defaultOut);
    assert.equal(res.scope, "footprints");
    assert.equal(res.counts.stories, 0);
    assert.ok(res.counts.poems > 0);
    assert.ok(res.counts.footprints > 0);
    assert.ok(res.personIds.includes("person_li_bai"));

    const files = await readdir(defaultOut);
    assert.ok(files.includes("story-sentinel.json"), "scope=footprints 不得删除既有故事产物");
    assert.ok(files.includes("timeline-rail.json"), "scope=footprints 不得删除 timeline-rail.json");
    assert.ok(files.includes("person_li_bai.json"));
    assert.equal(await readFile(sentinel, "utf8"), '{"sentinel":true}\n');
  });
});
