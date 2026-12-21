import test from "node:test";
import assert from "node:assert/strict";

import { isHistoryExport } from "../scripts/sync-history-data.mjs";
import { PRE_403_DYNASTIES } from "../lib/dynasty-bands.js";
import { isGeneratedExportName } from "../../wiki/scripts/knowledge-compiler/index.ts";
import { PRE403_DYNASTY_RANGES } from "../../wiki/scripts/pre403-milestone-parser.mjs";

test("跨包契约：export-lock 的 isGeneratedExportName 与 sync 的 isHistoryExport 判定 100% 一致", () => {
  const samples = [
    "event_xiang_yu_202_bce.json",
    "story-000-xiang-yu-wujiang.json",
    "poem_jing_ye_si_li_bai.json",
    "person_li_bai.json",
    "timeline-rail.json",
    "pre403-milestones.geojson",
    "pre403-milestones.json",
    "pre403-milestones.txt",
    "event_x.txt",
    "story-000-x.json.bak",
    "poem_x.md",
    "person_x.geojson",
    "timeline-rail-extra.json",
    "foo.json",
    "README.md",
  ];

  for (const name of samples) {
    assert.equal(
      isGeneratedExportName(name),
      isHistoryExport(name),
      `导出/同步白名单对 "${name}" 判定不一致: export=${isGeneratedExportName(name)} sync=${isHistoryExport(name)}`,
    );
  }
});

test("跨包契约：wiki PRE403_DYNASTY_RANGES 与 site PRE_403_DYNASTIES 的 key/from/to 100% 一致", () => {
  const siteRanges = Object.fromEntries(
    PRE_403_DYNASTIES.map((d) => [d.key, { from: d.from, to: d.to }]),
  );
  const wikiRanges = Object.fromEntries(
    Object.entries(PRE403_DYNASTY_RANGES).map(([k, v]) => [k, { from: v.from, to: v.to }]),
  );
  assert.deepEqual(wikiRanges, siteRanges);
});
