import test from "node:test";
import assert from "node:assert/strict";

import {
  JIANGSHAN_MILESTONES_URL,
  PRE403_MILESTONES_URL,
  fetchMilestones,
  mergeMilestones,
  milestonesForDynasty,
} from "../lib/jiangshan-data.js";

function feature(dynasty, year, sourceKey, headline = "测试事件") {
  return {
    type: "Feature",
    geometry: { type: "Point", coordinates: [112.45, 34.62] },
    properties: {
      dynasty,
      year,
      headline,
      headline_en: headline,
      site: "洛邑",
      site_en: "Luoyi",
      source_key: sourceKey,
    },
  };
}

const UPSTREAM = {
  type: "FeatureCollection",
  features: [
    feature("zhanguo", -403, "zhanguo:-403:1", "三家分晋"),
    feature("qin", -221, "qin:-221:1", "秦统一六国"),
  ],
};

const PRE403 = {
  type: "FeatureCollection",
  features: [
    feature("chunqiu", -770, "chunqiu:-770:1", "周平王东迁"),
    feature("chunqiu", -453, "chunqiu:-453:1", "晋阳之战"),
  ],
};

test("mergeMilestones：将合法 < -403 先秦事件排在上游之前合并", () => {
  const merged = mergeMilestones(UPSTREAM, PRE403);
  assert.equal(merged.type, "FeatureCollection");
  assert.deepEqual(
    merged.features.map((f) => f.properties.source_key),
    ["chunqiu:-770:1", "chunqiu:-453:1", "zhanguo:-403:1", "qin:-221:1"],
  );
  assert.equal(milestonesForDynasty(merged, "chunqiu").length, 2);
  assert.equal(milestonesForDynasty(merged, "zhanguo").length, 1);
});

test("mergeMilestones：忽略 pre403 中 year >= -403 的要素并按 source_key 上游优先去重", () => {
  const polluted = {
    type: "FeatureCollection",
    features: [
      feature("chunqiu", -770, "chunqiu:-770:1", "周平王东迁"),
      feature("chunqiu", -770, "chunqiu:-770:1", "重复条目"),
      feature("zhanguo", -403, "zhanguo:-403:1", "污染覆盖"),
      feature("zhanguo", -386, "zhanguo:-386:1", "不应混入"),
    ],
  };
  const merged = mergeMilestones(UPSTREAM, polluted);
  assert.deepEqual(
    merged.features.map((f) => f.properties.source_key),
    ["chunqiu:-770:1", "zhanguo:-403:1", "qin:-221:1"],
  );
  assert.equal(merged.features[0].properties.headline, "周平王东迁");
  assert.equal(merged.features[1].properties.headline, "三家分晋");
});

test("mergeMilestones：pre403 为 null / 空对象 / 非法 features 时优雅退化仅返回上游", () => {
  for (const bad of [null, undefined, {}, { features: "oops" }]) {
    const merged = mergeMilestones(UPSTREAM, bad);
    assert.deepEqual(
      merged.features.map((f) => f.properties.source_key),
      ["zhanguo:-403:1", "qin:-221:1"],
    );
  }
});

test("fetchMilestones：并行加载两份 GeoJSON 并合并", async () => {
  const originalFetch = globalThis.fetch;
  const requested = [];
  globalThis.fetch = async (url) => {
    requested.push(String(url));
    if (String(url) === JIANGSHAN_MILESTONES_URL) {
      return new Response(JSON.stringify(UPSTREAM), { status: 200 });
    }
    if (String(url) === PRE403_MILESTONES_URL) {
      return new Response(JSON.stringify(PRE403), { status: 200 });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const merged = await fetchMilestones();
    assert.deepEqual(requested.sort(), [JIANGSHAN_MILESTONES_URL, PRE403_MILESTONES_URL].sort());
    assert.equal(merged.features.length, 4);
    assert.equal(milestonesForDynasty(merged, "chunqiu").length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchMilestones：pre403 缺失（404）或网络异常时优雅降级返回上游", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      if (String(url) === JIANGSHAN_MILESTONES_URL) {
        return new Response(JSON.stringify(UPSTREAM), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    };
    const merged404 = await fetchMilestones();
    assert.deepEqual(
      merged404.features.map((f) => f.properties.source_key),
      ["zhanguo:-403:1", "qin:-221:1"],
    );

    globalThis.fetch = async (url) => {
      if (String(url) === JIANGSHAN_MILESTONES_URL) {
        return new Response(JSON.stringify(UPSTREAM), { status: 200 });
      }
      throw new TypeError("network down");
    };
    const mergedNetErr = await fetchMilestones();
    assert.deepEqual(
      mergedNetErr.features.map((f) => f.properties.source_key),
      ["zhanguo:-403:1", "qin:-221:1"],
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchMilestones：两个 URL 均命中旧测试 mock（url.includes('milestones')）时无重复要素", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes("milestones")) {
      return new Response(JSON.stringify(UPSTREAM), { status: 200 });
    }
    return new Response("not found", { status: 404 });
  };
  try {
    const merged = await fetchMilestones();
    assert.deepEqual(
      merged.features.map((f) => f.properties.source_key),
      ["zhanguo:-403:1", "qin:-221:1"],
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
