// 故事产物来源与史料边界契约测试（SPEC 0006 / T20.1）
//
// 缝合点：真实生产编译入口 runExport → 导出的 story-*.json 与 event_*.json 产物。
// 只验证下游与前台可观测的外部产物契约与违规时的 fail-closed 行为，不测内部私有函数。

import { test } from "node:test";
import assert from "node:assert/strict";
import { runExport, STORY_CONFIGS } from "../scripts/export-history-data.ts";
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const WIKI_ROOT = path.join(REPO_ROOT, "wiki");

const NON_CLASSIC_PATTERNS = [
  /女儿口述|儿童口述|孩子口述|小星星讲述/,
  /家长讲述|家长说明|亲子讲义|亲子讲述|亲子共读|儿童改写|项目来源规划/,
  /[\\/]/,
  /\.(md|markdown|pdf|txt|json|yaml|yml)$/i,
  /漫画世说新语|世说新语来了|歪歪兔|戴建业|果麦|三全本|全注全译|中华书局|精装典藏版|轻松读懂小古文|小学生必背|75\+80/,
];

async function loadStoryExports(label) {
  const outputParent = await mkdtemp(path.join(os.tmpdir(), `hm-story-source-${label}-`));
  const outputDir = path.join(outputParent, "json");
  try {
    await runExport({ rootDir: WIKI_ROOT, outputDir });
    const names = (await readdir(outputDir)).filter((name) => name.endsWith(".json")).sort();
    const stories = [];
    const eventsById = new Map();
    for (const name of names) {
      const json = JSON.parse(await readFile(path.join(outputDir, name), "utf8"));
      if (name.startsWith("story-")) stories.push({ name, json });
      if (name.startsWith("event_")) eventsById.set(json.id, { name, json });
    }
    return { stories, eventsById };
  } finally {
    await rm(outputParent, { recursive: true, force: true });
  }
}

test("全库导出故事与事件产物的 bibliography 非空且只保留纯文本古代主轴原典（无口述/教学/路径/共读读本杂项）", async () => {
  const { stories, eventsById } = await loadStoryExports("clean-bib");
  assert.equal(stories.length, STORY_CONFIGS.length, "导出故事数量应等于 STORY_CONFIGS.length");

  const offenders = [];
  for (const { name, json: story } of stories) {
    const storyBib = story?.sources?.bibliography ?? [];
    if (storyBib.length === 0) {
      offenders.push(`${name}: bibliography 为空`);
    }
    for (const item of storyBib) {
      if (typeof item !== "string" || item.trim().length === 0) {
        offenders.push(`${name}: 含空词条`);
        continue;
      }
      if (/^《.*》$/.test(item.trim())) {
        offenders.push(`${name}: 产物词条不应带外层书名号（${item}）`);
      }
      for (const pattern of NON_CLASSIC_PATTERNS) {
        if (pattern.test(item)) {
          offenders.push(`${name}: 含非主轴原典杂项「${item}」`);
          break;
        }
      }
    }

    const eventEntry = eventsById.get(story.event.id);
    assert.ok(eventEntry, `${name} 缺少对应 event 产物 ${story.event.id}`);
    assert.deepEqual(
      eventEntry.json?.sources?.bibliography,
      storyBib,
      `${name} 与 ${eventEntry.name} 的 sources.bibliography 必须一致`,
    );
  }

  assert.deepEqual(offenders, [], `发现未净化的 bibliography 词条：\n${offenders.join("\n")}`);
});

async function withWikiFixture(label, fn) {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), `hm-story-fixture-${label}-`));
  try {
    await cp(path.join(WIKI_ROOT, "wiki"), path.join(rootDir, "wiki"), { recursive: true });
    await cp(path.join(WIKI_ROOT, "raw"), path.join(rootDir, "raw"), { recursive: true });
    await fn(rootDir, path.join(rootDir, "out"));
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
}

async function replaceInFile(rootDir, relPath, from, to) {
  const target = path.join(rootDir, relPath);
  const before = await readFile(target, "utf8");
  assert.ok(before.includes(from), `${relPath} 中未找到待替换文本：${from}`);
  await writeFile(target, before.replace(from, to), "utf8");
}

test("全库产物与夹具：同一故事同时含「书名·篇名」与裸书名时自动归并为「书名·篇名」，并滤除现代共读读本与教学杂项", async () => {
  const { stories } = await loadStoryExports("dedupe-bare");
  const duplicates = [];
  for (const { name, json: story } of stories) {
    const bib = story?.sources?.bibliography ?? [];
    const prefixesWithChapter = new Set(
      bib
        .filter((item) => item.includes("·"))
        .map((item) => item.slice(0, item.indexOf("·")).trim())
        .filter(Boolean),
    );
    for (const item of bib) {
      if (!item.includes("·") && prefixesWithChapter.has(item.trim())) {
        duplicates.push(`${name}: 裸书名「${item}」未归并入带篇名条目（实际：${JSON.stringify(bib)}）`);
      }
    }
  }
  assert.deepEqual(duplicates, [], duplicates.join("\n"));

  const yangXiu = stories.find((s) => s.json.story_id === "story_015_yang_xiu_jue_miao_hao_ci");
  assert.ok(yangXiu, "应存在 story_015_yang_xiu_jue_miao_hao_ci");
  assert.deepEqual(
    yangXiu.json.sources.bibliography,
    ["后汉书·列女传", "世说新语·捷悟"],
    "杨修绝妙好辞应消去裸书名「后汉书」「世说新语」，只保留具体篇名",
  );

  // 夹具验证：注入现代共读读本、亲子讲义、儿童口述、带书名号的《史记·项羽本纪》
  await withWikiFixture("merge-and-filter", async (rootDir, outputDir) => {
    await replaceInFile(
      rootDir,
      "wiki/sources/前202-项羽乌江自刎-史料提要.md",
      "  - 史记\n",
      [
        "  - 史记",
        "  - 《史记·项羽本纪》",
        "  - 亲子讲义",
        "  - 儿童口述",
        "  - 果麦·戴建业《漫画世说新语》",
        "  - 歪歪兔《世说新语来了！（精装典藏版）：在名士故事中轻松读懂小古文》",
        "",
      ].join("\n"),
    );
    await runExport({ rootDir, outputDir });
    const story000 = JSON.parse(await readFile(path.join(outputDir, "story-000-xiang-yu-wujiang.json"), "utf8"));
    const event000 = JSON.parse(await readFile(path.join(outputDir, "event_xiang_yu_wujiang_202_bce.json"), "utf8"));
    assert.deepEqual(story000.sources.bibliography, ["汉书", "史记·项羽本纪"]);
    assert.deepEqual(event000.sources.bibliography, ["汉书", "史记·项羽本纪"]);
  });
});

test("反向夹具：净化后若某故事无任何主轴原典（仅剩口述/共读读本/路径杂项），编译必须硬失败并指明故事", async () => {
  await withWikiFixture("empty-anchor-bib", async (rootDir, outputDir) => {
    await replaceInFile(
      rootDir,
      "wiki/entities/events/220-曹植七步成诗.md",
      "  - 世说新语\n",
      "  - 漫画世说新语\n  - historical-digests/220-曹植七步成诗-史料提要.md\n",
    );
    await replaceInFile(
      rootDir,
      "wiki/sources/220-曹植七步成诗-史料提要.md",
      "  - 世说新语\n",
      "  - 家长讲述\n  - 世说新语来了\n",
    );

    await assert.rejects(
      () => runExport({ rootDir, outputDir }),
      (error) => {
        assert.ok(error instanceof Error);
        assert.ok(
          error.message.includes("story_006_cao_zhi_qi_bu_cheng_shi"),
          `报错应指明违规故事，实际：${error.message}`,
        );
        assert.match(error.message, /主轴原典|bibliography/);
        return true;
      },
    );
  });
});

test("全库导出故事产物均非空携带 panel.source_boundary（兼容全部四种家长说明标题、列表与自然段、优先级与去标记）", async () => {
  const { stories } = await loadStoryExports("source-boundary");

  for (const { name, json: story } of stories) {
    const boundary = story?.panel?.source_boundary;
    assert.ok(
      Array.isArray(boundary) && boundary.length >= 1,
      `${name}: panel.source_boundary 必须为非空字符串数组`,
    );
    for (const line of boundary) {
      assert.equal(typeof line, "string", `${name}: source_boundary 元素必须为字符串`);
      assert.ok(line.trim().length > 0, `${name}: source_boundary 不得含空字符串`);
      assert.doesNotMatch(line, /\[\[|\]\]/, `${name}: source_boundary 不得残留 wiki 链接语法（${line}）`);
      assert.doesNotMatch(line, /\*\*/, `${name}: source_boundary 不得残留粗体星号（${line}）`);
      assert.doesNotMatch(line, /^#{1,6}\s/, `${name}: source_boundary 不得混入 Markdown 标题行（${line}）`);
    }
  }

  const byId = new Map(stories.map((s) => [s.json.story_id, s.json.panel.source_boundary]));

  // 1) 「正史与文学区分」标题（列表）
  assert.ok(
    byId.get("story_017_ma_su_shi_jieting").some((s) => s.includes("挥泪斩马谡")),
    "马谡失街亭应从「正史与文学区分」提取列表",
  );
  // 2) 「正史 / 文学区分」标题（含粗体的列表 + 自然段且优先于同页「史料边界」）
  assert.ok(
    byId.get("story_004_zhu_jiu_lun_ying_xiong").some((s) => s.startsWith("正史：")),
    "煮酒论英雄应从「正史 / 文学区分」提取并剥离粗体标记",
  );
  assert.ok(
    byId.get("story_015_yang_xiu_jue_miao_hao_ci").some((s) => s.includes("笔记小说 + 传说附会")),
    "杨修绝妙好辞同时含「史料边界」与「正史 / 文学区分」时，按优先级取「正史 / 文学区分」自然段",
  );
  // 3) 「史料边界」标题
  assert.ok(
    byId.get("story_010_xie_daoyun_yong_xue").some((s) => s.includes("世说新语·言语")),
    "谢道韫咏雪应从「史料边界」提取",
  );
  // 4) 「典故出处与史料分层（重要）」标题
  assert.ok(
    byId.get("story_005_wang_mei_zhi_ke").some((s) => s.includes("世说新语·假谲")),
    "望梅止渴应从「典故出处与史料分层（重要）」提取",
  );
});

test("反向夹具：家长说明缺失或清空史料性质边界小节时，编译必须硬失败并指明违规文件", async () => {
  // 1) 删除小节标题
  await withWikiFixture("missing-boundary-section", async (rootDir, outputDir) => {
    const relPath = "wiki/synthesis/parent-notes/375-谢道韫咏雪-家长说明.md";
    const full = path.join(rootDir, relPath);
    const before = await readFile(full, "utf8");
    const stripped = before.replace(/## 史料边界[\s\S]*?(?=## 讲述建议)/, "");
    assert.notEqual(stripped, before, "应成功移除「## 史料边界」小节");
    await writeFile(full, stripped, "utf8");

    await assert.rejects(
      () => runExport({ rootDir, outputDir }),
      (error) => {
        assert.ok(error instanceof Error);
        assert.ok(error.message.includes("story_010_xie_daoyun_yong_xue"), `应指明故事：${error.message}`);
        assert.ok(error.message.includes(relPath), `应指明家长说明路径：${error.message}`);
        assert.match(error.message, /史料性质边界/);
        return true;
      },
    );
  });

  // 2) 保留标题但正文为空
  await withWikiFixture("empty-boundary-section", async (rootDir, outputDir) => {
    const relPath = "wiki/synthesis/parent-notes/228-马谡失街亭-家长说明.md";
    const full = path.join(rootDir, relPath);
    const before = await readFile(full, "utf8");
    const emptied = before.replace(/## 正史与文学区分[\s\S]*?(?=## 地图提示)/, "## 正史与文学区分\n\n");
    assert.notEqual(emptied, before, "应成功清空「## 正史与文学区分」正文");
    await writeFile(full, emptied, "utf8");

    await assert.rejects(
      () => runExport({ rootDir, outputDir }),
      (error) => {
        assert.ok(error instanceof Error);
        assert.ok(error.message.includes("story_017_ma_su_shi_jieting"), `应指明故事：${error.message}`);
        assert.ok(error.message.includes(relPath), `应指明家长说明路径：${error.message}`);
        assert.match(error.message, /史料性质边界/);
        return true;
      },
    );
  });
});
