import test from "node:test";
import assert from "node:assert/strict";

import { TIMELINE_MIN_YEAR, JIANGSHAN_MAX_YEAR } from "../lib/jiangshan-time.js";
import {
  RULER_SPLIT_YEAR,
  RULER_SPLIT_FRAC,
  yearToRulerProgress,
  rulerProgressToYear,
  stepRulerYear,
  buildRulerTicks,
} from "../lib/oldmaps-ruler.js";

test("oldmaps-ruler: 两端精确可达且越界钳制", () => {
  assert.equal(yearToRulerProgress(TIMELINE_MIN_YEAR), 0);
  assert.equal(yearToRulerProgress(JIANGSHAN_MAX_YEAR), 1);
  assert.equal(yearToRulerProgress(RULER_SPLIT_YEAR), RULER_SPLIT_FRAC);

  assert.equal(rulerProgressToYear(0), TIMELINE_MIN_YEAR);
  assert.equal(rulerProgressToYear(1), JIANGSHAN_MAX_YEAR);
  assert.equal(rulerProgressToYear(-0.2), TIMELINE_MIN_YEAR);
  assert.equal(rulerProgressToYear(1.2), JIANGSHAN_MAX_YEAR);
  assert.equal(rulerProgressToYear(RULER_SPLIT_FRAC), RULER_SPLIT_YEAR);
});

test("oldmaps-ruler: 全跨度严格单调递增且永不产出公元 0 年", () => {
  const samples = [TIMELINE_MIN_YEAR, -1500, -770, -403, -202, -1, 1, 220, 759, 1069, 1644, JIANGSHAN_MAX_YEAR];
  for (let i = 1; i < samples.length; i++) {
    assert.ok(
      yearToRulerProgress(samples[i]) > yearToRulerProgress(samples[i - 1]),
      `${samples[i]} > ${samples[i - 1]}`,
    );
  }
  for (let i = 0; i <= 400; i++) {
    const y = rulerProgressToYear(i / 400);
    assert.notEqual(y, 0, `frac=${i / 400} 不得产出公元 0 年`);
    assert.ok(y >= TIMELINE_MIN_YEAR && y <= JIANGSHAN_MAX_YEAR, `y=${y} 在合法范围内`);
  }
});

test("oldmaps-ruler: stepRulerYear 严格跳过公元 0 年并钳制端点", () => {
  assert.equal(stepRulerYear(-1, 1), 1);
  assert.equal(stepRulerYear(1, -1), -1);
  assert.equal(stepRulerYear(-5, 10), 6);
  assert.equal(stepRulerYear(5, -10), -6);
  assert.equal(stepRulerYear(TIMELINE_MIN_YEAR, -10), TIMELINE_MIN_YEAR);
  assert.equal(stepRulerYear(JIANGSHAN_MAX_YEAR, 10), JIANGSHAN_MAX_YEAR);
});

test("oldmaps-ruler: buildRulerTicks 含两端 major 刻度且不含公元 0 年", () => {
  const ticks = buildRulerTicks();
  assert.ok(ticks.length > 20);
  assert.equal(ticks.some((t) => t.year === 0), false, "不得包含公元 0 年刻度");
  assert.equal(ticks[0].year, TIMELINE_MIN_YEAR);
  assert.equal(ticks[0].tier, "major");
  assert.equal(ticks[ticks.length - 1].year, JIANGSHAN_MAX_YEAR);
  assert.equal(ticks[ticks.length - 1].tier, "major");
  for (let i = 1; i < ticks.length; i++) {
    assert.ok(ticks[i].pct > ticks[i - 1].pct, "刻度位置严格递增");
  }
});
