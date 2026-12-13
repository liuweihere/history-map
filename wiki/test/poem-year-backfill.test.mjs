// 数据契约（SPEC 0005「系年取值口径」/ T19.7）：
// 2026-12-13 用户定调「能考就考，考不动就按作者活动期取代表年标 low」。
// 旧口径把「无单一年份」大量留空，结果是这些诗在星槎里全部沉到「未知朝代」末尾，
// 按时间浏览诗基本失效（回填前 161 首里有 53 首没有年份，回填后 0 首）。
// 本契约钉住回填后的三条不变量（条数一律现取，不写死）：
//
//   1. 没有诗可以没有年份。空年份只留给一种情况：作者本身无年代可依的集体署名
//      （汉乐府、北朝民歌这类），且必须在依据列明写「不系年」；当前一首不留。
//   2. 有年份就必须有年份可信度（high / medium / low），否则诗页车票无从判断
//      该写「727 年」还是「约 727 年（据作者活动期推定）」，年份就裸写成史实。
//   3. 「代表年」的口气与 low 档一一对应：low 必须写明这是代表年，非 low 不许
//      写成代表年——反过来写就是给一个可坐实的年份降格（或给代表年贴金）。
//      「low 行必须写明年份口气」的宽口径断言在 poem-year-certainty.test.mjs。

import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

import { readCatalogRows } from "./support/catalog-invariants.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const SOURCES_DIR = path.join(REPO_ROOT, "wiki/wiki/sources");

// 唯一允许留空年份的署名：作者不是一个人，没有可考的生平年代。
const COLLECTIVE_SIGNATURES = new Set(["汉乐府", "北朝民歌"]);
const CERTAINTIES = new Set(["high", "medium", "low"]);

async function poemRows() {
  const rows = await readCatalogRows(SOURCES_DIR);
  assert.ok(rows.length > 0, "诗目表里应当有诗");
  // 骨架站行（诗题与 poem_id 都是「—」）不是诗
  return rows.filter((row) => row.poem_id && row.poem_id !== "—");
}

test("每首诗都有年份：空年份只允许集体署名的「不系年」，且当前一首不留", async () => {
  const rows = await poemRows();
  const offenders = [];
  for (const row of rows) {
    if (row["年份"] !== "—") continue;
    const anonymous = COLLECTIVE_SIGNATURES.has(row.author);
    const declared = /不系年/.test(row["依据与异说"] ?? "");
    if (!anonymous || !declared) {
      offenders.push(
        row.file + " / " + row.poem_id + "：没有年份，且不属于「集体署名 + 明写不系年」的例外",
      );
    }
  }
  assert.deepEqual(
    offenders,
    [],
    "每首诗都要有年份（考不动就取代表年标 low），否则星槎里会沉到「未知朝代」末尾：\n" +
      offenders.join("\n"),
  );
});

test("有年份就必须有年份可信度（high / medium / low）", async () => {
  const rows = await poemRows();
  const offenders = [];
  for (const row of rows) {
    if (row["年份"] === "—") continue;
    if (!CERTAINTIES.has((row["年份可信度"] ?? "").trim())) {
      offenders.push(
        row.file + " / " + row.poem_id + "：年份 " + row["年份"] + " 没有可信度（" +
          (row["年份可信度"] || "空") + "）",
      );
    }
  }
  assert.deepEqual(
    offenders,
    [],
    "年份必须带可信度，否则诗页车票只能把它裸写成史实：\n" + offenders.join("\n"),
  );
});

test("「代表年」与 low 一一对应：low 必写，非 low 不许写", async () => {
  const rows = await poemRows();
  const offenders = [];
  for (const row of rows) {
    const certainty = (row["年份可信度"] ?? "").trim();
    const evidence = row["依据与异说"] ?? "";
    const saysRepresentative = /代表年/.test(evidence);
    if (certainty === "low" && !saysRepresentative) {
      offenders.push(row.file + " / " + row.poem_id + "（" + row["年份"] + " 年）：low 却没说这是代表年");
    }
    if (certainty !== "low" && saysRepresentative) {
      offenders.push(
        row.file + " / " + row.poem_id + "（" + row["年份"] + " 年，须写 " + certainty + "，却写成代表年）",
      );
    }
  }
  assert.deepEqual(offenders, [], "代表年不是编年，low 与「代表年」必须对齐：\n" + offenders.join("\n"));
});
