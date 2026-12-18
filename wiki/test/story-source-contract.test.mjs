// 故事产物来源与史料边界契约测试（SPEC 0006 / T20.1–T20.2）
//
// 缝合点：真实生产编译入口 runExport → 导出的 story-*.json 与 event_*.json 产物。
// 只验证下游与前台可观测的外部产物契约与违规时的 fail-closed 行为，不测内部私有函数。
// 为避免同义反复（tdd anti-pattern: tautological），全库原典断言采用独立的正向古籍白名单，
// 不复制编译器的黑名单正则。

import { test } from "node:test";
import assert from "node:assert/strict";
import { runExport, STORY_CONFIGS } from "../scripts/export-history-data.ts";
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const WIKI_ROOT = path.join(REPO_ROOT, "wiki");

// 独立正向白名单：当前知识库故事允许作为主轴原典落款的古代典籍基名（不含篇名后缀）。
const KNOWN_ANCIENT_CLASSICS = new Set([
  "史记",
  "汉书",
  "后汉书",
  "三国志",
  "三国演义",
  "汉晋春秋",
  "资治通鉴",
  "晋书",
  "世说新语",
  "高僧传",
  "伤寒杂病论",
  "兰亭集序",
  "桃花源记",
]);

// 《世说新语》36 门完整闭集（上卷 4 门 + 中卷 9 门 + 下卷 23 门）。
const SHISHUO_36_CHAPTERS = new Set([
  "德行", "言语", "政事", "文学",
  "方正", "雅量", "识鉴", "赏誉", "品藻", "规箴", "捷悟", "夙惠", "豪爽",
  "容止", "自新", "企羡", "伤逝", "栖逸", "贤媛", "术解", "巧艺", "宠礼",
  "任诞", "简傲", "排调", "轻诋", "假谲", "黜免", "俭啬", "汰侈", "忿狷",
  "谗险", "尤悔", "纰漏", "惑溺", "仇隙",
]);

const EXISTING_10_SHISHUO_EXPECTATIONS = [
  { storyId: "story_005_wang_mei_zhi_ke", chapter: "假谲", quoteSubstr: "前有大梅林，饶子，甘酸可以解渴" },
  { storyId: "story_006_cao_zhi_qi_bu_cheng_shi", chapter: "文学", quoteSubstr: "本自同根生，相煎何太急" },
  { storyId: "story_007_wang_rong_dao_bian_ku_li", chapter: "雅量", quoteSubstr: "树在道边而多子，此必苦李" },
  { storyId: "story_008_ji_shao_he_li_ji_qun", chapter: "容止", quoteSubstr: "卓卓如野鹤之在鸡群" },
  { storyId: "story_009_guan_ning_ge_xi", chapter: "德行", quoteSubstr: "子非吾友也" },
  { storyId: "story_010_xie_daoyun_yong_xue", chapter: "言语", quoteSubstr: "未若柳絮因风起" },
  { storyId: "story_011_wang_xizhi_tan_fu_dong_chuang", chapter: "雅量", quoteSubstr: "在东床上坦腹食，如不闻" },
  { storyId: "story_012_gu_kai_zhi_jian_zhi_jia_jing", chapter: "排调", quoteSubstr: "顾长康啖甘蔗，先食尾" },
  { storyId: "story_014_wang_huizhi_xue_ye_fang_dai", chapter: "任诞", quoteSubstr: "乘兴而行，兴尽而返，何必见戴" },
  { storyId: "story_015_yang_xiu_jue_miao_hao_ci", chapter: "捷悟", quoteSubstr: "黄绢幼妇，外孙齑臼" },
];

let baseExportsPromise = null;

function loadStoryExports() {
  if (!baseExportsPromise) {
    baseExportsPromise = (async () => {
      const outputParent = await mkdtemp(path.join(os.tmpdir(), "hm-story-source-base-"));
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
    })();
  }
  return baseExportsPromise;
}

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

test("全库导出故事与事件产物的 bibliography 非空、无残留书名号，且每项基名均属已知古代主轴原典", async () => {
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
      if (/[《》]/.test(item)) {
        offenders.push(`${name}: 产物词条不应含书名号（${item}）`);
      }
      const baseBook = item.split("·")[0].replace(/（[^）]*）$/, "").trim();
      if (!KNOWN_ANCIENT_CLASSICS.has(baseBook)) {
        offenders.push(`${name}: 非古代主轴原典词条「${item}」（基名「${baseBook}」不在原典白名单）`);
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

  assert.deepEqual(offenders, [], `发现违规 bibliography 词条：\n${offenders.join("\n")}`);
});

test("全库产物与夹具：书名·篇名自动消去裸书名、复合书名号正确拆解、来源总表新登共读读本自动滤除", async () => {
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

  const byId = new Map(stories.map((s) => [s.json.story_id, s.json.sources.bibliography]));
  assert.deepEqual(byId.get("story_000_xiang_yu_wujiang"), ["史记·项羽本纪"]);
  assert.deepEqual(byId.get("story_001_cai_lun_zao_zhi"), ["后汉书"]);
  assert.deepEqual(
    byId.get("story_015_yang_xiu_jue_miao_hao_ci"),
    ["后汉书·列女传", "世说新语·捷悟"],
    "杨修绝妙好辞应消去裸书名「后汉书」「世说新语」，只保留具体篇名",
  );

  // 夹具验证：
  // 1) 在《历史来源总表》第二节新登记一本此前未知的现代共读读本，无需改代码即自动过滤；
  // 2) 注入复合书名号（《史记·项羽本纪》《汉书》并列、《三国志》（含裴注））与教学/口述杂项，均正确规整且无残留《》。
  await withWikiFixture("merge-and-registry-filter", async (rootDir, outputDir) => {
    await replaceInFile(
      rootDir,
      "wiki/sources/历史来源总表.md",
      "| 果麦 · 戴建业《漫画世说新语》 |",
      "| 测试童书社《给孩子的楚汉故事绘本》 | 儿童自主阅读 | 测试新增共读读本自动过滤 | 仅测试 |\n| 果麦 · 戴建业《漫画世说新语》 |",
    );
    await replaceInFile(
      rootDir,
      "wiki/sources/前202-项羽乌江自刎-史料提要.md",
      "  - 史记·项羽本纪\n",
      [
        "  - 史记",
        "  - 《史记·项羽本纪》《汉书》",
        "  - 《三国志》（含裴注）",
        "  - 给孩子的楚汉故事绘本",
        "  - 测试童书社《给孩子的楚汉故事绘本》",
        "  - 亲子讲义",
        "  - 儿童口述",
        "  - 果麦·戴建业《漫画世说新语》",
        "  - 歪歪兔《世说新语来了！（精装典藏版）：在名士故事中轻松读懂小古文》",
        "",
      ].join("\n"),
    );
    await runExport({ rootDir, outputDir });
    const [story000, event000] = await readStoryAndEventExports(
      outputDir,
      "story-000-xiang-yu-wujiang.json",
      "event_xiang_yu_wujiang_202_bce.json",
    );
    assert.deepEqual(story000.sources.bibliography, ["汉书", "三国志（含裴注）", "史记·项羽本纪"]);
    assert.deepEqual(event000.sources.bibliography, ["汉书", "三国志（含裴注）", "史记·项羽本纪"]);
  });
});

async function readStoryAndEventExports(outputDir, storyFile, eventFile) {
  return Promise.all([
    readFile(path.join(outputDir, storyFile), "utf8").then((raw) => JSON.parse(raw)),
    readFile(path.join(outputDir, eventFile), "utf8").then((raw) => JSON.parse(raw)),
  ]);
}

async function assertBibliographyRejectsStory(rootDir, outputDir, storyId) {
  await assert.rejects(
    () => runExport({ rootDir, outputDir }),
    (error) => {
      assert.ok(error instanceof Error);
      assert.ok(
        error.message.includes(storyId),
        `报错应指明违规故事，实际：${error.message}`,
      );
      assert.match(error.message, /主轴原典|bibliography/);
      return true;
    },
  );
}

test("反向夹具：净化后若某故事无任何主轴原典（仅剩口述/共读读本/路径杂项），编译必须硬失败并指明故事", async () => {
  await withWikiFixture("empty-anchor-bib", async (rootDir, outputDir) => {
    await replaceInFile(
      rootDir,
      "wiki/entities/events/220-曹植七步成诗.md",
      "  - 世说新语·文学\n",
      "  - 漫画世说新语\n  - historical-digests/220-曹植七步成诗-史料提要.md\n",
    );
    await replaceInFile(
      rootDir,
      "wiki/sources/220-曹植七步成诗-史料提要.md",
      "  - 世说新语·文学\n",
      "  - 家长讲述\n  - 世说新语来了\n",
    );

    await assertBibliographyRejectsStory(rootDir, outputDir, "story_006_cao_zhi_qi_bu_cheng_shi");
  });
});

test("反向夹具：T21.2 五份《史记》共读读本、分册名、编注者与音频导读均被滤除，单独作来源时编译硬失败", async () => {
  const shijiReadingEditions = [
    "《藏在地图里的史记》",
    "刘鹤",
    "麦芽文化",
    "《写给孩子的〈史记〉》",
    "《写给孩子的《史记》》",
    "《写给孩子的<史记>》",
    "写给孩子的史记",
    "《天子与诸侯》",
    "《谋臣与名相》",
    "《国难思良将》",
    "《诸子与百家》",
    "《士人的绝唱》",
    "孙立权",
    "李大成",
    "卢丽艳",
    "吉林出版集团",
    "中华书局「三全本」《史记》",
    "陈曦",
    "周旻",
    "韩兆琦",
    "商务印书馆《史记通解》",
    "《史记通解》",
    "张大可",
    "丁德科",
    "商务印书馆",
    "杨照《史记百讲》",
    "《史记百讲》",
    "杨照",
  ];

  await withWikiFixture("shiji-reading-editions-filter", async (rootDir, outputDir) => {
    await replaceInFile(
      rootDir,
      "wiki/sources/前202-项羽乌江自刎-史料提要.md",
      "  - 史记·项羽本纪\n",
      ["  - 史记·项羽本纪", ...shijiReadingEditions.map((item) => `  - ${item}`), ""].join("\n"),
    );
    await runExport({ rootDir, outputDir });
    const [story000, event000] = await readStoryAndEventExports(
      outputDir,
      "story-000-xiang-yu-wujiang.json",
      "event_xiang_yu_wujiang_202_bce.json",
    );
    assert.deepEqual(story000.sources.bibliography, ["史记·项羽本纪"]);
    assert.deepEqual(event000.sources.bibliography, ["史记·项羽本纪"]);
  });

  await withWikiFixture("shiji-reading-editions-sole-source-fail", async (rootDir, outputDir) => {
    await replaceInFile(
      rootDir,
      "wiki/entities/events/前202-项羽乌江自刎.md",
      "  - 史记·项羽本纪\n",
      "  - 《写给孩子的《史记》》\n  - 《写给孩子的<史记>》\n  - 《藏在地图里的史记》\n  - 《天子与诸侯》\n  - 《谋臣与名相》\n  - 《国难思良将》\n  - 《诸子与百家》\n  - 《士人的绝唱》\n",
    );
    await replaceInFile(
      rootDir,
      "wiki/sources/前202-项羽乌江自刎-史料提要.md",
      "  - 史记·项羽本纪\n",
      "  - 孙立权\n  - 李大成\n  - 卢丽艳\n  - 刘鹤\n  - 麦芽文化\n  - 吉林出版集团\n",
    );
    await replaceInFile(
      rootDir,
      "wiki/sources/前202-项羽乌江自刎-史记摘录.md",
      "  - 史记·项羽本纪\n",
      "  - 商务印书馆《史记通解》\n  - 张大可\n  - 丁德科\n  - 陈曦\n  - 周旻\n  - 韩兆琦\n  - 杨照《史记百讲》\n",
    );

    await assertBibliographyRejectsStory(rootDir, outputDir, "story_000_xiang_yu_wujiang");
  });
});

test("全库导出故事产物均非空携带 panel.source_boundary（兼容四种标题、按优先级合并同页双小节且清除内部参见尾巴）", async () => {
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
      assert.doesNotMatch(line, /参见\s*正史与文学边界/, `${name}: 不得残留断裂的内部参见尾巴（${line}）`);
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
  // 2) 「正史 / 文学区分」标题（含粗体的列表）
  assert.ok(
    byId.get("story_004_zhu_jiu_lun_ying_xiong").some((s) => s.startsWith("正史：")),
    "煮酒论英雄应从「正史 / 文学区分」提取并剥离粗体标记",
  );
  // 3) 同页兼有「正史 / 文学区分」与「史料边界」（杨修绝妙好辞）：按优先级保留导语在前、6 条具体考据在后，不丢细节
  const yangXiuBoundary = byId.get("story_015_yang_xiu_jue_miao_hao_ci");
  assert.ok(
    yangXiuBoundary[0].includes("笔记小说 + 传说附会"),
    "杨修绝妙好辞首条应为更高优先级的「正史 / 文学区分」导语",
  );
  assert.ok(
    yangXiuBoundary.some((s) => s.includes("后汉书·列女传") && s.includes("曹娥碑")),
    "杨修绝妙好辞不得丢失同页「史料边界」中的具体考据条目",
  );
  // 4) 「史料边界」标题
  assert.ok(
    byId.get("story_010_xie_daoyun_yong_xue").some((s) => s.includes("世说新语·言语")),
    "谢道韫咏雪应从「史料边界」提取",
  );
  // 5) 「典故出处与史料分层（重要）」标题
  assert.ok(
    byId.get("story_005_wang_mei_zhi_ke").some((s) => s.includes("世说新语·假谲")),
    "望梅止渴应从「典故出处与史料分层（重要）」提取",
  );
});

test("反向夹具：家长说明缺失或清空史料性质边界小节时，编译必须硬失败并指明违规文件", async () => {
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

function assertStoryQuotesAndFlow(story, { storyId, quotes, quoteSourceLabel = "主轴原典" }) {
  assert.ok(story, `缺少故事产物 ${storyId}`);
  const anchors = story?.panel?.memory_anchors ?? [];
  assert.ok(anchors.length >= 1, `${storyId} 的 panel.memory_anchors 不得为空`);
  for (const quote of quotes) {
    assert.ok(
      anchors.some((anchor) => anchor.includes(quote)),
      `${storyId} 的 panel.memory_anchors 应含${quoteSourceLabel}原典点睛句「${quote}」，实际：${JSON.stringify(anchors)}`,
    );
  }

  const flowLen = story?.narration_flow?.length ?? 0;
  assert.ok(
    flowLen >= 6 && flowLen <= 8,
    `${storyId} 的 narration_flow 行数应在 6–8 行以满足 verify:story --strict，实际：${flowLen} 行`,
  );
}

function assertShishuoChapterAndQuotes(story, { storyId, chapter, quotes }) {
  assert.ok(story, `缺少故事产物 ${storyId}`);
  const expectedRef = `世说新语·${chapter}`;
  assert.ok(
    story.sources.bibliography.includes(expectedRef),
    `${storyId} 的 sources.bibliography 应包含「${expectedRef}」，实际：${JSON.stringify(story.sources.bibliography)}`,
  );
  assert.ok(
    !story.sources.bibliography.includes("世说新语"),
    `${storyId} 的 sources.bibliography 不得残留裸「世说新语」`,
  );
  assertStoryQuotesAndFlow(story, {
    storyId,
    quotes,
    quoteSourceLabel: `《世说新语·${chapter}》`,
  });
}

test("SPEC 0006 / T20.2：全库凡引用《世说新语》的故事产物均精确到 36 门具体门类，既有 10 篇含点睛小古文原句且《七步成诗》厘清四句/六句版本边界", async () => {
  assert.equal(SHISHUO_36_CHAPTERS.size, 36, "《世说新语》门类白名单应完整覆盖 36 门");
  const { stories } = await loadStoryExports();
  const storiesById = new Map(stories.map((entry) => [entry.json.story_id, entry]));

  // 1) 全库不变量：任何引用《世说新语》的故事产物不得停留在裸「世说新语」，且门类必须属 36 门之一
  const chapterOffenders = [];
  for (const { name, json: story } of stories) {
    const bib = story?.sources?.bibliography ?? [];
    for (const item of bib) {
      if (item === "世说新语" || item.startsWith("世说新语·")) {
        const parts = item.split("·");
        const chapter = parts.length === 2 ? parts[1].trim() : "";
        if (!SHISHUO_36_CHAPTERS.has(chapter)) {
          chapterOffenders.push(`${name}: 《世说新语》落款必须精确到 36 门之一（实际：「${item}」）`);
        }
      }
    }
  }
  assert.deepEqual(chapterOffenders, [], chapterOffenders.join("\n"));

  // 2) 既有 10 篇逐篇核对门类落款、点睛小古文原句与讲述脉络 6–8 行（strict 门槛）
  for (const { storyId, chapter, quoteSubstr } of EXISTING_10_SHISHUO_EXPECTATIONS) {
    assertShishuoChapterAndQuotes(storiesById.get(storyId)?.json, {
      storyId,
      chapter,
      quotes: [quoteSubstr],
    });
  }

  // 3) 《曹植七步成诗》史料边界须如实厘清今本《世说新语·文学》六句本与后世「煮豆燃豆萁」四句通行本边界
  const qibuBoundary = storiesById.get("story_006_cao_zhi_qi_bu_cheng_shi").json.panel.source_boundary.join("\n");
  assert.match(qibuBoundary, /世说新语·文学/);
  assert.match(qibuBoundary, /六句/);
  assert.match(qibuBoundary, /四句/);
  assert.match(qibuBoundary, /煮豆持作羹/);
  assert.match(qibuBoundary, /煮豆燃豆萁/);
  assert.match(qibuBoundary, /漫叟诗话|三国演义/);
});

async function assertStoryBatchContract(expectations) {
  const { stories } = await loadStoryExports();
  const storiesById = new Map(stories.map((entry) => [entry.json.story_id, entry.json]));
  const siteGeneratedDir = path.join(REPO_ROOT, "site", "public", "data", "generated");
  const siteRail = JSON.parse(await readFile(path.join(siteGeneratedDir, "timeline-rail.json"), "utf8"));

  for (const expected of expectations) {
    const story = storiesById.get(expected.storyId);
    assertStoryQuotesAndFlow(story, expected);
    assert.equal(story.event.year, expected.year, `${expected.storyId} 主年份应为 ${expected.year}`);
    assert.deepEqual(
      [...story.sources.bibliography].sort(),
      [...expected.bibliography].sort(),
      `${expected.storyId} 主轴原典落款须精确匹配（不混入未载该轶事的正史）`,
    );
    const expectedPlaceIds = expected.placeIds ?? [expected.placeId];
    for (const placeId of expectedPlaceIds) {
      assert.ok(
        (story.places ?? []).some((p) => p.id === placeId),
        `${expected.storyId} 应锚定地点 ${placeId}`,
      );
    }
    assert.deepEqual(story.tags, expected.tags, `${expected.storyId} 知识标签须符合规格`);

    const syncedStory = JSON.parse(await readFile(path.join(siteGeneratedDir, expected.outputFile), "utf8"));
    assert.deepEqual(syncedStory, story, `${expected.outputFile} 已同步至 site/public/data/generated 且内容逐字段一致`);
    const railItem = (siteRail.milestones ?? []).find((m) => m.story_id === expected.storyId);
    assert.equal(railItem?.story_status, "recorded", `${expected.storyId} 在站点 timeline-rail 中已点亮`);
  }

  return { storiesById, siteRail };
}

function assertSingleLineRoute(story) {
  const features = story?.scene?.geojson?.features ?? [];
  assert.equal(features.length, 1);
  assert.equal(features[0]?.geometry?.type, "LineString");
  const coords = features[0].geometry.coordinates;
  assert.ok(coords.length >= 3, `${story?.story_id} 路线至少 3 个顶点`);
  return coords;
}

const T20_3_BATCH_EXPECTATIONS = [
  {
    storyId: "story_021_kong_rong_xiao_shi_liao_liao",
    outputFile: "story-021-kong-rong-xiao-shi-liao-liao.json",
    year: 163,
    placeIds: ["place_luoyang_eastern_han"],
    chapter: "言语",
    bibliography: ["后汉书·孔融传", "世说新语·言语"],
    quotes: ["小时了了，大未必佳", "想君小时，必当了了"],
    tags: ["人物", "典故"],
  },
  {
    storyId: "story_022_chen_tai_qiu_yu_you_qi",
    outputFile: "story-022-chen-tai-qiu-yu-you-qi.json",
    year: 165,
    placeIds: ["place_yingchuan"],
    chapter: "方正",
    bibliography: ["世说新语·方正"],
    quotes: ["日中不至，则是无信；对子骂父，则是无礼"],
    tags: ["人物", "典故"],
  },
  {
    storyId: "story_023_cao_cao_chuang_tou_zhuo_dao_ren",
    outputFile: "story-023-cao-cao-chuang-tou-zhuo-dao-ren.json",
    year: 216,
    placeIds: ["place_yecheng"],
    chapter: "容止",
    bibliography: ["世说新语·容止"],
    quotes: ["魏王雅望非常，然床头捉刀人，此乃英雄也"],
    tags: ["人物", "典故"],
  },
  {
    storyId: "story_024_ji_kang_guang_ling_san",
    outputFile: "story-024-ji-kang-guang-ling-san.json",
    year: 263,
    placeIds: ["place_luoyang"],
    chapter: "雅量",
    bibliography: ["晋书·嵇康传", "世说新语·雅量"],
    quotes: ["《广陵散》于今绝矣"],
    tags: ["人物", "典故"],
  },
];

test("SPEC 0006 / T20.3：汉末曹魏 4 篇新增故事包产物精确落款、同步站点可达性与星槎「故事 + ✽ 典故」契约", async () => {
  const { storiesById } = await assertStoryBatchContract(T20_3_BATCH_EXPECTATIONS);

  // 《曹操床头捉刀人》史料边界须讲清《三国志·崔琰传》与《世说新语·容止》轶事之别；《嵇康广陵散》建立嵇康/嵇绍父子关联
  const zhuodaoBoundary = storiesById.get("story_023_cao_cao_chuang_tou_zhuo_dao_ren").panel.source_boundary.join("\n");
  assert.match(zhuodaoBoundary, /三国志·崔琰传/);
  assert.match(zhuodaoBoundary, /世说新语·容止/);
  const jikangPeopleIds = storiesById.get("story_024_ji_kang_guang_ling_san").people.map((p) => p.id);
  assert.deepEqual(jikangPeopleIds, ["person_ji_kang", "person_ji_shao"]);
});

const T20_4_BATCH_EXPECTATIONS = [
  {
    storyId: "story_025_san_guo_gui_jin",
    outputFile: "story-025-san-guo-gui-jin.json",
    year: 280,
    placeIds: ["place_luoyang", "place_jiankang"],
    chapter: "汰侈",
    bibliography: ["晋书·武帝纪", "晋书·石崇传", "世说新语·汰侈"],
    quotes: ["石崇与王恺争豪"],
    tags: ["山河/都城", "制度/战事", "典故"],
  },
  {
    storyId: "story_026_zhen_liu_shu_shi",
    outputFile: "story-026-zhen-liu-shu-shi.json",
    year: 285,
    placeIds: ["place_luoyang"],
    chapter: "排调",
    bibliography: ["晋书·孙楚传", "世说新语·排调"],
    quotes: ["所以枕流，欲洗其耳；所以漱石，欲砺其齿"],
    tags: ["人物", "典故"],
  },
  {
    storyId: "story_027_chun_lu_zhi_si",
    outputFile: "story-027-chun-lu-zhi-si.json",
    year: 302,
    placeIds: ["place_luoyang", "place_wujun"],
    chapter: "识鉴",
    bibliography: ["晋书·张翰传", "世说新语·识鉴"],
    quotes: ["人生贵得适意尔"],
    tags: ["人物", "山河/都城", "典故"],
  },
];

test("SPEC 0006 / T20.4：西晋 3 篇新增故事包产物落款、280 同年双故事不串行、张翰南归路线与版本边界契约", async () => {
  const { storiesById, siteRail } = await assertStoryBatchContract(T20_4_BATCH_EXPECTATIONS);

  // 硬约束 4：280 年同时存在《鹤立鸡群》（ms_079）与《三国归晋》（ms_082），两侧 timeline.lesson 不得串行
  const sanguiStory = storiesById.get("story_025_san_guo_gui_jin");
  const heliStory = storiesById.get("story_008_ji_shao_he_li_ji_qun");
  const sanguiRail = (siteRail.milestones ?? []).find((m) => m.story_id === "story_025_san_guo_gui_jin");
  const heliRail = (siteRail.milestones ?? []).find((m) => m.story_id === "story_008_ji_shao_he_li_ji_qun");
  assert.equal(sanguiStory.event.title, "三国归晋");
  assert.equal(sanguiRail?.milestone_id, "ms_082");
  assert.equal(sanguiStory.timeline.label, "三国归晋");
  assert.equal(sanguiStory.timeline.lesson, "分久必合，但合起来的天下还要学会怎么守住");
  assert.equal(heliRail?.milestone_id, "ms_079");
  assert.equal(heliStory.timeline.lesson, "真正的气质是从心里长出来的自信");

  const sanguiBoundary = sanguiStory.panel.source_boundary.join("\n");
  assert.match(sanguiBoundary, /嫉己之宝/);
  assert.match(sanguiBoundary, /恺怳然自失矣/);

  // 《莼鲈之思》由北（洛阳）向南（吴郡）LineString 路线与 map_bounds 2–3° 外扩，且史料边界区分《世说》与《晋书》字句差异
  const chunluStory = storiesById.get("story_027_chun_lu_zhi_si");
  const coords = assertSingleLineRoute(chunluStory);
  assert.ok(coords[0][1] > coords[coords.length - 1][1], "路线应由北（洛阳）向南（吴郡）延伸");
  const [west, south, east, north] = chunluStory.scene.bounds;
  assert.ok(west <= 110.5 && south <= 29.3 && east >= 122.6 && north >= 36.6, "map_bounds 须覆盖洛阳与吴郡并外扩 2–3°");

  const chunluBoundary = chunluStory.panel.source_boundary.join("\n");
  assert.match(chunluBoundary, /世说新语·识鉴/);
  assert.match(chunluBoundary, /晋书·张翰传/);
  assert.match(chunluBoundary, /适意尔/);
  assert.match(chunluBoundary, /适志/);
  assert.match(chunluBoundary, /莼羹/);
});

const T20_5_BATCH_EXPECTATIONS = [
  {
    storyId: "story_028_kan_sha_wei_jie",
    outputFile: "story-028-kan-sha-wei-jie.json",
    year: 312,
    placeIds: ["place_yuzhang", "place_jiankang"],
    chapter: "容止",
    bibliography: ["晋书·卫玠传", "世说新语·容止"],
    quotes: ["观者如堵墙", "看杀卫玠"],
    tags: ["人物", "山河/都城", "典故"],
  },
  {
    storyId: "story_029_yi_guan_nan_du",
    outputFile: "story-029-yi-guan-nan-du.json",
    year: 317,
    placeIds: ["place_luoyang", "place_jiankang"],
    chapter: "言语",
    bibliography: ["晋书·王导传", "世说新语·言语"],
    quotes: ["风景不殊，正自有山河之异", "当共戮力王室，克复神州，何至作楚囚相对"],
    tags: ["人物", "山河/都城", "制度/战事", "典故"],
  },
  {
    storyId: "story_030_guan_zhong_kui_bao",
    outputFile: "story-030-guan-zhong-kui-bao.json",
    year: 351,
    placeIds: ["place_shanyin"],
    chapter: "方正",
    bibliography: ["晋书·王献之传", "世说新语·方正"],
    quotes: ["此郎亦管中窥豹，时见一斑"],
    tags: ["人物", "典故"],
  },
  {
    storyId: "story_031_zhi_dun_fang_he",
    outputFile: "story-031-zhi-dun-fang-he.json",
    year: 358,
    placeIds: ["place_shanxian"],
    chapter: "言语",
    bibliography: ["世说新语·言语"],
    quotes: ["既有凌霄之姿，何肯为人作耳目近玩"],
    tags: ["人物", "典故"],
  },
];

test("SPEC 0006 / T20.5：永嘉南迁、衣冠南渡（点亮 ms_084）与东晋风雅 4 篇故事包产物契约", async () => {
  const { storiesById, siteRail } = await assertStoryBatchContract(T20_5_BATCH_EXPECTATIONS);

  // 1) 《看杀卫玠》：新增豫章（今南昌）坐标合法（lat 在前、lng 在后），沿江由豫章东下建康 LineString 路线
  const weijieStory = storiesById.get("story_028_kan_sha_wei_jie");
  const yuzhang = (weijieStory.places ?? []).find((p) => p.id === "place_yuzhang");
  assert.ok(yuzhang && yuzhang.lat >= 28 && yuzhang.lat <= 29.5 && yuzhang.lng >= 115 && yuzhang.lng <= 117);
  const weijieCoords = assertSingleLineRoute(weijieStory);
  assert.ok(weijieCoords[0][0] < weijieCoords[weijieCoords.length - 1][0]);

  // 2) 《衣冠南渡》：复用并点亮既有 ms_084，标题逐字一致，洛阳→建康南迁路线与 bounds 外扩 2–3°，史料边界辨析新亭异文
  const nanduStory = storiesById.get("story_029_yi_guan_nan_du");
  const nanduRail = (siteRail.milestones ?? []).find((m) => m.story_id === "story_029_yi_guan_nan_du");
  assert.equal(nanduStory.event.title, "衣冠南渡");
  assert.equal(nanduRail?.milestone_id, "ms_084");
  assert.equal(nanduStory.timeline.label, "衣冠南渡");
  const nanduCoords = assertSingleLineRoute(nanduStory);
  assert.ok(nanduCoords[0][1] > nanduCoords[nanduCoords.length - 1][1]);
  const [west, south, east, north] = nanduStory.scene.bounds;
  assert.ok(west <= 110.45 && south <= 30.06 && east >= 120.80 && north >= 36.66);
  const nanduBoundary = nanduStory.panel.source_boundary.join("\n");
  assert.match(nanduBoundary, /正自有山河之异/);
  assert.match(nanduBoundary, /举目有江河之异/);

  // 3) 《管中窥豹》与《支遁放鹤》：代表年 certainty=low；王献之关联父王羲之；支遁放鹤辨析「冲天之物」非《世说》原句
  const kuibaoStory = storiesById.get("story_030_guan_zhong_kui_bao");
  assert.equal(kuibaoStory.map_plan.certainty, "low");
  assert.deepEqual(
    kuibaoStory.people.map((p) => p.id),
    ["person_wang_xianzhi", "person_wang_xizhi"],
  );

  const fangheStory = storiesById.get("story_031_zhi_dun_fang_he");
  assert.equal(fangheStory.map_plan.certainty, "low");
  const fangheBoundary = fangheStory.panel.source_boundary.join("\n");
  assert.match(fangheBoundary, /冲天之物/);
});

const T20_6_BATCH_EXPECTATIONS = [
  {
    storyId: "story_032_mu_you_ru_ci",
    outputFile: "story-032-mu-you-ru-ci.json",
    year: 369,
    placeIds: ["place_jiankang", "place_jincheng"],
    bibliography: ["晋书·桓温传", "世说新语·言语"],
    quotes: ["木犹如此，人何以堪"],
    tags: ["人物", "山河/都城", "典故"],
  },
  {
    storyId: "story_033_fei_shui_zhi_zhan",
    outputFile: "story-033-fei-shui-zhi-zhan.json",
    year: 383,
    placeIds: ["place_shangyu", "place_jiankang", "place_feishui"],
    bibliography: ["晋书·谢安传", "世说新语·排调", "世说新语·雅量"],
    quotes: ["安石不肯出，将如苍生何", "小儿辈大破贼"],
    tags: ["人物", "山河/都城", "制度/战事", "典故"],
  },
  {
    storyId: "story_034_tao_hua_yuan_ji",
    outputFile: "story-034-tao-hua-yuan-ji.json",
    year: 421,
    placeIds: ["place_wuling", "place_chaisang"],
    bibliography: ["桃花源记"],
    quotes: ["芳草鲜美，落英缤纷", "复行数十步，豁然开朗", "不知有汉，无论魏晋"],
    tags: ["人物", "山河/都城", "典故"],
  },
];

test("SPEC 0006 / T20.6：江乘金城考辨、淝水之战（点亮 ms_090）与《桃花源记》理想乡边界收官契约", async () => {
  const { storiesById, siteRail } = await assertStoryBatchContract(T20_6_BATCH_EXPECTATIONS);

  // 1) 《木犹如此》：金城坐标严格落在建康东北江乘（今南京东北/句容北，绝非甘肃兰州），北伐 LineString 向北延伸
  const muyouStory = storiesById.get("story_032_mu_you_ru_ci");
  const jincheng = (muyouStory.places ?? []).find((p) => p.id === "place_jincheng");
  assert.ok(
    jincheng && jincheng.lat >= 31.8 && jincheng.lat <= 32.5 && jincheng.lng >= 118.6 && jincheng.lng <= 119.3,
    `江乘金城坐标须落在南京东北/句容北一带，实际：${JSON.stringify(jincheng)}`,
  );
  const muyouCoords = assertSingleLineRoute(muyouStory);
  assert.ok(muyouCoords[0][1] < muyouCoords[muyouCoords.length - 1][1], "北伐路线应自江南向北延伸");
  const muyouBoundary = muyouStory.panel.source_boundary.join("\n");
  assert.match(muyouBoundary, /世说新语·言语/);
  assert.match(muyouBoundary, /晋书/);

  // 2) 《淝水之战》：复用并点亮既有 ms_090，标题逐字为「淝水之战」，东山(上虞)→建康→淝水路线，辨析「小儿辈大破贼 / 遂已破贼」两本异文
  const feishuiStory = storiesById.get("story_033_fei_shui_zhi_zhan");
  const feishuiRail = (siteRail.milestones ?? []).find((m) => m.story_id === "story_033_fei_shui_zhi_zhan");
  assert.equal(feishuiStory.event.title, "淝水之战");
  assert.equal(feishuiRail?.milestone_id, "ms_090");
  assert.equal(feishuiStory.timeline.label, "淝水之战");
  const feishuiPlace = (feishuiStory.places ?? []).find((p) => p.id === "place_feishui");
  assert.ok(
    feishuiPlace && feishuiPlace.lat >= 32.0 && feishuiPlace.lat <= 33.2 && feishuiPlace.lng >= 116.2 && feishuiPlace.lng <= 117.3,
    `淝水坐标须落在安徽淮南寿县一带，实际：${JSON.stringify(feishuiPlace)}`,
  );
  const feishuiCoords = assertSingleLineRoute(feishuiStory);
  assert.ok(
    feishuiCoords[0][0] > feishuiCoords[feishuiCoords.length - 1][0] &&
      feishuiCoords[0][1] < feishuiCoords[feishuiCoords.length - 1][1],
    "路线应自东南会稽上虞东山经建康向西北淝水推进",
  );
  const feishuiBoundary = feishuiStory.panel.source_boundary.join("\n");
  assert.match(feishuiBoundary, /小儿辈大破贼/);
  assert.match(feishuiBoundary, /小儿辈遂已破贼/);
  assert.match(feishuiBoundary, /屐齿/);

  // 3) 《桃花源记》：实标武陵（湖南常德）与柴桑，关联既有诗人陶渊明，只画短程溪行 LineString 绝无 Polygon，注记与史料边界明示不在真实朝代疆域上
  const taoyuanStory = storiesById.get("story_034_tao_hua_yuan_ji");
  assert.deepEqual(
    taoyuanStory.people.map((p) => p.id),
    ["person_tao_yuan_ming"],
  );
  const wuling = (taoyuanStory.places ?? []).find((p) => p.id === "place_wuling");
  assert.ok(
    wuling && wuling.lat >= 28.5 && wuling.lat <= 29.6 && wuling.lng >= 111.0 && wuling.lng <= 112.3,
    `武陵坐标须落在湖南常德一带，实际：${JSON.stringify(wuling)}`,
  );
  assertSingleLineRoute(taoyuanStory);
  const annotationTexts = (taoyuanStory.scene?.annotations ?? []).map((a) => a.label).join("\n");
  assert.match(annotationTexts, /世外理想乡/);
  assert.match(annotationTexts, /不在真实朝代疆域上/);
  assert.doesNotMatch(annotationTexts, /版图|领土/);
  const taoyuanBoundary = taoyuanStory.panel.source_boundary.join("\n");
  assert.match(taoyuanBoundary, /世外理想乡/);
  assert.match(taoyuanBoundary, /不在真实朝代疆域上/);
  assert.doesNotMatch(taoyuanBoundary, /版图|领土/);
});

test("SPEC 0007 / T21.2：story_000（项羽乌江自刎）落款精确至史记·项羽本纪、点睛原句、史料边界与诚实口述状态契约", async () => {
  const { stories, eventsById } = await loadStoryExports();
  const story000 = stories.find((s) => s.json.story_id === "story_000_xiang_yu_wujiang")?.json;
  assert.ok(story000, "缺少 story_000_xiang_yu_wujiang 产物");

  assert.deepEqual(story000.sources.bibliography, ["史记·项羽本纪"]);
  assert.deepEqual(
    eventsById.get(story000.event.id)?.json?.sources?.bibliography,
    ["史记·项羽本纪"],
  );
  assert.equal(story000.narration_status, "unknown");
  assert.equal(story000.event.year, -202);
  assert.deepEqual(
    story000.places.map((p) => ({ id: p.id, lat: p.lat, lng: p.lng })),
    [
      { id: "place_gaixia", lat: 33.008, lng: 117.354 },
      { id: "place_wujiang", lat: 31.727, lng: 118.497 },
    ],
  );
  assertSingleLineRoute(story000);

  assertStoryQuotesAndFlow(story000, {
    storyId: "story_000_xiang_yu_wujiang",
    quotes: [
      "不肯过江东",
      "无颜见江东父老",
      "纵江东父兄怜而王我，我何面目见之？",
    ],
    quoteSourceLabel: "《史记·项羽本纪》",
  });
  for (const step of story000.narration_flow) {
    assert.equal(
      [...step.label].length,
      4,
      `story_000 讲述脉络标签「${step.label}」须严格为四字`,
    );
  }

  const boundary = story000.panel.source_boundary.join("\n");
  assert.match(boundary, /史记·项羽本纪/);
  assert.match(boundary, /夏日绝句/);
  assert.match(boundary, /不肯过江东/);
});

test("反向夹具：儿童口述页正文含占位标记却声明 narration_status: recorded 时硬失败；省略时不自动推断 recorded", async () => {
  // (b) 占位正文 + narration_status: recorded → 必须硬失败
  await withWikiFixture("fake-recorded-narration", async (rootDir, outputDir) => {
    const relPath = "wiki/sources/383-淝水之战-小星星讲述.md";
    const full = path.join(rootDir, relPath);
    const before = await readFile(full, "utf8");
    const injected = before.replace(
      "content_mode: 儿童口述",
      "content_mode: 儿童口述\nnarration_status: recorded",
    );
    assert.notEqual(injected, before, "应成功注入 narration_status: recorded");
    await writeFile(full, injected, "utf8");

    await assert.rejects(
      () => runExport({ rootDir, outputDir }),
      (error) => {
        assert.ok(error instanceof Error);
        assert.ok(
          error.message.includes("story_033_fei_shui_zhi_zhan"),
          `应指明故事 ID：${error.message}`,
        );
        assert.match(error.message, /narration_status|recorded|占位/);
        return true;
      },
    );
  });

  // (c) 省略 narration_status 且删净占位标记 → 仍返回 unknown（绝不自动推断 recorded）
  await withWikiFixture("omit-narration-status-no-placeholder", async (rootDir, outputDir) => {
    const relPath = "wiki/sources/383-淝水之战-小星星讲述.md";
    const full = path.join(rootDir, relPath);
    const before = await readFile(full, "utf8");
    const cleaned = before.replace(
      /儿童口述记录位[\s\S]*$/,
      "这是一段没有显式声明 narration_status 的测试口述记录文本。",
    );
    assert.notEqual(cleaned, before, "应成功替换占位正文");
    await writeFile(full, cleaned, "utf8");

    await runExport({ rootDir, outputDir });
    const exportedStory = JSON.parse(
      await readFile(path.join(outputDir, "story-033-fei-shui-zhi-zhan.json"), "utf8"),
    );
    assert.equal(exportedStory.narration_status, "unknown");
  });
});

test("SPEC 0007 / T21.3：周亚夫治军（story_035）校正至 -158、真实口述 recorded、史记·绛侯周勃世家落款与长安→细柳营路线契约", async () => {
  const { stories, eventsById } = await loadStoryExports();
  const story035 = stories.find((s) => s.json.story_id === "story_035_zhou_ya_fu_zhi_jun")?.json;
  assert.ok(story035, "缺少 story_035_zhou_ya_fu_zhi_jun 产物");

  assert.equal(story035.event.year, -158);
  assert.equal(story035.event.title, "周亚夫治军");
  assert.equal(story035.timeline.year, -158);
  assert.equal(story035.timeline.label, "周亚夫治军");
  assert.equal(story035.narration_status, "recorded");
  assert.deepEqual(story035.tags, ["人物", "制度/战事", "典故"]);
  assert.deepEqual(story035.sources.bibliography, ["史记·绛侯周勃世家"]);
  assert.deepEqual(
    eventsById.get(story035.event.id)?.json?.sources?.bibliography,
    ["史记·绛侯周勃世家"],
  );
  assert.ok(
    story035.sources.raw_files.includes("kids-narration/周亚夫治军.md"),
    `sources.raw_files 应保留真实口述文件：${JSON.stringify(story035.sources.raw_files)}`,
  );

  const xiLiu = (story035.places ?? []).find((p) => p.id === "place_xi_liu");
  const changAn = (story035.places ?? []).find((p) => p.id === "place_chang_an");
  assert.ok(xiLiu && xiLiu.lat >= 34.0 && xiLiu.lat <= 34.6 && xiLiu.lng >= 108.4 && xiLiu.lng <= 109.0);
  assert.ok(changAn && changAn.lat >= 34.0 && changAn.lat <= 34.6 && changAn.lng >= 108.8 && changAn.lng <= 109.2);
  assertSingleLineRoute(story035);

  assertStoryQuotesAndFlow(story035, {
    storyId: "story_035_zhou_ya_fu_zhi_jun",
    quotes: ["军中闻将军令，不闻天子之诏", "介胄之士不拜，请以军礼见"],
    quoteSourceLabel: "《史记·绛侯周勃世家》",
  });
  for (const step of story035.narration_flow) {
    assert.equal(
      [...step.label].length,
      4,
      `story_035 讲述脉络标签「${step.label}」须严格为四字`,
    );
  }

  const boundary = story035.panel.source_boundary.join("\n");
  assert.match(boundary, /前 158/);
  assert.match(boundary, /前 154/);
  assert.match(boundary, /七国之乱/);
  assert.match(boundary, /史记·绛侯周勃世家/);

  const siteRail = JSON.parse(
    await readFile(path.join(REPO_ROOT, "site/public/data/generated/timeline-rail.json"), "utf8"),
  );
  const ms055 = (siteRail.milestones ?? []).find((m) => m.milestone_id === "ms_055");
  assert.equal(ms055?.year, -158);
  assert.equal(ms055?.story_id, "story_035_zhou_ya_fu_zhi_jun");
  assert.equal(ms055?.story_status, "recorded");
  assert.equal(ms055?.narration_status, "recorded");
});
