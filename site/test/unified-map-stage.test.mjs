// PLAN §7A 统一地图舞台：真实 React 组件 + fake MapLibre 行为测试。
//
// esbuild 打包真实 HistoryAtlasApp（含 ExplorationStage / ExplorationMapStage /
// ExplorationDrawer / DynastyTimeline），maplibre-gl 替换为可观测 fake；fetch 由
// site/public 真实数据文件响应（项羽 approved map_ref、真实 index/manifest/快照）。
// fake map 不等于 WebGL 验收：真实浏览器验收另行由独立验证者执行（§7A 任务 5）。
//
// 运行：cd site && node --import tsx --test test/unified-map-stage.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFileSync, writeFileSync, unlinkSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { getChronicleData, getFootprintData, buildSearchIndex } from "../lib/history-data.js";
import { matchPeople } from "../lib/footprint-search.js";
import { groupFootprintStopsByCity } from "../lib/footprint-layers.js";
import { resolveDynasty, resolvePhase } from "../lib/jiangshan-data.js";
import { loadStoryMapReference, storyMapStatusText } from "../lib/story-map-reference.js";
import { regionIdForStory } from "../lib/history-regions.js";
import { corePolitySnapshot } from "../lib/exploration-map-layers.js";

const PUBLIC_DIR = fileURLToPath(new URL("../public", import.meta.url));
const appPath = fileURLToPath(new URL("../components/history-atlas-app.jsx", import.meta.url));
const drawerPath = fileURLToPath(new URL("../components/exploration-drawer.jsx", import.meta.url));
const bundleBase = fileURLToPath(
  new URL(`./.ums-bundle-${process.pid}-${Math.random().toString(36).slice(2, 10)}`, import.meta.url),
);
const bundlePaths = [];

// ── fake maplibre-gl（注入 globalThis.__ums 以观察）────────────────────
const FAKE_MAPLIBRE_SRC = `
const reg = () => globalThis.__ums;
class FakeMarker {
  constructor(opts) {
    this.opts = opts || {};
    this._el = (opts && opts.element) || document.createElement("div");
    this.removed = false;
    reg().markers.push(this);
  }
  setLngLat(c) { this.lngLat = c; return this; }
  addTo(map) { this.map = map; return this; }
  remove() { this.removed = true; return this; }
  getElement() { return this._el; }
}
class FakePopup {
  constructor() { this.removed = false; reg().popups.push(this); }
  setDOMContent() { return this; }
  setLngLat() { return this; }
  addTo() { return this; }
  remove() { this.removed = true; return this; }
}
class FakeMap {
  constructor(opts) {
    this.opts = opts || {};
    this.layers = [];
    this.sources = new Map();
    this.handlers = [];
    this.removeCount = 0;
    this.removed = false;
    this.writesAfterRemove = 0;
    this.cameraCalls = [];
    this.camera = {
      center: (opts && opts.center) || [0, 0],
      zoom: (opts && opts.zoom) ?? 3,
      bearing: (opts && opts.bearing) ?? 0,
      pitch: (opts && opts.pitch) ?? 0,
    };
    this._loaded = false;
    reg().instances.push(this);
    setTimeout(() => {
      if (this.removed) return;
      this._loaded = true;
      this._emit("style.load");
      this._emit("load");
      this._emit("idle");
    }, 0);
  }
  _tick() { if (this.removed) this.writesAfterRemove++; }
  _split(a, b) { return typeof a === "string" ? [a, b] : [null, a]; }
  on(type, a, b) { const [layer, fn] = this._split(a, b); this.handlers.push({ type, layer, fn }); return this; }
  once(type, a, b) { const [layer, fn] = this._split(a, b); this.handlers.push({ type, layer, fn, once: true }); return this; }
  off(type, a, b) {
    const [layer, fn] = this._split(a, b);
    const i = this.handlers.findIndex((h) => h.type === type && h.layer === layer && h.fn === fn);
    if (i >= 0) this.handlers.splice(i, 1);
    return this;
  }
  _emit(type, ev) {
    for (const h of [...this.handlers]) {
      if (h.type !== type || h.layer) continue;
      if (h.once) this.off(type, h.fn);
      h.fn(ev || {});
    }
  }
  isStyleLoaded() { return this._loaded; }
  addSource(id, spec) {
    this._tick();
    (reg().ops ||= []).push("add:" + id + ":" + (spec && spec.data && spec.data.name));
    if (this.sources.has(id)) throw new Error("source exists: " + id);
    this.sources.set(id, spec);
  }
  getSource(id) { return this.sources.get(id) || undefined; }
  removeSource(id) { this._tick(); (reg().ops ||= []).push("rm:" + id); this.sources.delete(id); }
  addLayer(spec, beforeId) {
    this._tick();
    if (this.layers.some((l) => l.id === spec.id)) throw new Error("layer exists: " + spec.id);
    const i = beforeId ? this.layers.findIndex((l) => l.id === beforeId) : -1;
    if (i >= 0) this.layers.splice(i, 0, spec); else this.layers.push(spec);
  }
  getLayer(id) { return this.layers.find((l) => l.id === id) || undefined; }
  removeLayer(id) { this._tick(); this.layers = this.layers.filter((l) => l.id !== id); }
  moveLayer(id, beforeId) {
    const l = this.getLayer(id); if (!l) return;
    this.layers = this.layers.filter((x) => x.id !== id);
    const i = beforeId ? this.layers.findIndex((x) => x.id === beforeId) : -1;
    if (i >= 0) this.layers.splice(i, 0, l); else this.layers.push(l);
  }
  getStyle() { return { layers: this.layers.map((l) => ({ id: l.id, type: l.type, layout: l.layout })) }; }
  setPaintProperty() { this._tick(); }
  setLayoutProperty() { this._tick(); }
  setFilter() { this._tick(); }
  setFeatureState(target, state) { this._tick(); (reg().featureStates ||= []).push({ target, state }); }
  getCanvas() { return { style: {} }; }
  resize() {}
  getCenter() { return { lng: this.camera.center[0], lat: this.camera.center[1] }; }
  getZoom() { return this.camera.zoom; }
  getBearing() { return this.camera.bearing; }
  getPitch() { return this.camera.pitch; }
  _cam(kind, o) {
    this.cameraCalls.push({ kind, o });
    if (o && o.center) this.camera.center = Array.isArray(o.center) ? o.center : [o.center.lng, o.center.lat];
    if (o && typeof o.zoom === "number") this.camera.zoom = o.zoom;
    if (o && typeof o.bearing === "number") this.camera.bearing = o.bearing;
    if (o && typeof o.pitch === "number") this.camera.pitch = o.pitch;
    this._emit("moveend");
  }
  jumpTo(o) { this._cam("jumpTo", o); return this; }
  flyTo(o) { this._cam("flyTo", o); return this; }
  easeTo(o) { this._cam("easeTo", o); return this; }
  fitBounds(b, o) { this._cam("fitBounds", { bounds: b, ...(o || {}) }); return this; }
  setCenter(c) { this._cam("setCenter", { center: c }); return this; }
  setZoom(z) { this._cam("setZoom", { zoom: z }); return this; }
  // 模拟用户拖动/缩放/旋转（非程序化相机调用，不计入 cameraCalls）
  _userMove(cam) { Object.assign(this.camera, cam); this._emit("moveend"); }
  remove() { this.removeCount++; this.removed = true; }
}
export default { Map: FakeMap, Marker: FakeMarker, Popup: FakePopup };
`;

const fakeMaplibrePlugin = {
  name: "fake-maplibre",
  setup(b) {
    b.onResolve({ filter: /^maplibre-gl$/ }, () => ({ path: "fake-maplibre", namespace: "fake-maplibre" }));
    b.onLoad({ filter: /.*/, namespace: "fake-maplibre" }, () => ({ contents: FAKE_MAPLIBRE_SRC, loader: "js" }));
  },
};

const bundles = new Map();
async function loadBundled(entryPath, tag) {
  if (!bundles.has(tag)) {
    const result = await build({
      entryPoints: [entryPath],
      bundle: true,
      format: "esm",
      jsx: "automatic",
      write: false,
      external: ["react", "react/jsx-runtime", "react-dom"],
      plugins: [fakeMaplibrePlugin],
      logLevel: "silent",
    });
    const p = `${bundleBase}-${tag}.mjs`;
    writeFileSync(p, result.outputFiles[0].text);
    bundlePaths.push(p);
    bundles.set(tag, p);
  }
  return import(bundles.get(tag));
}

test.after(() => {
  for (const p of bundlePaths) { try { unlinkSync(p); } catch { /* noop */ } }
});
process.on("exit", () => {
  for (const p of bundlePaths) { try { if (existsSync(p)) unlinkSync(p); } catch { /* noop */ } }
});

// ── jsdom 环境 ────────────────────────────────────────────────────
async function setupEnv() {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!DOCTYPE html><html><body><div id='root'></div></body></html>", {
    url: "https://localhost/", // 安全上下文：crypto.subtle 可用（approved 字节校验）
    pretendToBeVisual: true,
  });
  const w = dom.window;
  const defs = {
    window: w, document: w.document, HTMLElement: w.HTMLElement, Element: w.Element, Node: w.Node,
    getComputedStyle: w.getComputedStyle.bind(w), navigator: w.navigator,
    MutationObserver: w.MutationObserver,
  };
  for (const [k, v] of Object.entries(defs)) {
    try { Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true }); } catch { /* noop */ }
  }
  globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
  if (!w.HTMLCanvasElement.prototype.getContext) w.HTMLCanvasElement.prototype.getContext = () => null;
  w.Element.prototype.setPointerCapture = function () {};
  w.Element.prototype.releasePointerCapture = function () {};
  globalThis.__ums = { instances: [], markers: [], popups: [] };
  return dom;
}

// ── fetch：真实 public 文件 + 可控闸门 + 篡改 ─────────────────────────
function makeFetch({ tamper = {} } = {}) {
  const log = [];
  const gates = [];
  const respond = (rel) => {
    const file = `${PUBLIC_DIR}${rel}`;
    if (!existsSync(file)) return { ok: false, status: 404, json: async () => null, arrayBuffer: async () => new ArrayBuffer(0) };
    let bytes = new Uint8Array(readFileSync(file));
    if (tamper[rel]) bytes = tamper[rel](bytes);
    return {
      ok: true,
      status: 200,
      json: async () => JSON.parse(new TextDecoder().decode(bytes)),
      arrayBuffer: async () => bytes.slice().buffer,
    };
  };
  const fetchImpl = async (url, opts) => {
    const u = String(url);
    const entry = { url: u, signal: opts?.signal ?? null };
    log.push(entry);
    globalThis.__umsFetchLog = log;
    if (u.includes("basemaps.cartocdn.com")) throw new Error("offline basemap");
    const rel = u.replace(/^https?:\/\/[^/]+/, "");
    const gate = gates.find((g) => !g.used && g.match(rel));
    if (gate) {
      gate.used = true;
      gate.hit = entry;
      await gate.promise; // 忽略 signal：复现「abort 后续体仍推进」的竞态，验证版本守卫
    }
    return respond(rel);
  };
  const addGate = (match) => {
    let release;
    const promise = new Promise((r) => { release = r; });
    const g = { match, promise, release, used: false, hit: null };
    gates.push(g);
    return g;
  };
  return { fetchImpl, log, addGate };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(pred, msg, timeout = 3000) {
  const t0 = Date.now();
  for (;;) {
    let v = false;
    try { v = pred(); } catch { v = false; }
    if (v) return v;
    if (Date.now() - t0 > timeout) throw new Error(`waitFor timeout: ${typeof msg === "function" ? msg() : msg}`);
    await sleep(5);
  }
}

function click(el) {
  el.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
}
// 图层面板（2026-11-18 收纳式重设计）：chip 收在「图层」按钮后的 popover 里，
// 操作前先展开。重复展开幂等（已开再点会收起 → 仅当未开时点）。
async function openLayerPanel() {
  const trigger = document.querySelector(".layer-panel__trigger");
  if (trigger && trigger.getAttribute("aria-expanded") !== "true") {
    click(trigger);
    await sleep(10);
  }
  return document.querySelector(".layer-panel__chip");
}
async function clickLayerChip(labelRe) {
  await openLayerPanel();
  const chip = [...document.querySelectorAll(".layer-panel__chip")]
    .find((t) => labelRe.test(t.getAttribute("aria-label") || ""));
  assert.ok(chip, `图层 chip 未找到：${labelRe}`);
  click(chip);
  await sleep(10);
}
function layerPressedMap() {
  return Object.fromEntries([...document.querySelectorAll(".layer-panel__chip")]
    .map((t) => [t.getAttribute("aria-label"), t.getAttribute("aria-pressed")]));
}
function key(el, k) {
  el.dispatchEvent(new window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
}
function typeInto(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  if (input._valueTracker) input._valueTracker.setValue("");
  setter.call(input, value);
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
}
function byText(selector, re) {
  return [...document.querySelectorAll(selector)].find((el) => re.test(el.textContent));
}
// 图标化定位按钮（2026-11-18）：语义在 aria-label 而非 textContent
function byAriaLabel(selector, re) {
  return [...document.querySelectorAll(selector)].find((el) => re.test(el.getAttribute("aria-label") || ""));
}
const $ = (s) => document.querySelector(s);

let realEntriesCache = null;
async function realEntries() {
  if (!realEntriesCache) realEntriesCache = (await getChronicleData()).entries;
  return realEntriesCache;
}

async function mountApp({ entries, fetchOpts, footprint, searchIndex } = {}) {
  await setupEnv();
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { flushSync } = await import("react-dom");
  const { HistoryAtlasApp } = await loadBundled(appPath, "app");
  const f = makeFetch(fetchOpts);
  globalThis.fetch = f.fetchImpl;
  const es = entries ?? (await realEntries());
  const root = createRoot(document.getElementById("root"));
  flushSync(() => root.render(React.createElement(HistoryAtlasApp, { entries: es, timeline: { milestones: [] }, footprint, searchIndex })));
  await waitFor(() => globalThis.__ums.instances[0]?._loaded && $(".exploration-drawer__toggle"), "map + drawer");
  await waitFor(() => map().sources.has("jiangshan-polity"), "explore polity");
  return { root, fetch: f, unmount: () => flushSync(() => root.unmount()) };
}
const map = () => globalThis.__ums.instances[0];

async function setExploreYear(y) {
  const input = $(".dynasty-timeline__input");
  typeInto(input, String(y));
  await sleep(5);
  click($(".dynasty-timeline__go"));
  await waitFor(() => $(".dynasty-timeline__bubble").textContent.includes(y < 0 ? `前${-y}` : String(y)), `year ${y}`);
}
async function openDrawer() {
  if (!$(".exploration-drawer__body")) click($(".exploration-drawer__toggle"));
  await waitFor(() => $(".exploration-drawer__body"), "drawer open");
}
function storyButton(storyId) {
  return $(`.exploration-story-list [data-story-id="${storyId}"]`) ||
    $(`.exploration-story-catalog [data-story-id="${storyId}"]`);
}
async function enterStory(storyId) {
  const btn = storyButton(storyId);
  assert.ok(btn, `story button ${storyId}`);
  click(btn);
  await waitFor(() => $(`.story-reader[data-story-id="${storyId}"]`), `reader ${storyId}`);
}
async function exitStory() {
  const btn = byText("button", /退出故事，继续探索/);
  assert.ok(btn, "退出按钮「退出故事，继续探索」");
  click(btn);
  await waitFor(() => !$(".story-reader"), "reader closed");
}
const polityData = () => map().sources.get("jiangshan-polity")?.data ?? null;
const snapCache = new Map();
const rawSnapshotJson = (id) => {
  if (!snapCache.has(id)) snapCache.set(id, JSON.parse(readFileSync(`${PUBLIC_DIR}/data/jiangshan/snapshots/${id}.geojson`, "utf8")));
  return snapCache.get(id);
};
// 地图源不再等于快照原文：applyPolityToMap 经 corePolitySnapshot 剔除 role=neighbor
// （2026-12-11 水墨邻国改版，见 lib/exploration-map-layers.js）。期望值必须走同一条过滤，
// 否则 sameData 永远等不到相等——这正是本条合同要盯的东西。
const snapshotJson = (id) => corePolitySnapshot(rawSnapshotJson(id));
const sameData = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ═════════════ 只用 HEAD 既有 selector 的行为探针（RED 不依赖新 hook）═════════════

test("探针：点开故事（既有 .exploration-story-list__btn）后仍只有 1 个地图实例、不 remove、相机不动", async () => {
  const { unmount } = await mountApp();
  await setExploreYear(199);
  await openDrawer();
  map()._userMove({ center: [111, 31], zoom: 5, bearing: 0, pitch: 0 });
  const calls = map().cameraCalls.length;
  click(document.querySelector(".exploration-story-list__btn"));
  await sleep(150);
  const first = globalThis.__ums.instances[0];
  assert.equal(globalThis.__ums.instances.length, 1, `地图构造次数应为 1，实际 ${globalThis.__ums.instances.length}`);
  assert.equal(first.removeCount, 0, "进入故事不得 remove 探索地图");
  assert.equal(first.cameraCalls.length, calls, "进入故事 0 次相机调用");
  unmount();
});

test("探针：真实 index 下探索 220→-202 后政权源为 s_xihan_a（不残留 s_sanguo_a）", async () => {
  const { unmount } = await mountApp();
  assert.equal(polityData()?.name, "s_sanguo_a", "初始 220 → s_sanguo_a");
  await setExploreYear(-202);
  await waitFor(() => polityData()?.name === "s_xihan_a", () => `got ${polityData()?.name}; ops=${globalThis.__ums.ops}`);
  unmount();
});

test("拖拽连续性：跨 phase 在途时保留上一帧疆域（stale-while-revalidate），到达即替换", async () => {
  // 场景：220(s_sanguo_a 已呈现) → 拖到 -202(s_xihan_a)。用 gate 卡住新快照
  // 响应，断言在途窗口内旧疆域仍在（不清空），释放 gate 后新疆域替换。
  const { unmount, fetch } = await mountApp();
  assert.equal(polityData()?.name, "s_sanguo_a", "初始 220 → s_sanguo_a");
  // 卡住 s_xihan_a 的首次正式请求（预取可能已完成 → 无 gate 命中也无妨，
  // 此时走缓存命中路径，同样断言在途/切换期间旧帧不消失）
  const gate = fetch.addGate((rel) => rel.includes("s_xihan_a"));
  await setExploreYear(-202);
  await sleep(60); // 让 effect 发起请求（若未命中缓存）
  // 在途窗口：旧疆域仍呈现（stale-while-revalidate），绝不清空白屏
  const during = polityData()?.name;
  assert.ok(during === "s_sanguo_a" || during === "s_xihan_a",
    `在途窗口呈现旧帧或缓存命中帧，不得为 null（实际 ${during}）`);
  gate.release();
  await waitFor(() => polityData()?.name === "s_xihan_a", () => `got ${polityData()?.name}`);
  unmount();
});

test("探针：DynastyTimeline locked 时点击色带 / 键盘 / 年份按钮均不调用 onYearChange", async () => {
  await setupEnv();
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { flushSync } = await import("react-dom");
  const { DynastyTimeline } = await loadBundled(fileURLToPath(new URL("../components/dynasty-timeline.jsx", import.meta.url)), "timeline");
  const idx = JSON.parse(readFileSync(`${PUBLIC_DIR}/data/jiangshan/index.json`, "utf8"));
  const changes = []; const steps = [];
  const root = createRoot(document.getElementById("root"));
  flushSync(() => root.render(React.createElement(DynastyTimeline, {
    index: idx, milestones: null, selectedYear: 199, locked: true,
    onYearChange: (y) => changes.push(y), onPhaseStep: (d) => steps.push(d),
  })));
  for (const b of document.querySelectorAll(".dynasty-timeline__band")) click(b);
  key(document.querySelector(".dynasty-timeline__track"), "ArrowRight");
  for (const b of document.querySelectorAll(".dynasty-timeline__btn")) click(b);
  await sleep(10);
  assert.deepEqual(changes, [], "锁定时不改年");
  assert.deepEqual(steps, [], "锁定时不切阶段");
  flushSync(() => root.unmount());
});

// ═════════════ 任务 1：单地图常驻与状态往返 ═════════════

test("§7A-1 探索→故事→探索：地图仅构造 1 次，退出不 remove，恢复年份/相机/抽屉/滚动/走廊开关", async () => {
  const { unmount } = await mountApp();
  await setExploreYear(199);
  await openDrawer();
  const list = $(".exploration-drawer__body");
  assert.ok(list, "抽屉滚动容器");
  list.scrollTop = 40;
  // 走廊：关闭长城（图层面板收纳式：先展开再点 chip）
  await clickLayerChip(/长城/);
  await sleep(10);
  // 用户拖动/旋转/俯仰地图
  map()._userMove({ center: [111, 31], zoom: 5, bearing: 12, pitch: 20 });
  await sleep(5);
  const callsBefore = map().cameraCalls.length;

  await enterStory("story_004_zhu_jiu_lun_ying_xiong");
  await sleep(40);
  assert.equal(globalThis.__ums.instances.length, 1, "进入故事不新建地图");
  assert.equal(map().removeCount, 0, "进入故事不 remove 地图");
  assert.equal(map().cameraCalls.length, callsBefore, "打开故事不调用 fitBounds/flyTo/jumpTo（视角不变）");
  assert.deepEqual(map().camera, { center: [111, 31], zoom: 5, bearing: 12, pitch: 20 }, "打开故事相机完全不变");

  // 故事中用户拖地图 + 切换走廊开关：不得污染保存的探索现场
  map()._userMove({ center: [100, 25], zoom: 3, bearing: 0, pitch: 0 });
  await clickLayerChip(/海路/);
  await sleep(10);

  await exitStory();
  await sleep(30);
  assert.equal(globalThis.__ums.instances.length, 1, "退出故事不新建地图");
  assert.equal(map().removeCount, 0, "退出故事不 remove 地图");
  const last = map().cameraCalls.at(-1);
  assert.equal(last?.kind, "jumpTo", "退出调用同一地图的 jumpTo 恢复相机");
  assert.deepEqual(map().camera, { center: [111, 31], zoom: 5, bearing: 12, pitch: 20 }, "恢复 center/zoom/bearing/pitch");
  assert.match($(".dynasty-timeline__bubble").textContent, /199/, "恢复探索年份");
  assert.ok($(".exploration-drawer__body"), "恢复抽屉展开");
  assert.match($(".exploration-drawer__tab.is-active").textContent, /历史故事/, "恢复标签");
  await waitFor(() => $(".exploration-drawer__body")?.scrollTop === 40, "恢复列表滚动");
  const pressed = layerPressedMap();
  assert.equal(pressed["长城图层"], "false", "长城保持探索时关闭");
  assert.equal(pressed["海路图层"], "true", "故事中关闭的海路恢复为探索现场的开启");

  unmount();
  await sleep(5);
  assert.equal(map().removeCount, 1, "应用卸载恰好释放一次 WebGL");
});

test("§7A-1 同年三故事按 story_id 分开打开，各自显示自己的正文", async () => {
  const { unmount } = await mountApp();
  await setExploreYear(199);
  await openDrawer();
  const ids = [...document.querySelectorAll(".exploration-story-list [data-story-id]")].map((b) => b.dataset.storyId);
  const at199 = ["story_004_zhu_jiu_lun_ying_xiong", "story_005_wang_mei_zhi_ke", "story_015_yang_xiu_jue_miao_hao_ci"];
  for (const id of at199) assert.ok(ids.includes(id), `199 列表含 ${id}`);
  const titles = new Set();
  for (const id of at199) {
    await enterStory(id);
    const reader = $(".story-reader");
    assert.equal(reader.dataset.storyId, id);
    titles.add(reader.querySelector(".story-reader__title").textContent);
    await exitStory();
  }
  assert.equal(titles.size, 3, "三故事标题互不相同（未按年份串线）");
  assert.equal(globalThis.__ums.instances.length, 1);
  unmount();
});

test("§7A-1 连续进入/退出/切故事 10 次：构造 1 次，无残留 marker/图层/监听/popup", async () => {
  const { unmount } = await mountApp();
  await setExploreYear(199);
  await openDrawer();
  const ids = ["story_004_zhu_jiu_lun_ying_xiong", "story_005_wang_mei_zhi_ke", "story_015_yang_xiu_jue_miao_hao_ci"];
  await enterStory(ids[0]);
  await exitStory();
  await sleep(30);
  const baseHandlers = map().handlers.length;
  const baseLayers = map().layers.map((l) => l.id).join(",");
  for (let i = 0; i < 10; i++) {
    await enterStory(ids[i % 3]);
    await waitFor(() => map().getLayer("story-route-line"), "story route layer");
    await exitStory();
    await sleep(15);
  }
  assert.equal(globalThis.__ums.instances.length, 1, "10 次往返仍只构造 1 次");
  assert.equal(map().removeCount, 0, "往返不 remove");
  const storyMarkersAlive = globalThis.__ums.markers.filter((m) =>
    !m.removed && m._el.classList?.contains("map-marker"));
  assert.equal(storyMarkersAlive.length, 0, "退出后无残留故事地点 marker");
  assert.ok(!map().getLayer("story-route-line") && !map().getSource("story-overlay"), "退出后无故事路线层/源");
  assert.equal(map().layers.map((l) => l.id).join(","), baseLayers, "图层集合与首轮退出后一致（无累积）");
  assert.equal(map().handlers.length, baseHandlers, "监听数有界（无重复注册）");
  assert.equal(globalThis.__ums.popups.filter((p) => !p.removed).length, 0, "无残留 popup");
  unmount();
  await sleep(5);
  assert.equal(map().removeCount, 1);
});

// ═════════════ 任务 2：故事快照与图层安全迁移 ═════════════

test("§7A-2 项羽 approved：字节校验后使用 s_qin_chuhan；通用 -202 仍解析 s_xihan_a；图层顺序正确", async () => {
  const idx = JSON.parse(readFileSync(`${PUBLIC_DIR}/data/jiangshan/index.json`, "utf8"));
  assert.equal(resolvePhase(resolveDynasty(idx, -202), -202).snapshot, "s_xihan_a", "通用前202 → s_xihan_a");
  const { unmount } = await mountApp();
  await setExploreYear(-202);
  await waitFor(() => sameData(polityData(), snapshotJson("s_xihan_a")), () => `explore -202 = s_xihan_a (got ${polityData()?.name}; n=${globalThis.__ums.instances.length}; card=${document.querySelector('.exploration-phase-card')?.textContent}; ops=${globalThis.__ums.ops}; srcs=${[...map().sources.keys()]})`);
  await openDrawer();
  await enterStory("story_000_xiang_yu_wujiang");
  await waitFor(() => sameData(polityData(), snapshotJson("s_qin_chuhan")), "story polity = s_qin_chuhan");
  const status = $(".story-map-ref-status");
  assert.ok(status && /近似/.test(status.textContent), `故事参考说明为近似参考：${status?.textContent}`);
  assert.ok(!/s_qin_chuhan|s_xihan/.test(status.textContent), "主界面不显示内部 snapshot key");
  const order = map().layers.map((l) => l.id);
  const pos = (id) => order.indexOf(id);
  assert.ok(pos("regions-fill") >= 0 && pos("polity-fill") > pos("regions-fill"), "大区 → 政权");
  assert.ok(pos("corridor-line-wall") > pos("polity-fill"), "政权 → 走廊");
  assert.ok(pos("story-route-line") > pos("corridor-label"), "走廊 → 故事路线（最上）");
  const placeMarkers = globalThis.__ums.markers.filter((m) => !m.removed && m._el.classList?.contains("map-marker"));
  assert.equal(placeMarkers.length, 2, "项羽两处可信地点各一标记");
  await exitStory();
  await waitFor(() => sameData(polityData(), snapshotJson("s_xihan_a")), "退出恢复探索快照");
  unmount();
});

test("§7A-2 无 map_ref 故事按故事年份解析快照", async () => {
  const idx = JSON.parse(readFileSync(`${PUBLIC_DIR}/data/jiangshan/index.json`, "utf8"));
  const expected = resolvePhase(resolveDynasty(idx, 190), 190).snapshot;
  const { unmount } = await mountApp();
  await setExploreYear(190);
  await openDrawer();
  map()._userMove({ center: [120, 20], zoom: 4, bearing: 0, pitch: 0 });
  await setExploreYear(220); // 探索换到三国，故事仍按自己的 190 年解析
  await openDrawer();
  const catalog = $(".exploration-story-catalog");
  assert.ok(catalog, "全部故事目录入口");
  catalog.open = true;
  await enterStory("story_009_guan_ning_ge_xi");
  await waitFor(() => sameData(polityData(), snapshotJson(expected)), `story polity = ${expected}`);
  assert.match($(".dynasty-timeline__bubble").textContent, /190/, "时间轴显示故事年份");
  await exitStory();
  assert.match($(".dynasty-timeline__bubble").textContent, /220/, "退出恢复探索年份 220");
  unmount();
});

test("§7A-2 approved 快照字节被篡改 → 明示不可用并用手绘回退，不静默按年份替换", async () => {
  const tamper = { "/data/jiangshan/snapshots/s_qin_chuhan.geojson": (b) => { const c = b.slice(); c[c.length - 2] ^= 1; return c; } };
  const { unmount, fetch } = await mountApp({ fetchOpts: { tamper } });
  await setExploreYear(-202);
  await waitFor(() => sameData(polityData(), snapshotJson("s_xihan_a")), "explore -202");
  await openDrawer();
  const mark = fetch.log.length;
  await enterStory("story_000_xiang_yu_wujiang");
  await waitFor(() => map().getSource("story-historical"), "手绘回退层");
  await sleep(30);
  assert.equal(polityData(), null, "失败时不展示任何政权快照（不残留探索 s_xihan_a）");
  const after = fetch.log.slice(mark).map((e) => e.url);
  assert.ok(!after.some((u) => u.includes("s_xihan_a")), "不按故事年份改用通用快照");
  const status = $(".story-map-ref-status").textContent;
  assert.match(status, /不可用|回退|手绘/, `明示不可用：${status}`);
  await exitStory();
  await waitFor(() => !map().getSource("story-historical"), "退出移除手绘回退层");
  unmount();
});

test("§7A-2 超出地图覆盖的故事年份：显示真实年份与大区底衬轻提示，不钳制", async () => {
  const base = await realEntries();
  const src = base.find((e) => e.story.story_id === "story_009_guan_ning_ge_xi");
  const fake = {
    event: { ...src.event, title: "测试远古故事" },
    story: { ...src.story, story_id: "story_test_out_of_range", timeline: { ...src.story.timeline, year: -500 }, map_plan: {} },
  };
  const { unmount } = await mountApp({ entries: [fake, ...base] });
  await openDrawer();
  $(".exploration-story-catalog").open = true;
  await enterStory("story_test_out_of_range");
  await sleep(40);
  assert.match($(".dynasty-timeline__bubble").textContent, /前500/, "显示真实故事年份，不钳为前403");
  assert.match(document.body.textContent, /此时期暂无朝代疆域快照，以大区底衬示意/);
  assert.equal(polityData(), null, "无政权快照");
  assert.ok($(".story-reader__title"), "故事仍可阅读");
  await exitStory();
  unmount();
});

test("§7A-2 竞态：审定快照 fetch 暂停期间退出并进入另一故事 → 旧请求不写地图/徽章，Abort 生效", async () => {
  const { unmount, fetch } = await mountApp();
  await setExploreYear(-202);
  await openDrawer();
  const gate = fetch.addGate((u) => u.includes("snapshots/s_qin_chuhan.geojson"));
  await enterStory("story_000_xiang_yu_wujiang");
  await waitFor(() => gate.hit, "qin snapshot requested");
  await exitStory();
  $(".exploration-story-catalog").open = true;
  await enterStory("story_009_guan_ning_ge_xi");
  const idx = JSON.parse(readFileSync(`${PUBLIC_DIR}/data/jiangshan/index.json`, "utf8"));
  const expected = resolvePhase(resolveDynasty(idx, 190), 190).snapshot;
  await waitFor(() => sameData(polityData(), snapshotJson(expected)), "new story polity");
  gate.release();
  await sleep(80);
  assert.ok(gate.hit.signal?.aborted, "旧故事请求已 Abort");
  assert.ok(sameData(polityData(), snapshotJson(expected)), "旧审定快照不覆盖新故事");
  assert.equal($(".story-reader").dataset.storyId, "story_009_guan_ning_ge_xi");
  assert.ok(!/楚汉|审定/.test($(".story-map-ref-status")?.textContent ?? ""), "旧故事徽章不污染新故事");
  await exitStory();
  unmount();
});

test("§7A-2 竞态：index 校验与手绘回退 fetch 暂停期间退出 → 旧续体不写地图", async () => {
  // (a) index 字节读取暂停
  {
    const { unmount, fetch } = await mountApp();
    await setExploreYear(-202);
    await waitFor(() => sameData(polityData(), snapshotJson("s_xihan_a")), "explore");
    await openDrawer();
    const gate = fetch.addGate((u) => u.endsWith("/data/jiangshan/index.json"));
    await enterStory("story_000_xiang_yu_wujiang");
    await waitFor(() => gate.hit, "index requested");
    await exitStory();
    gate.release();
    await sleep(80);
    assert.ok(gate.hit.signal?.aborted, "index 请求已 Abort");
    assert.ok(sameData(polityData(), snapshotJson("s_xihan_a")), "旧故事 index 续体不写入审定快照");
    assert.ok(!$(".story-map-ref-status"), "无故事徽章残留");
    unmount();
  }
  // (b) 手绘回退 fetch 暂停（审定失败路径）
  {
    const tamper = { "/data/jiangshan/snapshots/s_qin_chuhan.geojson": (b) => { const c = b.slice(); c[c.length - 2] ^= 1; return c; } };
    const { unmount, fetch } = await mountApp({ fetchOpts: { tamper } });
    await setExploreYear(-202);
    await openDrawer();
    const gate = fetch.addGate((u) => u.includes("/data/historical/"));
    await enterStory("story_000_xiang_yu_wujiang");
    await waitFor(() => gate.hit, "hand-drawn requested");
    await exitStory();
    gate.release();
    await sleep(80);
    assert.ok(gate.hit.signal?.aborted, "手绘请求已 Abort");
    assert.ok(!map().getSource("story-historical"), "旧手绘回退不写入地图");
    unmount();
  }
});

// ═════════════ 任务 3：右侧故事、事件与显式定位 ═════════════

test("§7A-3 抽屉：入口「故事与事件」，标签「历史故事 / 历史事件」，故事正文含亲子问题、经典语句、讲述状态", async () => {
  const entries = await realEntries();
  const xiangYu = entries.find((e) => e.story.story_id === "story_000_xiang_yu_wujiang");
  const expectedBib = (xiangYu?.story?.sources?.bibliography ?? []).map((b) => `《${b}》`).join("");
  const { unmount } = await mountApp({ entries });
  assert.match($(".exploration-drawer").textContent, /故事与事件/, "收起入口");
  await setExploreYear(-202);
  await openDrawer();
  const tabs = [...document.querySelectorAll(".exploration-drawer__tab")].map((t) => t.textContent.trim());
  assert.deepEqual(tabs, ["历史故事", "历史事件"]);
  await enterStory("story_000_xiang_yu_wujiang");
  const r = $(".story-reader");
  assert.match(r.textContent, /为什么大家会一直记得一个失败的英雄/, "亲子问题");
  assert.match(r.textContent, /不肯过江东/, "经典语句");
  assert.match(r.textContent, /讲述状态/, "讲述状态显示");
  assert.ok(expectedBib.length > 0 && r.textContent.includes(`典出：${expectedBib}`), "主轴原典落款与导出产物一致");
  assert.ok(!/已学完|已完成学习/.test(r.textContent), "不把可打开当已学完");
  await exitStory();
  assert.ok($(".exploration-story-list"), "关闭还原探索列表");
  unmount();
});

test("§7A-3 显式定位：打开故事不移动；点击「在地图上看故事地点」才 fitBounds/定位；无效坐标不显示按钮", async () => {
  const base = await realEntries();
  const src = base.find((e) => e.story.story_id === "story_005_wang_mei_zhi_ke");
  const bad = {
    event: { ...src.event, title: "坐标缺失测试" },
    story: { ...src.story, story_id: "story_test_bad_places",
      places: src.story.places.map((p) => ({ ...p, lat: Number.NaN, lng: undefined })) },
  };
  const { unmount } = await mountApp({ entries: [bad, ...base] });
  await setExploreYear(-202);
  await openDrawer();
  const before = map().cameraCalls.length;
  await enterStory("story_000_xiang_yu_wujiang");
  await sleep(40);
  assert.equal(map().cameraCalls.length, before, "打开故事 0 次相机调用");
  const locate = byAriaLabel("button", /在地图上看故事地点/);
  assert.ok(locate, "有可信地点时提供定位按钮");
  click(locate);
  await sleep(10);
  const call = map().cameraCalls.at(-1);
  assert.equal(call?.kind, "fitBounds", "多个地点以留白一起显示");
  assert.ok(call.o.padding, "fitBounds 带留白");
  await exitStory();

  $(".exploration-story-catalog").open = true;
  await enterStory("story_005_wang_mei_zhi_ke");
  const n = map().cameraCalls.length;
  click(byAriaLabel("button", /在地图上看故事地点/));
  await sleep(10);
  assert.equal(map().cameraCalls.length, n + 1);
  assert.ok(["flyTo", "easeTo", "jumpTo"].includes(map().cameraCalls.at(-1).kind), "单点定位");
  await exitStory();

  $(".exploration-story-catalog").open = true;
  await enterStory("story_test_bad_places");
  await sleep(20);
  assert.ok(!byAriaLabel("button", /在地图上看故事地点/), "无效坐标不显示定位按钮");
  const markers = globalThis.__ums.markers.filter((m) => !m.removed && m._el.classList?.contains("map-marker"));
  assert.equal(markers.length, 0, "无可靠地点不生成标记");
  await exitStory();
  unmount();
});

test("§7A-3 事件：点击条目只选年并显示说明，不调用 onFocusSite；仅独立按钮且坐标有效才定位；仅 approved 桥接显示查看故事", async () => {
  await setupEnv();
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { flushSync } = await import("react-dom");
  const { ExplorationDrawer } = await loadBundled(drawerPath, "drawer");
  const dyn = { key: "chuhan", title: "楚汉", from: -203, to: -202, phases: [] };
  const ms = [
    { geometry: { type: "Point", coordinates: [118.4, 31.7] }, properties: { dynasty: "chuhan", year: -202, headline: "项羽乌江", site: "乌江", source_key: "sk_001" } },
    { geometry: null, properties: { dynasty: "chuhan", year: -203, headline: "楚汉开战", site: "荥阳", source_key: "sk_002" } },
  ];
  const bridge = { entries: [
    { source_key: "sk_001", story_ids: ["story_000"], status: "approved" },
    { source_key: "sk_002", story_ids: ["story_x"], status: "proposed" },
  ] };
  const years = []; const focus = []; const opened = [];
  const root = createRoot(document.getElementById("root"));
  const props = {
    drawer: { mode: "explore", open: true, tab: "events", selectedYear: -202, activeStory: null, footprint: null },
    actions: { selectStory: (s) => opened.push(s), selectYear: (y) => years.push(y) },
    context: { dynasty: dyn, dynastyStories: [], allStories: [], dynastyMilestones: ms, bridge },
    mapActions: { onFocusSite: (c) => focus.push(c) },
  };
  flushSync(() => root.render(React.createElement(ExplorationDrawer, props)));
  const items = [...document.querySelectorAll(".exploration-event-list__item")];
  const wu = items.find((li) => /项羽乌江/.test(li.textContent));
  const kai = items.find((li) => /楚汉开战/.test(li.textContent));
  click(wu.querySelector(".exploration-event-list__btn"));
  click(kai.querySelector(".exploration-event-list__btn"));
  await sleep(10);
  assert.deepEqual(years, [-202, -203], "条目点击选择事件年份");
  assert.equal(focus.length, 0, "条目点击不调用 onFocusSite");
  assert.ok($(".exploration-event-detail") && /荥阳/.test($(".exploration-event-detail").textContent), "显示简短说明");
  assert.ok(!kai.querySelector(".exploration-event-list__locate"), "无坐标不显示定位按钮");
  assert.match(kai.textContent, /楚汉开战/, "无坐标仍可读");
  const loc = wu.querySelector(".exploration-event-list__locate");
  assert.ok(loc && /在地图上看地点/.test(loc.getAttribute("aria-label") || ""), "有可信坐标显示独立定位按钮（图标钮，语义在 aria-label）");
  click(loc);
  assert.deepEqual(focus, [[118.4, 31.7]], "仅独立按钮点击才定位");
  const links = [...document.querySelectorAll(".exploration-event-list__link")];
  assert.equal(links.length, 1, "仅 approved 桥接显示查看故事");
  assert.match(links[0].textContent, /查看故事/);
  click(links[0]);
  assert.deepEqual(opened, ["story_000"]);
  flushSync(() => root.unmount());
});

test("§7A-3 舞台级：事件条目点击不移动地图，定位按钮才移动", async () => {
  const { unmount } = await mountApp();
  await setExploreYear(-202);
  await openDrawer();
  click(byText(".exploration-drawer__tab", /历史事件/));
  await waitFor(() => document.querySelector(".exploration-event-list__btn"), "events");
  const withCoord = [...document.querySelectorAll(".exploration-event-list__item")]
    .find((li) => li.querySelector(".exploration-event-list__locate"));
  assert.ok(withCoord, "存在有坐标事件");
  const n = map().cameraCalls.length;
  click(withCoord.querySelector(".exploration-event-list__btn"));
  await sleep(20);
  assert.equal(map().cameraCalls.length, n, "条目点击 0 次相机调用");
  click(withCoord.querySelector(".exploration-event-list__locate"));
  await sleep(10);
  assert.equal(map().cameraCalls.length, n + 1, "定位按钮触发一次相机调用");
  unmount();
});

// ═════════════ 任务 4：紧凑阶段信息与可锁定时间轴 ═════════════

test("§7A-4 故事态时间轴锁定：拖动/色带/键盘/输入/阶段与年份按钮均不改年；读屏可读锁定说明；退出恢复", async () => {
  const { unmount } = await mountApp();
  await setExploreYear(199);
  await openDrawer();
  await enterStory("story_004_zhu_jiu_lun_ying_xiong");
  const tl = $(".dynasty-timeline");
  assert.equal(tl.dataset.locked, "true");
  const note = $(".dynasty-timeline__lock-note");
  assert.ok(note && /故事发生的时间/.test(note.textContent), "锁定说明");
  const describedBy = $(".dynasty-timeline__track").getAttribute("aria-describedby");
  assert.ok(describedBy && document.getElementById(describedBy) === note, "滑杆 aria-describedby 指向锁定说明");
  assert.equal($(".dynasty-timeline__track").getAttribute("aria-disabled"), "true");
  const track = $(".dynasty-timeline__track");
  track.getBoundingClientRect = () => ({ left: 0, width: 1000, top: 0, height: 34 });
  const yearText = () => $(".dynasty-timeline__bubble").textContent;
  const t0 = yearText();
  key(track, "ArrowRight"); key(track, "ArrowLeft");
  track.dispatchEvent(new window.PointerEvent("pointerdown", { bubbles: true, clientX: 900, pointerId: 1, buttons: 1 }));
  for (const b of document.querySelectorAll(".dynasty-timeline__band")) { click(b); key(b, "Enter"); key(b, " "); }
  for (const b of document.querySelectorAll(".dynasty-timeline__btn")) click(b);
  const input = $(".dynasty-timeline__input");
  assert.ok(input.disabled, "年份输入禁用");
  typeInto(input, "300"); key(input, "Enter"); click($(".dynasty-timeline__go"));
  await sleep(30);
  assert.equal(yearText(), t0, "故事态任何入口都不改年");
  assert.match(t0, /199/);
  await exitStory();
  assert.ok(!$(".dynasty-timeline").dataset.locked || $(".dynasty-timeline").dataset.locked === "false");
  key($(".dynasty-timeline__track"), "ArrowRight");
  await waitFor(() => /200/.test(yearText()), "退出后键盘恢复");
  unmount();
});

test("§7A-4 阶段信息一行 + ⓘ：主界面无内部 key/长括号；展开显示起止、近似与来源；Esc 关闭", async () => {
  const { unmount } = await mountApp();
  const line = $(".exploration-phase-line");
  assert.ok(line, "一行阶段信息");
  assert.match(line.textContent, /三国 · 公元220年/);
  const card = $(".exploration-phase-card");
  assert.ok(!/s_[a-z]/.test(card.textContent), "不显示内部 snapshot key");
  assert.ok(!/（地图按参考阶段/.test(card.textContent), "无常驻长括号说明");
  const btn = $(".exploration-phase-info-btn");
  assert.equal(btn.getAttribute("aria-expanded"), "false");
  click(btn);
  await waitFor(() => $(".exploration-phase-details"), "details");
  const d = $(".exploration-phase-details").textContent;
  assert.match(d, /220/); assert.match(d, /237/); assert.match(d, /近似/); assert.match(d, /来源/);
  assert.ok(!/s_sanguo/.test(d), "详情也不暴露内部 key");
  key($(".exploration-phase-details"), "Escape");
  await waitFor(() => !$(".exploration-phase-details"), "Esc 关闭");
  unmount();
});

test("§7A-4 手柄：红色白心圆点，触控命中区 ≥44×44 CSS px（globals.css）；探索态拖动手柄可改年", async () => {
  const css = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf8");
  const block = css.match(/\.dynasty-timeline__handle\s*\{[^}]*\}/s)?.[0] ?? "";
  const w = Number(block.match(/(?:^|[\s;{])width:\s*(\d+)px/)?.[1]);
  const h = Number(block.match(/(?:^|[\s;{])height:\s*(\d+)px/)?.[1]);
  assert.ok(w >= 44 && h >= 44, `命中区 ${w}×${h}`);
  const dot = css.match(/\.dynasty-timeline__handle::after\s*\{[^}]*\}/s)?.[0] ?? "";
  assert.match(dot, /border-radius:\s*50%/, "圆点");
  assert.match(dot, /#fff|white/i, "白心");
  const { unmount } = await mountApp();
  const track = $(".dynasty-timeline__track");
  track.getBoundingClientRect = () => ({ left: 0, width: 1000, top: 0, height: 34 });
  $(".dynasty-timeline__handle").dispatchEvent(new window.PointerEvent("pointerdown", { bubbles: true, clientX: 10, pointerId: 1, buttons: 1 }));
  await waitFor(() => !/220/.test($(".dynasty-timeline__bubble").textContent), "拖动手柄改年");
  unmount();
});

test("§7A-4 无零年：探索态 -1 下一年为 1；故事态锁定时显示真实年份", async () => {
  const { unmount } = await mountApp();
  await setExploreYear(-1);
  key($(".dynasty-timeline__track"), "ArrowRight");
  await waitFor(() => /^1 ·|^1$/.test($(".dynasty-timeline__bubble").textContent.trim()), () => `got ${$(".dynasty-timeline__bubble").textContent}`);
  key($(".dynasty-timeline__track"), "ArrowLeft");
  await waitFor(() => /^前1/.test($(".dynasty-timeline__bubble").textContent.trim()), "1 → 前1，无 0 年");
  unmount();
});

test("§7A-2 竞态：同一地图上 storyA→storyB（不经探索）期间 A 的审定快照暂停 → A 不写地图，旧 marker 全部移除；退出后清空", async () => {
  await setupEnv();
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { flushSync } = await import("react-dom");
  const stagePath = fileURLToPath(new URL("../components/exploration-stage.jsx", import.meta.url));
  const { ExplorationStage } = await loadBundled(stagePath, "stage");
  const { createStageSession } = await import("../lib/stage-session.js");
  const f = makeFetch();
  globalThis.fetch = f.fetchImpl;
  const es = await realEntries();
  const A = es.find((e) => e.story.story_id === "story_000_xiang_yu_wujiang");
  const B = es.find((e) => e.story.story_id === "story_009_guan_ning_ge_xi");
  const session = createStageSession({ entries: es });
  const root = createRoot(document.getElementById("root"));
  flushSync(() => root.render(React.createElement(ExplorationStage, { session, entries: es })));
  await waitFor(() => map()?._loaded && map().sources.has("jiangshan-polity"), "explore ready");
  const exploreData = polityData();
  const camBefore = { ...map().camera };
  const gate = f.addGate((u) => u.includes("snapshots/s_qin_chuhan.geojson"));
  flushSync(() => session.enterStory(A.story.story_id));
  await waitFor(() => gate.hit, "A snapshot requested");
  const storyMarkers = () => globalThis.__ums.markers.filter((m) => !m.removed && m._el.classList?.contains("map-marker"));
  await waitFor(() => storyMarkers().length === 2, "A markers");
  flushSync(() => session.enterStory(B.story.story_id));
  const idx = JSON.parse(readFileSync(`${PUBLIC_DIR}/data/jiangshan/index.json`, "utf8"));
  const expected = resolvePhase(resolveDynasty(idx, 190), 190).snapshot;
  await waitFor(() => sameData(polityData(), snapshotJson(expected)), "B polity");
  gate.release();
  await sleep(80);
  assert.ok(gate.hit.signal?.aborted, "A 请求已 Abort");
  assert.ok(sameData(polityData(), snapshotJson(expected)), "A 的审定快照不覆盖 B");
  assert.equal(storyMarkers().length, 1, "仅 B 的 1 个地点标记存活（A 的已移除）");
  assert.match(storyMarkers()[0]._el.textContent, /北海/);
  assert.match($(".story-map-ref-status").textContent, /按故事年份/, "B 状态为按年份解析，未被 A 污染");
  assert.equal(globalThis.__ums.instances.length, 1, "仍是同一地图");
  assert.equal(map().cameraCalls.length, 0, "A→B 切换不调用任何相机方法");
  assert.deepEqual(map().camera, camBefore, "相机保持用户原视角");
  flushSync(() => session.exitToExplore());
  await waitFor(() => sameData(polityData(), exploreData), "退出恢复探索快照");
  assert.equal(storyMarkers().length, 0, "退出后无故事 marker");
  assert.ok(!map().getLayer("story-route-line"), "退出后无故事路线");
  flushSync(() => root.unmount());
  assert.equal(map().removeCount, 1, "卸载释放一次");
});


// ═════════════ 修复轮：loader 安全退化闭环（直接测新 story-map-reference.js）═════════════
// 说明：以下 loader 用例针对既有实现补测，若首跑即通过则为「新增覆盖（非 RED）」。

function loaderFetch({ tamper = {}, missing = [] } = {}) {
  const log = [];
  const impl = async (url, opts) => {
    const rel = String(url).replace(/^https?:\/\/[^/]+/, "");
    log.push(rel);
    const file = `${PUBLIC_DIR}${rel}`;
    if (missing.includes(rel) || !existsSync(file)) {
      return { ok: false, status: 404, json: async () => null, arrayBuffer: async () => new ArrayBuffer(0) };
    }
    let bytes = new Uint8Array(readFileSync(file));
    if (tamper[rel]) bytes = tamper[rel](bytes);
    void opts;
    return { ok: true, status: 200, json: async () => JSON.parse(new TextDecoder().decode(bytes)), arrayBuffer: async () => bytes.slice().buffer };
  };
  return { impl, log };
}
const flipByte = (b) => { const c = b.slice(); c[c.length - 2] ^= 1; return c; };

async function xiangYuWith(mutate) {
  const base = (await realEntries()).find((e) => e.story.story_id === "story_000_xiang_yu_wujiang").story;
  const story = JSON.parse(JSON.stringify(base));
  mutate?.(story.map_plan.map_ref, story);
  return story;
}

async function runLoader(story, fetchOpts) {
  const idx = JSON.parse(readFileSync(`${PUBLIC_DIR}/data/jiangshan/index.json`, "utf8"));
  const f = loaderFetch(fetchOpts);
  const orig = globalThis.fetch;
  globalThis.fetch = f.impl;
  try {
    const res = await loadStoryMapReference(story, { index: idx, signal: new AbortController().signal });
    return { res, log: f.log, text: storyMapStatusText(res, story.timeline.year).text };
  } finally {
    globalThis.fetch = orig;
  }
}

function assertHandDrawnFallback({ res, log, text }, reasonRe, label) {
  assert.equal(res.kind, "fallback", `${label}: kind=fallback`);
  assert.equal(res.snapshot, null, `${label}: 不加载任何政权快照`);
  assert.ok(res.handDrawn && Array.isArray(res.handDrawn.features), `${label}: 保留既有手绘回退`);
  assert.ok(!log.some((u) => u.includes("snapshots/s_xihan_a")), `${label}: 不按故事年份改用 s_xihan_a`);
  assert.match(text, reasonRe, `${label}: 状态明示：${text}`);
  assert.ok(!/s_[a-z]/.test(text), `${label}: 状态不显示内部 key：${text}`);
}

test("修复轮 loader：真实项羽 approved 基线 → approved + 两次字节校验通过", async () => {
  const r = await runLoader(await xiangYuWith());
  assert.equal(r.res.kind, "approved");
  assert.equal(r.res.snapshot.name, "s_qin_chuhan");
  assert.equal(r.res.handDrawn, null, "approved 成功不加载手绘");
});

test("修复轮 loader：index 字节篡改 → 不解析未校验 index，手绘回退 + 「参考数据加载失败」", async () => {
  const r = await runLoader(await xiangYuWith(), { tamper: { "/data/jiangshan/index.json": flipByte } });
  assertHandDrawnFallback(r, /参考数据加载失败/, "index 篡改");
  assert.equal(r.res.status.reason, "data_load_failed");
  assert.ok(!r.log.some((u) => u.includes("snapshots/")), "未请求任何快照");
});

test("修复轮 loader：proposed → 待审，手绘回退，不加载候选快照", async () => {
  const r = await runLoader(await xiangYuWith((ref) => { ref.status = "proposed"; }));
  assertHandDrawnFallback(r, /待人工审定/, "proposed");
  assert.equal(r.res.status.kind, "proposed");
  assert.ok(!r.log.some((u) => u.includes("snapshots/")), "未请求候选快照");
});

test("修复轮 loader：无效 status → 「审定状态无效」手绘回退", async () => {
  const r = await runLoader(await xiangYuWith((ref) => { ref.status = "draft"; }));
  assertHandDrawnFallback(r, /审定状态无效/, "invalid status");
  assert.equal(r.res.status.reason, "invalid_status");
});

test("修复轮 loader：approved 空理由 → 「审定理由缺失」手绘回退", async () => {
  const r = await runLoader(await xiangYuWith((ref) => { ref.rationale = "   "; }));
  assertHandDrawnFallback(r, /审定理由缺失/, "空理由");
  assert.equal(r.res.status.reason, "approved_rationale_missing");
});

test("修复轮 loader：data_version sha 失配 / 缺失 → 「快照版本不符」手绘回退", async () => {
  const bad = await runLoader(await xiangYuWith((ref) => { ref.data_version.snapshot_sha256 = "0".repeat(64); }));
  assertHandDrawnFallback(bad, /版本不符/, "sha 失配");
  const none = await runLoader(await xiangYuWith((ref) => { delete ref.data_version; }));
  assertHandDrawnFallback(none, /版本不符/, "无 data_version");
});

test("修复轮 loader：snapshot_id 不在 index → 「参考快照缺失」手绘回退", async () => {
  const r = await runLoader(await xiangYuWith((ref) => { ref.snapshot_id = "s_not_exist"; }));
  assertHandDrawnFallback(r, /参考快照缺失/, "snapshot not found");
});

test("修复轮 loader：审定快照 404 / 字节篡改 → 「审定快照加载失败」手绘回退", async () => {
  const miss = await runLoader(await xiangYuWith(), { missing: ["/data/jiangshan/snapshots/s_qin_chuhan.geojson"] });
  assertHandDrawnFallback(miss, /审定快照加载失败/, "404");
  assert.equal(miss.res.status.kind, "none", "失败后不保留 approved");
  const bad = await runLoader(await xiangYuWith(), { tamper: { "/data/jiangshan/snapshots/s_qin_chuhan.geojson": flipByte } });
  assertHandDrawnFallback(bad, /审定快照加载失败/, "字节篡改");
});

test("修复轮 loader：manifest 404 → 「参考数据加载失败」；手绘文件也缺失 → 仍明示，handDrawn=null 不虚构", async () => {
  const r = await runLoader(await xiangYuWith(), { missing: ["/data/jiangshan/manifest.json"] });
  assertHandDrawnFallback(r, /参考数据加载失败/, "manifest 404");
  const r2 = await runLoader(await xiangYuWith(), {
    missing: ["/data/jiangshan/manifest.json", "/data/historical/chuhan.geojson"],
  });
  assert.equal(r2.res.kind, "fallback");
  assert.equal(r2.res.handDrawn, null, "手绘缺失不虚构");
  assert.equal(r2.res.snapshot, null);
  assert.match(r2.text, /参考数据加载失败/);
});

test("修复轮 舞台级：proposed 项羽 → 手绘层 + 待审状态，无政权快照、相机不动", async () => {
  const base = await realEntries();
  const src = base.find((e) => e.story.story_id === "story_000_xiang_yu_wujiang");
  const story = JSON.parse(JSON.stringify(src.story));
  story.story_id = "story_test_proposed";
  story.map_plan.map_ref.status = "proposed";
  const { unmount } = await mountApp({ entries: [{ event: src.event, story }, ...base] });
  await openDrawer();
  $(".exploration-story-catalog").open = true;
  const n = map().cameraCalls.length;
  await enterStory("story_test_proposed");
  await waitFor(() => map().getSource("story-historical"), "手绘层");
  await sleep(20);
  assert.equal(polityData(), null, "无政权快照");
  assert.match($(".story-map-ref-status").textContent, /待人工审定/);
  assert.equal(map().cameraCalls.length, n, "相机不动");
  await exitStory();
  unmount();
});

// ═════════════ 修复轮：故事说明内容不丢失（RED 预期）═════════════

test("修复轮 内容：故事正文含可折叠「故事地图说明」（deck / map_headline / caption / legend / annotations）", async () => {
  const { unmount } = await mountApp();
  await setExploreYear(-202);
  await openDrawer();
  await enterStory("story_000_xiang_yu_wujiang");
  const scene = (await realEntries()).find((e) => e.story.story_id === "story_000_xiang_yu_wujiang").story.scene;
  const notes = $(".story-reader details.story-reader__scene");
  assert.ok(notes, "可折叠故事地图说明");
  const t = notes.textContent;
  for (const s of [scene.deck, scene.map_headline, scene.caption]) assert.ok(t.includes(s), `含：${s.slice(0, 12)}`);
  for (const l of scene.legend) assert.ok(t.includes(l.label), `图例：${l.label}`);
  for (const a of scene.annotations) assert.ok(t.includes(a.label), `标注：${a.label}`);
  await exitStory();
  unmount();
});

test("修复轮 内容：无亲子问题但有历史结果/意义的故事仍显示「给家长」内容", async () => {
  const base = await realEntries();
  const src = base.find((e) => e.story.story_id === "story_009_guan_ning_ge_xi");
  const story = JSON.parse(JSON.stringify(src.story));
  story.story_id = "story_test_no_prompts";
  story.panel.parent_prompt = [];
  const event = { ...src.event, questions: [] };
  const { unmount } = await mountApp({ entries: [{ event, story }, ...base] });
  await openDrawer();
  $(".exploration-story-catalog").open = true;
  await enterStory("story_test_no_prompts");
  const r = $(".story-reader");
  assert.ok(r.textContent.includes(event.result), "历史结果仍显示");
  assert.ok(r.textContent.includes(story.event.importance), "为什么重要仍显示");
  await exitStory();
  unmount();
});

// ═════════════ 修复轮：大区高亮（非自动移动，RED 预期）═════════════

test("修复轮 大区：故事态高亮故事所在大区（feature-state），0 次相机调用；退出取消高亮", async () => {
  const regions = JSON.parse(readFileSync(`${PUBLIC_DIR}/data/static/regions.geojson`, "utf8"));
  const src = (await realEntries()).find((e) => e.story.story_id === "story_004_zhu_jiu_lun_ying_xiong");
  const rid = regionIdForStory(regions, src.story);
  assert.ok(rid, "真实数据可解析大区");
  const fid = regions.features.find((f) => f.properties.id === rid).id;
  const { unmount } = await mountApp();
  await setExploreYear(199);
  await openDrawer();
  const n = map().cameraCalls.length;
  await enterStory("story_004_zhu_jiu_lun_ying_xiong");
  const lastFor = () => (globalThis.__ums.featureStates ?? []).filter((x) => x.target.source === "history-regions" && x.target.id === fid).at(-1);
  await waitFor(() => lastFor()?.state.highlight === true, "高亮所在大区");
  assert.equal(map().cameraCalls.length, n, "高亮不移动相机");
  const fill = map().getLayer("regions-fill");
  assert.match(JSON.stringify(fill.paint["fill-opacity"]), /feature-state/, "regions-fill 透明度随 highlight");
  await exitStory();
  await waitFor(() => lastFor()?.state.highlight === false, "退出取消高亮");
  unmount();
});

// ═════════════ T5 足迹态：三态 + 首帧 + 检索退出（真实前端组件）═════════════

function makeFootprintFixture() {
  const place = (name, lng, lat) => ({ name, lng, lat });
  const low = {
    person_id: "person_test_low",
    name: "低信诗人",
    dynasty_label: "唐",
    lifespan: "700—770",
    stops: [{ year: 740, connects: false, place: place("低信地点", 110, 30), poem_id: null }],
  };
  const high = {
    person_id: "person_test_high",
    name: "高信诗人",
    dynasty_label: "唐",
    lifespan: "700—770",
    stops: [{ year: 735, connects: true, place: place("高信地点", 112, 32), poem_id: null }],
  };
  const empty = {
    person_id: "person_test_empty",
    name: "无站诗人",
    dynasty_label: "唐",
    lifespan: "700—770",
    stops: [],
  };
  const people = [low, high, empty];
  const peopleById = new Map(people.map((p) => [p.person_id, p]));
  return {
    footprint: { people, peopleById, poemsById: new Map() },
    searchIndex: buildSearchIndex(people),
  };
}

async function pickPerson(name) {
  const input = $(".person-search__input");
  assert.ok(input, "搜索框存在");
  typeInto(input, name);
  await waitFor(() => $(".person-search__list"), `dropdown for ${name}`);
  const opt = [...document.querySelectorAll(".person-search__option")]
    .find((el) => el.textContent.includes(name));
  assert.ok(opt, `option ${name}`);
  click(opt);
}

// 只数足迹 marker（政权标签等别的 marker 不计入）
function footprintMarkers() {
  return (globalThis.__ums.markers ?? []).filter((m) => {
    const el = m.getElement?.();
    return el && el.classList?.contains("map-marker--footprint");
  });
}
function liveFootprintMarkers() {
  return footprintMarkers().filter((m) => !m.removed);
}

test("T5 首帧·首站低信（connects=false）：不改年、不锁年，但相机照移（§4.3 第 5 步）", async () => {
  const { footprint, searchIndex } = makeFootprintFixture();
  const { unmount } = await mountApp({ footprint, searchIndex });
  await setExploreYear(199);
  await openDrawer();
  const before = map().cameraCalls.length;

  await pickPerson("低信诗人");
  await waitFor(() => $(".atlas-topbar__title h1")?.textContent.includes("低信诗人"), "进入足迹态");

  await sleep(20);
  const bubble = $(".dynasty-timeline__bubble").textContent;
  assert.match(bubble, /199/, "年份不被足迹首站改写（low 不锁年）");
  assert.equal($(".dynasty-timeline__input").disabled, false, "时间轴仍可拖");
  assert.ok(!$(".dynasty-timeline__lock-note"), "不显示锁语文案");
  assert.equal(map().cameraCalls.length, before + 1, "相机照移 1 次");
  assert.equal(map().cameraCalls.at(-1).kind, "flyTo", "相机移动方式为 flyTo");
  assert.equal($(".exploration-drawer__body") != null, true, "足迹态抽屉展开");
  unmount();
});

test("T5 首帧·首站高信（connects=true）：锁年到该站年份并移相机", async () => {
  const { footprint, searchIndex } = makeFootprintFixture();
  const { unmount } = await mountApp({ footprint, searchIndex });
  await setExploreYear(199);
  await openDrawer();
  const before = map().cameraCalls.length;

  await pickPerson("高信诗人");
  await waitFor(() => $(".atlas-topbar__title h1")?.textContent.includes("高信诗人"), "进入足迹态");
  await waitFor(() => /735/.test($(".dynasty-timeline__bubble").textContent), "锁到 735");

  assert.equal($(".dynasty-timeline__input").disabled, true, "时间轴锁定");
  assert.match($(".dynasty-timeline__lock-note")?.textContent ?? "", /这一站的时间/, "足迹锁语文案");
  assert.match($(".dynasty-timeline__track")?.getAttribute("aria-valuetext") ?? "", /这一站的时间，已锁定/, "足迹态读屏锁语区分于故事态");
  assert.equal(map().cameraCalls.length, before + 1, "相机移动 1 次");
  unmount();
});

test("T5 零站人物：不改年、不锁年、不移动相机，进入降级足迹态", async () => {
  const { footprint, searchIndex } = makeFootprintFixture();
  const { unmount } = await mountApp({ footprint, searchIndex });
  await setExploreYear(199);
  await openDrawer();
  const before = map().cameraCalls.length;

  await pickPerson("无站诗人");
  await waitFor(() => $(".atlas-topbar__title h1")?.textContent.includes("无站诗人"), "进入足迹态");
  await sleep(20);
  assert.match($(".dynasty-timeline__bubble").textContent, /199/, "零站不改年");
  assert.equal($(".dynasty-timeline__input").disabled, false, "零站不锁年");
  assert.equal(map().cameraCalls.length, before, "零站不动相机");
  unmount();
});

test("T5 退出足迹：Esc 恢复探索现场（年份/相机），顶栏回到自由漫游", async () => {
  const { footprint, searchIndex } = makeFootprintFixture();
  const { unmount } = await mountApp({ footprint, searchIndex });
  await setExploreYear(199);
  await openDrawer();
  const cameraBefore = JSON.stringify(map().cameraCalls.length);

  await pickPerson("高信诗人");
  await waitFor(() => $(".atlas-topbar__title h1")?.textContent.includes("高信诗人"), "进入足迹态");

  const input = $(".person-search__input");
  key(input, "Escape"); // 下拉已关 → 退出足迹
  await waitFor(() => /自由漫游/.test($(".atlas-topbar__title h1")?.textContent ?? ""), "退出足迹");
  await waitFor(() => /199/.test($(".dynasty-timeline__bubble")?.textContent ?? ""), "恢复年份 199");
  assert.equal($(".dynasty-timeline__input").disabled, false, "恢复后时间轴可拖");
  assert.equal($(".person-search__input").value, "", "退出后清空搜索框");
  unmount();
});

test("T5 故事态禁搜：阅读故事时搜索框 disabled 并显示提示", async () => {
  const { footprint, searchIndex } = makeFootprintFixture();
  const { unmount } = await mountApp({ footprint, searchIndex });
  await openDrawer();
  await enterStory("story_004_zhu_jiu_lun_ying_xiong");
  const input = $(".person-search__input");
  assert.ok(input, "搜索框存在");
  assert.equal(input.disabled, true, "故事态搜索框 disabled");
  assert.match(input.placeholder, /阅读故事时不可切换人物/, "placeholder 提示");
  await exitStory();
  unmount();
});

// ═════════════ T6 足迹图层 + 抽屉诗单/诗页 ═════════════

function makeFootprintT6Fixture() {
  const poems = [
    { poem_id: "poem_a", title: "甲诗", author_id: "person_t6", lines: ["甲句一，", "甲句二。"], writing_year: 724 },
    { poem_id: "poem_b", title: "乙诗", author_id: "person_t6", lines: ["乙句一，", "乙句二。"], writing_year: 727 },
    { poem_id: "poem_c", title: "丙诗", author_id: "person_t6", lines: ["丙句一，", "丙句二。"], writing_year: 759 },
  ];
  const poemsById = new Map(poems.map((p) => [p.poem_id, p]));
  const stops = [
    { order: 1, year: 724, connects: true, kind: "poem", poem_id: "poem_a", line: "甲句", place: { name: "甲地", lng: 106.55, lat: 29.56 } },
    { order: 2, year: 727, connects: true, kind: "poem", poem_id: "poem_b", line: "乙句", place: { name: "乙地", lng: 114.3, lat: 30.59 } },
    { order: 3, year: 759, connects: true, kind: "narrative", poem_id: null, line: "丙叙事", place: { name: "丙地", lng: 109.57, lat: 31.04 } },
    { order: 4, year: 800, connects: false, kind: "poem", poem_id: "poem_c", line: "丁句", place: { name: "丁地", lng: 110.0, lat: 30.0 } },
  ];
  const route = {
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: { segment: "solid" }, geometry: { type: "MultiLineString", coordinates: [[[106.55, 29.56], [114.3, 30.59]]] } },
      { type: "Feature", properties: { segment: "dashed" }, geometry: { type: "MultiLineString", coordinates: [[[114.3, 30.59], [109.57, 31.04]]] } },
    ],
  };
  const person = {
    person_id: "person_t6",
    name: "足迹诗人",
    dynasty_label: "唐",
    lifespan: "700—780",
    has_footprint: true,
    poem_ids: ["poem_a", "poem_b", "poem_c"],
    stops,
    route,
  };
  return {
    footprint: { people: [person], peopleById: new Map([[person.person_id, person]]), poemsById },
    searchIndex: buildSearchIndex([person]),
  };
}

test("T6 图层：进入足迹态挂路线 source + 实/虚两图层 + 站点 marker；退出全部清理", async () => {
  const { footprint, searchIndex } = makeFootprintT6Fixture();
  const { unmount } = await mountApp({ footprint, searchIndex });
  await openDrawer();

  await pickPerson("足迹诗人");
  await waitFor(() => map().sources.has("footprint-route"), "足迹路线 source");
  assert.ok(map().getLayer("footprint-route-solid"), "实线图层");
  assert.ok(map().getLayer("footprint-route-dashed"), "虚线图层");
  await waitFor(() => liveFootprintMarkers().length === 4, "4 个站点 marker");
  assert.equal(liveFootprintMarkers().length, 4, "未越界的 4 站全部画点");
  assert.equal($(".exploration-drawer__tabs"), null, "足迹态不显示故事/事件 tab");

  const btn = byAriaLabel("button", /退出足迹/);
  assert.ok(btn, "诗单头部有退出按钮");
  click(btn);
  await waitFor(() => /自由漫游/.test($(".atlas-topbar__title h1")?.textContent ?? ""), "退出足迹");
  assert.equal(map().getSource("footprint-route"), undefined, "退出后移除路线 source");
  assert.equal(map().getLayer("footprint-route-solid"), undefined, "退出后移除实线");
  assert.equal(map().getLayer("footprint-route-dashed"), undefined, "退出后移除虚线");
  assert.ok(globalThis.__ums.markers.every((m) => m.removed || !m.getElement?.()?.classList?.contains("map-marker--footprint")), "退出后足迹 marker 全部移除");
  unmount();
});

test("T6 宣纸立轴跳站带：同屏展示跳站带与当前站诗/纪事，进入时框选全程总览，选高信站改年+点亮聚光航段+镜头稳持", async () => {
  const { footprint, searchIndex } = makeFootprintT6Fixture();
  const { unmount } = await mountApp({ footprint, searchIndex });
  await openDrawer();
  const callsBeforeEntry = map().cameraCalls.length;
  await pickPerson("足迹诗人");
  await waitFor(() => $(".footprint-stops"), "跳站带渲染");
  assert.ok(
    map().cameraCalls.slice(callsBeforeEntry).some((c) => c.kind === "fitBounds"),
    "进入多站诗人足迹时自动 fitBounds 框选全程轨迹",
  );

  const text = $(".footprint-panel").textContent;
  assert.match(text, /甲地/);
  assert.match(text, /甲诗/, "首站即在宣纸立轴展示《甲诗》");
  assert.match(text, /无诗/);
  assert.match(text, /年份不可考/);
  assert.match(text, /虚线/, "有 dashed 段时保留读屏虚线语义");
  assert.match($(".footprint-panel__dashed").textContent, /写作年份不可考/, "虚线语义是「年份不可考」而非「路线不确定」");
  assert.doesNotMatch($(".footprint-panel__dashed").textContent, /路线不确定/);

  const rows = [...document.querySelectorAll(".footprint-stop")];
  const row2 = rows.find((r) => r.textContent.includes("乙地"));
  const before = map().cameraCalls.length;
  click(row2);
  await waitFor(() => /727/.test($(".dynasty-timeline__bubble").textContent), "点到 727");
  assert.equal(map().cameraCalls.length, before, "选站保持全程总览镜头稳定，不再逐站跳镜头");
  await waitFor(() => map().sources.has("footprint-active-leg"), "点第 2 站挂上当前航段朱砂聚光层");
  await waitFor(() => $(".footprint-poem")?.textContent.includes("乙诗"), "选站即换正文");
  assert.ok(row2.classList.contains("is-active"), "跳站带当前站保持 is-active");

  // 切到骨架站（丙地）：渲染行旅纪事
  const row3 = rows.find((r) => r.textContent.includes("丙地"));
  click(row3);
  await waitFor(() => $(".footprint-scroll__milestone"), "骨架站渲染行旅纪事");
  assert.match($(".footprint-scroll__milestone").textContent, /丙叙事/);
  unmount();
});

test("T6 宣纸诗境与 Esc：逐行显示正文；站点态按 Esc 直接退出，集外诗态按 Esc 先回当前站再退出", async () => {
  const { footprint, searchIndex } = makeFootprintT6Fixture();
  const extra = {
    poem_id: "poem_extra_esc",
    title: "集外测试诗",
    author_id: "person_t6",
    lines: ["集外一句，", "集外二句。"],
  };
  footprint.poemsById.set(extra.poem_id, extra);
  footprint.people[0].poem_ids = [...footprint.people[0].poem_ids, extra.poem_id];

  const { unmount } = await mountApp({ footprint, searchIndex });
  await openDrawer();
  await pickPerson("足迹诗人");
  await waitFor(() => $(".footprint-poem"), "首站诗境就绪");

  const poem = $(".footprint-poem");
  assert.match(poem.textContent, /甲诗/);
  assert.match(poem.textContent, /甲句一，/);
  assert.match(poem.textContent, /甲句二。/);
  assert.equal(document.querySelectorAll(".footprint-poem__lines p").length, 2, "逐行 <p>");

  // 展开「其他诗」点开集外诗
  click(byText("button", /其他诗 · 1 首/));
  await waitFor(() => $(".footprint-other__btn"), "展开其他诗");
  click($(".footprint-other__btn"));
  await waitFor(() => $('.footprint-poem[data-poem-id="poem_extra_esc"]'), "切到集外诗");

  // Esc 第一下：退回当前路线站（甲诗），仍在足迹态
  key(document.body, "Escape");
  await waitFor(() => $('.footprint-poem[data-poem-id="poem_a"]'), "Esc 先退回当前路线站诗境");
  assert.match($(".atlas-topbar__title h1").textContent, /足迹诗人/, "仍在足迹态");

  // Esc 第二下：退出足迹
  key(document.body, "Escape");
  await waitFor(() => /自由漫游/.test($(".atlas-topbar__title h1")?.textContent ?? ""), "退出足迹");
  unmount();
});

test("T6 低信站：点行不改年、不动相机，直接打开该诗正文", async () => {
  const { footprint, searchIndex } = makeFootprintT6Fixture();
  const { unmount } = await mountApp({ footprint, searchIndex });
  await setExploreYear(199);
  await openDrawer();
  await pickPerson("足迹诗人");
  await waitFor(() => $(".footprint-stops"), "诗单渲染");
  await waitFor(() => /724/.test($(".dynasty-timeline__bubble").textContent), "首帧锁年稳定");

  const row = [...document.querySelectorAll(".footprint-stop")].find((r) => r.textContent.includes("丁地"));
  const before = map().cameraCalls.length;
  const yearBefore = $(".dynasty-timeline__bubble").textContent;
  click(row);
  await waitFor(() => $(".footprint-poem"), "低信站点开诗页");
  assert.equal($(".dynasty-timeline__bubble").textContent, yearBefore, "不改年");
  assert.equal(map().cameraCalls.length, before, "不动相机");
  assert.match($(".footprint-poem").textContent, /丙诗/, "打开的是该站对应的诗");
  unmount();
});

test("T6 marker 点击：与诗单同一入口，选中 marker 加 is-selected", async () => {
  const { footprint, searchIndex } = makeFootprintT6Fixture();
  const { unmount } = await mountApp({ footprint, searchIndex });
  await openDrawer();
  await pickPerson("足迹诗人");
  await waitFor(() => liveFootprintMarkers().length === 4, "marker 就绪");

  const marker = liveFootprintMarkers().find((m) => m.getElement().textContent.includes("乙地"));
  assert.ok(marker, "找到乙地 marker");
  click(marker.getElement());
  await waitFor(() => /727/.test($(".dynasty-timeline__bubble").textContent), "marker 点击改年");
  await waitFor(() => marker.getElement().classList.contains("is-selected"), "marker 选中态");
  const other = liveFootprintMarkers().find((m) => m.getElement().textContent.includes("甲地"));
  assert.equal(other.getElement().classList.contains("is-selected"), false, "其余 marker 非选中");
  unmount();
});

test("T6 零站人物：不挂路线/图层/标记，抽屉列诗单并提示「足迹待考订」", async () => {
  const poems = [
    { poem_id: "poem_x", title: "无站诗", author_id: "person_zero", lines: ["句一，"], writing_year: 730 },
  ];
  const person = {
    person_id: "person_zero",
    name: "无站诗人",
    dynasty_label: "唐",
    lifespan: "700—780",
    has_footprint: false,
    poem_ids: ["poem_x"],
    stops: [],
    route: { type: "FeatureCollection", features: [] },
  };
  const footprint = {
    people: [person],
    peopleById: new Map([[person.person_id, person]]),
    poemsById: new Map(poems.map((p) => [p.poem_id, p])),
  };
  const { unmount } = await mountApp({ footprint, searchIndex: buildSearchIndex([person]) });
  await openDrawer();
  const before = map().cameraCalls.length;
  await pickPerson("无站诗人");
  await waitFor(() => $(".footprint-panel"), "零站诗单");
  assert.equal(map().getSource("footprint-route"), undefined, "零站不挂路线");
  assert.equal(liveFootprintMarkers().length, 0, "零站不挂 marker");
  assert.equal(map().cameraCalls.length, before, "零站不动相机");
  assert.match($(".footprint-panel").textContent, /足迹待考订/, "降级提示");
  assert.match($(".footprint-panel").textContent, /无站诗/, "直接列诗单");
  unmount();
});

test("T6 Esc 不串扰：足迹态打开图层面板按 Esc 只关面板，不退出足迹（review B3）", async () => {
  const { footprint, searchIndex } = makeFootprintT6Fixture();
  const { unmount } = await mountApp({ footprint, searchIndex });
  await openDrawer();
  await pickPerson("足迹诗人");
  await waitFor(() => $(".footprint-stops"), "诗单渲染");

  await openLayerPanel();
  assert.equal($(".layer-panel__trigger")?.getAttribute("aria-expanded"), "true", "图层面板已展开");

  key(document.body, "Escape");
  await sleep(20);
  assert.equal($(".layer-panel__trigger")?.getAttribute("aria-expanded"), "false", "Esc 关闭图层面板");
  assert.match($(".atlas-topbar__title h1")?.textContent ?? "", /足迹诗人/, "仍在足迹态，未被顺带退出");
  assert.ok($(".footprint-stops"), "诗单仍在");
  unmount();
});

test("T6 越界站：不画点且 console.warn（review 建议 2）", async () => {
  const person = {
    person_id: "person_oob",
    name: "越界诗人",
    dynasty_label: "唐",
    lifespan: "700—780",
    has_footprint: true,
    poem_ids: [],
    stops: [
      { order: 1, year: 700, connects: true, kind: "narrative", line: "正常", place: { name: "正常地", lng: 110, lat: 30 } },
      { order: 2, year: 701, connects: true, kind: "narrative", line: "越界", place: { name: "越界地", lng: 200, lat: 60 } },
    ],
    route: { type: "FeatureCollection", features: [] },
  };
  const footprint = {
    people: [person],
    peopleById: new Map([[person.person_id, person]]),
    poemsById: new Map(),
  };
  const warn = [];
  const orig = console.warn;
  console.warn = (...args) => warn.push(args.join(" "));
  try {
    const { unmount } = await mountApp({ footprint, searchIndex: buildSearchIndex([person]) });
    await openDrawer();
    await pickPerson("越界诗人");
    await waitFor(() => liveFootprintMarkers().length === 1, "只画合法那一个点");
    assert.equal(liveFootprintMarkers().length, 1, "越界站不画点");
    assert.ok(warn.some((w) => w.includes("越界地")), "越界站有 console.warn");
    unmount();
  } finally {
    console.warn = orig;
  }
});

test("T7 清空搜索退出：与 Esc 一致恢复探索现场（年份/抽屉/marker/相机）", async () => {
  const { footprint, searchIndex } = makeFootprintT6Fixture();
  const { unmount } = await mountApp({ footprint, searchIndex });
  await setExploreYear(199);
  map()._userMove({ center: [111, 31], zoom: 5, bearing: 12, pitch: 20 });
  await sleep(10);
  assert.ok(!$(".exploration-drawer")?.classList.contains("is-open"), "进入前抽屉是收起的");

  await pickPerson("足迹诗人");
  await waitFor(() => /724/.test($(".dynasty-timeline__bubble").textContent), "首帧锁年");
  assert.equal($(".dynasty-timeline__input").disabled, true, "足迹态时间轴锁定");
  assert.equal(liveFootprintMarkers().length, 4, "4 个站点 marker 已挂");
  assert.ok(map().getSource("footprint-route"), "路线 source 已挂");
  assert.ok(map().getLayer("footprint-route-solid"), "实线图层已挂");

  const clearBtn = $(".person-search__clear");
  assert.ok(clearBtn, "清空按钮存在");
  click(clearBtn);
  await waitFor(() => /自由漫游/.test($(".atlas-topbar__title h1")?.textContent ?? ""), "退出");
  await waitFor(() => /199/.test($(".dynasty-timeline__bubble")?.textContent ?? ""), "恢复年份 199");
  assert.equal($(".dynasty-timeline__input").disabled, false, "时间轴解锁");
  assert.ok(!$(".exploration-drawer")?.classList.contains("is-open"), "抽屉恢复为收起（进入前是收起的）");
  assert.equal(liveFootprintMarkers().length, 0, "无残留足迹 marker");
  assert.equal(map().getSource("footprint-route"), undefined, "路线 source 已移除");
  assert.equal(map().getLayer("footprint-route-solid"), undefined, "实线图层已移除");
  assert.equal(map().getLayer("footprint-route-dashed"), undefined, "虚线图层已移除");
  assert.deepEqual(map().camera, { center: [111, 31], zoom: 5, bearing: 12, pitch: 20 }, "相机恢复到探索现场");
  assert.equal($(".person-search__input").value, "", "搜索框清空");
  unmount();
});

// ═════════════ T11 「其他诗」分区（spec §10.7）═════════════

test("T11 其他诗：未被站点引用的诗出现在折叠区，展开可点并打开诗页", async () => {
  const { footprint, searchIndex } = makeFootprintT6Fixture();
  const extra = {
    poem_id: "poem_d",
    title: "其他诗",
    author_id: "person_t6",
    lines: ["其他句一，", "其他句二。"],
    writing_year: 730,
  };
  footprint.poemsById.set(extra.poem_id, extra);
  const person = footprint.people[0];
  person.poem_ids = [...person.poem_ids, extra.poem_id];
  const { unmount } = await mountApp({ footprint, searchIndex });
  await openDrawer();
  await pickPerson("足迹诗人");
  await waitFor(() => $(".footprint-stops"), "诗单渲染");

  const toggle = byText("button", /其他诗 · 1 首/);
  assert.ok(toggle, "出现「其他诗 · 1 首」折叠按钮");
  assert.equal(toggle.getAttribute("aria-expanded"), "false", "默认收起");
  assert.equal($(".footprint-other__btn"), null, "收起时不渲染诗行");

  click(toggle);
  await sleep(10);
  assert.equal(toggle.getAttribute("aria-expanded"), "true", "展开后 aria-expanded=true");
  const row = [...document.querySelectorAll(".footprint-other__btn")]
    .find((b) => b.textContent.includes("其他诗"));
  assert.ok(row, "展开后出现诗行");
  assert.match(row.getAttribute("aria-label") || "", /其他诗/, "aria-label 含诗题");
  assert.match(row.textContent, /730/, "可考年份前缀");

  click(row);
  await waitFor(() => $('.footprint-poem[data-poem-id="poem_d"]'), "打开其他诗正文");
  assert.match($('.footprint-poem[data-poem-id="poem_d"]').textContent, /其他句一，/);
  // T19.7 车票回退：老产物只有 writing_year、没有 year_certainty → 只写年份，不编造「约/推定」
  assert.match(
    $(".footprint-poem__ticket").textContent,
    /公元 730 年/,
    "缺可信度字段时退回只写年份（老产物）",
  );
  assert.doesNotMatch($(".footprint-poem__ticket").textContent, /约|推定/, "不回退成推定口气");
  unmount();
});

test("T11 其他诗：所有诗都被站点引用时不渲染该分区", async () => {
  const { footprint, searchIndex } = makeFootprintT6Fixture();
  const { unmount } = await mountApp({ footprint, searchIndex });
  await openDrawer();
  await pickPerson("足迹诗人");
  await waitFor(() => $(".footprint-stops"), "诗单渲染");
  assert.equal($(".footprint-other"), null, "无未引用诗时不留空壳");
  assert.doesNotMatch($(".footprint-panel").textContent, /其他诗/);
  unmount();
});

test("T11 其他诗：零站人物只列整单，不出现「其他诗」分区", async () => {
  const poems = [
    { poem_id: "poem_z1", title: "零站一", author_id: "person_zero2", lines: ["句一，"], writing_year: 731 },
    { poem_id: "poem_z2", title: "零站二", author_id: "person_zero2", lines: ["句二。"], writing_year: 733 },
  ];
  const person = {
    person_id: "person_zero2",
    name: "零站二诗人",
    dynasty_label: "唐",
    lifespan: "700—780",
    has_footprint: false,
    poem_ids: poems.map((p) => p.poem_id),
    stops: [],
    route: { type: "FeatureCollection", features: [] },
  };
  const footprint = {
    people: [person],
    peopleById: new Map([[person.person_id, person]]),
    poemsById: new Map(poems.map((p) => [p.poem_id, p])),
  };
  const { unmount } = await mountApp({ footprint, searchIndex: buildSearchIndex([person]) });
  await openDrawer();
  await pickPerson("零站二诗人");
  await waitFor(() => $(".footprint-stops"), "零站诗单");
  const rows = [...document.querySelectorAll(".footprint-stop")];
  assert.equal(rows.length, 2, "整单列出两首");
  assert.match($(".footprint-panel").textContent, /零站一/);
  assert.match($(".footprint-panel").textContent, /零站二/);
  assert.equal($(".footprint-other"), null, "零站不追加「其他诗」分区");
  assert.doesNotMatch($(".footprint-panel").textContent, /其他诗/);
  unmount();
});

test("T11 其他诗：无年份诗只显诗题且不动地图；返回诗单保持展开，退出或换人即复位折叠", async () => {
  const { footprint, searchIndex } = makeFootprintT6Fixture();
  const undated = {
    poem_id: "poem_undated",
    title: "古朗月行（节选）",
    author_id: "person_t6",
    lines: ["小时不识月，", "呼作白玉盘。"],
  };
  const lowYear = {
    poem_id: "poem_low_year",
    title: "存疑系年诗",
    author_id: "person_t6",
    lines: ["存疑句一，", "存疑句二。"],
    writing_year: 740,
    year_certainty: "low",
  };
  footprint.poemsById.set(undated.poem_id, undated);
  footprint.poemsById.set(lowYear.poem_id, lowYear);
  const poetA = footprint.people[0];
  poetA.poem_ids = [...poetA.poem_ids, undated.poem_id, lowYear.poem_id];

  // 第二位有足迹且有「其他诗」的诗人，用于验证足迹态内直接换人不串折叠态。
  const poetBStopPoem = {
    poem_id: "poem_b_stop",
    title: "乙人站点诗",
    author_id: "person_b",
    lines: ["乙站句。"],
    writing_year: 750,
  };
  const poetBOtherPoem = {
    poem_id: "poem_b_other",
    title: "乙人其他诗",
    author_id: "person_b",
    lines: ["乙他句。"],
  };
  footprint.poemsById.set(poetBStopPoem.poem_id, poetBStopPoem);
  footprint.poemsById.set(poetBOtherPoem.poem_id, poetBOtherPoem);
  const poetB = {
    person_id: "person_b",
    name: "第二诗人",
    search_keys: ["第二诗人"],
    dynasty_label: "唐",
    lifespan: "712-770",
    has_footprint: true,
    poem_ids: [poetBStopPoem.poem_id, poetBOtherPoem.poem_id],
    stops: [
      {
        order: 1,
        year: 750,
        year_certainty: "high",
        connects: true,
        kind: "poem",
        poem_id: poetBStopPoem.poem_id,
        line: "乙站句",
        place: { place_id: "place_b", name: "成都", lng: 104.06, lat: 30.67 },
        place_certainty: "high",
      },
    ],
    route: { type: "FeatureCollection", features: [] },
  };
  footprint.people.push(poetB);
  footprint.peopleById.set(poetB.person_id, poetB);
  const fullIndex = buildSearchIndex(footprint.people);

  const { unmount } = await mountApp({ footprint, searchIndex: fullIndex });
  await openDrawer();
  await pickPerson("足迹诗人");
  await waitFor(() => $(".footprint-stops"), "诗单渲染");
  await waitFor(() => /724/.test($(".dynasty-timeline__bubble").textContent), "首帧锁年");

  // 分区位于宣纸卷尾 colophon 底部
  const colophonChildren = [...$(".footprint-scroll__colophon").children];
  assert.ok(
    colophonChildren.at(-1)?.classList.contains("footprint-other"),
    "「其他诗」分区位于宣纸卷尾 colophon 底部",
  );

  const toggle = byText("button", /其他诗 · 2 首/);
  assert.ok(toggle, "出现「其他诗 · 2 首」");
  click(toggle);
  await sleep(10);

  const rows = [...document.querySelectorAll(".footprint-other__btn")];
  assert.equal(rows.length, 2);
  for (const row of rows) {
    assert.equal(
      row.querySelector(".footprint-other__year"),
      null,
      "无年份或年份不可考（low）的诗不显示年份前缀",
    );
  }

  const markerCountBefore = liveFootprintMarkers().length;
  const cameraCountBefore = map().cameraCalls.length;
  const yearBefore = $(".dynasty-timeline__bubble").textContent;

  const targetRow = rows.find((b) => b.textContent.includes("古朗月行（节选）"));
  assert.ok(targetRow, "找到《古朗月行（节选）》");
  click(targetRow);
  await waitFor(() => $('.footprint-poem[data-poem-id="poem_undated"]'), "打开诗页");
  assert.match(
    $(".footprint-poem__ticket").textContent,
    /年份待考/,
    "真没有年份的诗仍写「年份待考」，不被代表年口气污染",
  );
  assert.equal(liveFootprintMarkers().length, markerCountBefore, "点其他诗不新增 marker");
  assert.equal(map().cameraCalls.length, cameraCountBefore, "点其他诗不动相机");
  assert.equal($(".dynasty-timeline__bubble").textContent, yearBefore, "点其他诗不改锁年");

  // 仍在足迹态内按 Esc（或点跳站带）回到路线站：折叠状态在同一次足迹会话内保持展开
  key(document.body, "Escape");
  await waitFor(() => $('.footprint-poem[data-poem-id="poem_a"]'), "退回路线站诗境");
  assert.equal(
    byText("button", /其他诗 · 2 首/)?.getAttribute("aria-expanded"),
    "true",
    "未退出足迹态，从集外诗退回路线站仍保持展开",
  );

  // 仍在足迹态内临时收起抽屉再展开：折叠状态同样不丢失（Standards review 状态局部性）
  click($(".exploration-drawer__toggle"));
  await waitFor(() => !$(".exploration-drawer__body"), "临时收起抽屉");
  click($(".exploration-drawer__toggle"));
  await waitFor(() => $(".footprint-stops"), "重新展开抽屉");
  assert.equal(
    byText("button", /其他诗 · 2 首/)?.getAttribute("aria-expanded"),
    "true",
    "未退出足迹态，抽屉临时收起再展开仍保持展开",
  );

  // 足迹态内直接搜第二位诗人：新诗人的「其他诗」必须复位为收起
  await pickPerson("第二诗人");
  await waitFor(() => byText("button", /其他诗 · 1 首/), "切到第二诗人");
  assert.equal(
    byText("button", /其他诗 · 1 首/)?.getAttribute("aria-expanded"),
    "false",
    "换人后「其他诗」折叠态复位",
  );

  // 展开第二诗人的「其他诗」，退出足迹态再重进同一人：必须复位为收起
  click(byText("button", /其他诗 · 1 首/));
  await sleep(10);
  assert.equal(byText("button", /其他诗 · 1 首/)?.getAttribute("aria-expanded"), "true");

  key(document.body, "Escape");
  await waitFor(() => /自由漫游/.test($(".atlas-topbar__title h1")?.textContent ?? ""), "退出足迹");

  await pickPerson("第二诗人");
  await waitFor(() => byText("button", /其他诗 · 1 首/), "重新进入第二诗人");
  assert.equal(
    byText("button", /其他诗 · 1 首/)?.getAttribute("aria-expanded"),
    "false",
    "退出足迹态再进入后折叠态复位为收起",
  );
  unmount();
});

function unreferencedPoemIds(person) {
  const stopPoemIds = new Set(person.stops.map((s) => s.poem_id).filter(Boolean));
  return person.poem_ids.filter((id) => !stopPoemIds.has(id));
}

test("T11 真实数据端到端：李白《古朗月行（节选）》不上地图，从「其他诗」展开可读", async () => {
  const footprint = await getFootprintData();
  const searchIndex = buildSearchIndex(footprint.people);
  const liBai = footprint.peopleById.get("person_li_bai");
  assert.ok(liBai, "真实产物含李白");
  const unrefIds = unreferencedPoemIds(liBai);
  assert.ok(
    unrefIds.includes("poem_gu_lang_yue_xing_li_bai"),
    "《古朗月行（节选）》在 poem_ids 中但不在 stops 中",
  );

  const { unmount } = await mountApp({ footprint, searchIndex });
  await pickPerson("李白");
  await waitFor(() => $(".footprint-stops"), "李白诗单渲染");
  const expectedLiBaiCities = groupFootprintStopsByCity(liBai.stops).length;
  await waitFor(() => liveFootprintMarkers().length === expectedLiBaiCities, "城市合并路牌就绪");

  assert.doesNotMatch($(".footprint-stops").textContent, /古朗月行/, "路线站点列表不含《古朗月行》");
  const toggle = byText("button", new RegExp(`其他诗 · ${unrefIds.length} 首`));
  assert.ok(toggle, "底部出现真实未进站诗计数");
  click(toggle);
  await sleep(10);

  const row = [...document.querySelectorAll(".footprint-other__btn")]
    .find((b) => b.textContent.includes("古朗月行（节选）"));
  assert.ok(row, "展开可见《古朗月行（节选）》");
  assert.equal(row.querySelector(".footprint-other__year"), null, "写作时地待考无年份前缀");
  click(row);
  await waitFor(() => $('.footprint-poem[data-poem-id="poem_gu_lang_yue_xing_li_bai"]'), "打开诗页");
  assert.equal(document.querySelectorAll(".footprint-poem__lines p").length, 8, "节选正文八行");
  assert.match($(".footprint-poem").textContent, /小时不识月，/);
  assert.match($(".footprint-poem").textContent, /问言与谁餐？/);
  unmount();
});

test("T17.1 静默生长：李白足迹动画期间/之后没有流光节点，站点数与 stops 一致", async () => {
  const footprint = await getFootprintData();
  const searchIndex = buildSearchIndex(footprint.people);
  const liBai = footprint.peopleById.get("person_li_bai");
  assert.ok(liBai, "真实产物含李白");

  const { unmount } = await mountApp({ footprint, searchIndex });
  await pickPerson("李白");
  await waitFor(() => $(".footprint-stops"), "李白诗单渲染");
  const expectedLiBaiCities = groupFootprintStopsByCity(liBai.stops).length;
  await waitFor(() => liveFootprintMarkers().length === expectedLiBaiCities, "城市合并路牌就绪");

  assert.equal(document.querySelector(".footprint-comet"), null, "不再构造流光 DOM 节点（T17.1 删流光）");
  await sleep(120); // 让动画/揭示定时器跑一段
  assert.equal(document.querySelector(".footprint-comet"), null, "动画进行中也没有流光节点");
  assert.equal(liveFootprintMarkers().length, expectedLiBaiCities, "同城合并后路牌数与唯一城市数一致");
  const stepBadgeCount = liveFootprintMarkers().reduce(
    (sum, m) => sum + m.getElement().querySelectorAll(".footprint-city-marker__step").length,
    0,
  );
  assert.equal(stepBadgeCount, liBai.stops.length, "全部程次徽章总数等于李白总站数（长安×2 同牌并列）");
  unmount();
});

test("T13 真实数据端到端：王安石人物检索（姓名与字号）→ 进足迹态锁年与足迹线 → 选站/低信站/其他诗读诗 → 退出恢复", async () => {
  const footprint = await getFootprintData();
  const searchIndex = buildSearchIndex(footprint.people);
  const wangAnShi = footprint.peopleById.get("person_wang_an_shi");
  assert.ok(wangAnShi, "真实同步产物含王安石");
  assert.equal(wangAnShi.has_footprint, true);

  for (const alias of ["王安石", "介甫", "半山", "王荆公", "临川先生"]) {
    const hits = matchPeople(searchIndex, alias);
    assert.ok(
      hits.some((entry) => entry.person_id === "person_wang_an_shi"),
      `检索词「${alias}」应经 matchPeople 命中王安石`,
    );
  }

  const { unmount } = await mountApp({ footprint, searchIndex });
  await setExploreYear(199);
  map()._userMove({ center: [111, 31], zoom: 5, bearing: 8, pitch: 15 });
  await sleep(10);
  assert.ok(!$(".exploration-drawer")?.classList.contains("is-open"), "进入前抽屉收起");

  // 1. 输入号「半山」可出现王安石下拉项，再选王安石进入足迹态
  const input = $(".person-search__input");
  typeInto(input, "半山");
  await waitFor(() => $(".person-search__list"), "输入号「半山」弹出下拉");
  assert.match($(".person-search__list").textContent, /王安石/, "号「半山」命中王安石");
  await pickPerson("王安石");

  // 2. 首帧锁年到首站（1069 汴京）、挂足迹线与全部站点 marker
  await waitFor(() => /王安石/.test($(".atlas-topbar__title h1")?.textContent ?? ""), "顶栏切到王安石足迹");
  await waitFor(() => /1069/.test($(".dynasty-timeline__bubble")?.textContent ?? ""), "首站锁年 1069");
  assert.equal($(".dynasty-timeline__input").disabled, true, "足迹态时间轴锁定");
  assert.match($(".dynasty-timeline__lock-note")?.textContent ?? "", /这一站的时间/, "显示足迹锁语");
  await waitFor(() => map().sources.has("footprint-route"), "足迹线 source 已挂");
  assert.ok(map().getLayer("footprint-route-solid"), "实线图层已挂");
  assert.ok(wangAnShi.route.features.length > 0, "王安石可连线站 ≥2，产出实线几何");
  await waitFor(() => liveFootprintMarkers().length === groupFootprintStopsByCity(wangAnShi.stops).length, "城市路牌就绪");

  // 3. 点击可连线站（1075 瓜洲）：改年 + 保持总览相机稳定 + 点亮聚光航段 + 切换《泊船瓜洲》正文
  const guazhouRow = [...document.querySelectorAll(".footprint-stop")]
    .find((el) => el.textContent.includes("瓜洲"));
  assert.ok(guazhouRow, "跳站带含瓜洲站");
  const cameraCallsBeforeGuazhou = map().cameraCalls.length;
  click(guazhouRow);
  await waitFor(() => /1075/.test($(".dynasty-timeline__bubble")?.textContent ?? ""), "选站改年到 1075");
  assert.equal(map().cameraCalls.length, cameraCallsBeforeGuazhou, "选站保持全程总览相机稳定");
  assert.ok(map().getSource("footprint-active-leg"), "选可连线站挂上当前航段聚光层");
  await waitFor(() => $('.footprint-poem[data-poem-id="poem_bo_chuan_guazhou_wang_an_shi"]'), "展示《泊船瓜洲》");
  assert.match($(".footprint-poem").textContent, /春风又绿江南岸，/);
  assert.match($(".footprint-poem").textContent, /明月何时照我还？/);

  // 4. 在跳站带直接点低信年份站（1080 钟山，connects=false）：不改年、不动相机，切换《书湖阴先生壁》
  const zhongshanRow = [...document.querySelectorAll(".footprint-stop")]
    .find((el) => el.textContent.includes("钟山"));
  assert.ok(zhongshanRow, "跳站带含钟山站");
  assert.match(zhongshanRow.textContent, /年份不可考/, "低信年份站读屏标注年份不可考");
  const cameraCallsBeforeLow = map().cameraCalls.length;
  click(zhongshanRow);
  await waitFor(
    () => $('.footprint-poem[data-poem-id="poem_shu_hu_yin_xian_sheng_bi_wang_an_shi"]'),
    "展示《书湖阴先生壁》",
  );
  assert.match($(".dynasty-timeline__bubble")?.textContent ?? "", /1075/, "点低信年份站不改锁年");
  assert.equal(map().cameraCalls.length, cameraCallsBeforeLow, "点低信年份站不动相机");
  assert.match($(".footprint-poem").textContent, /茅檐长扫净无苔，/);

  // 5. 直接在宣纸卷尾展开「其他诗」读未落站诗《梅花》
  const unrefIds = unreferencedPoemIds(wangAnShi);
  const otherToggle = byText("button", new RegExp(`其他诗 · ${unrefIds.length} 首`));
  assert.ok(otherToggle, "底部折叠区列出未进站诗");
  click(otherToggle);
  await sleep(10);
  const meihuaBtn = [...document.querySelectorAll(".footprint-other__btn")]
    .find((el) => el.textContent.includes("梅花"));
  assert.ok(meihuaBtn, "其他诗含《梅花》");
  click(meihuaBtn);
  await waitFor(() => $('.footprint-poem[data-poem-id="poem_mei_hua_wang_an_shi"]'), "打开《梅花》");
  assert.match($(".footprint-poem").textContent, /为有暗香来。/);

  // 6. 清空搜索框退出足迹态：完整恢复进入前探索现场
  click($(".person-search__clear"));
  await waitFor(() => /自由漫游/.test($(".atlas-topbar__title h1")?.textContent ?? ""), "退出足迹态");
  await waitFor(() => /199/.test($(".dynasty-timeline__bubble")?.textContent ?? ""), "恢复探索年份 199");
  assert.equal($(".dynasty-timeline__input").disabled, false, "时间轴解锁");
  assert.ok(!$(".exploration-drawer")?.classList.contains("is-open"), "恢复抽屉收起态");
  assert.equal(liveFootprintMarkers().length, 0, "清除足迹 marker");
  assert.equal(map().getSource("footprint-route"), undefined, "清除足迹线 source");
  assert.deepEqual(map().camera, { center: [111, 31], zoom: 5, bearing: 8, pitch: 15 }, "恢复探索相机");
  unmount();
});

// ═════════════ T19.7 诗页车票：年份与可信度同显（SPEC 0005 系年取值口径 / ADR 0002）═════════════
// 只把年份写进车票，等于把代表年伪装成史实——比留空更糟（SPEC 0005）。
// 三档口气必须能分辨：high「公元 727 年」/ medium「约 727 年」/ low「约 727 年（据作者活动期推定）」。
// 地点按同样精神：可信度 low 时写「大致」（ADR 0002 / GLOSSARY）。
// 期望值与入选诗都从真实产物现取，不写死年份、不写死条数。
test("T19.7 诗页车票：medium 写「约」，low 写「约 … （据作者活动期推定）」", async () => {
  const footprint = await getFootprintData();
  const searchIndex = buildSearchIndex(footprint.people);
  const person = footprint.peopleById.get("person_wang_an_shi");
  assert.ok(person, "真实产物含王安石");

  const stopOfCertainty = (certainty) => {
    for (const stop of person.stops) {
      const poem = footprint.poemsById.get(stop.poem_id);
      if (poem && Number.isInteger(poem.writing_year) && poem.year_certainty === certainty) {
        return { stop, poem };
      }
    }
    return null;
  };
  const medium = stopOfCertainty("medium");
  const low = stopOfCertainty("low");
  assert.ok(medium, "王安石名下有 medium 年份的站");
  assert.ok(low, "王安石名下有 low 年份的站");

  const { unmount } = await mountApp({ footprint, searchIndex });
  await pickPerson("王安石");
  await waitFor(() => $(".footprint-stops"), "跳站带渲染");
  await waitFor(() => liveFootprintMarkers().length === groupFootprintStopsByCity(person.stops).length, "城市路牌就绪");

  const stopRow = (stop) => document.querySelector(`.footprint-stop[data-stop-order="${stop.order}"]`);
  const poemPageId = (poemId) => '.footprint-poem[data-poem-id="' + poemId + '"]';
  const ticketText = () => $(".footprint-poem__ticket")?.textContent ?? "";

  // medium：通行系年里的主流说——写「约」，但不冒充代表年
  click(stopRow(medium.stop));
  await waitFor(() => $(poemPageId(medium.poem.poem_id)), "展示 medium 诗境");
  assert.match(ticketText(), new RegExp("约 " + medium.poem.writing_year + " 年"), "medium 落款写「约」");
  assert.doesNotMatch(ticketText(), /推定/, "medium 不是代表年，不写「推定」");
  assert.doesNotMatch(ticketText(), /公元/, "medium 不写成公元确年");

  // low：代表年——必须让读者看出这只是代表性年份
  click(stopRow(low.stop));
  await waitFor(() => $(poemPageId(low.poem.poem_id)), "展示 low 诗境");
  assert.match(ticketText(), new RegExp("约 " + low.poem.writing_year + " 年"), "low 落款写「约」");
  assert.match(ticketText(), /据作者活动期推定/, "low 必须标明是代表性年份");
  unmount();
});

test("T19.7 诗页车票：地点可信度 low 写「大致」，高信年份照写公元", async () => {
  const footprint = await getFootprintData();
  const searchIndex = buildSearchIndex(footprint.people);
  const person = footprint.peopleById.get("person_he_zhi_zhang");
  assert.ok(person, "真实产物含贺知章");

  const lowPlaceStop = person.stops.find((s) => s.place_certainty === "low" && s.poem_id);
  const highStop = person.stops.find(
    (s) => s.place_certainty !== "low" && s.connects !== false && s.poem_id,
  );
  assert.ok(lowPlaceStop, "贺知章名下有地点可信度 low 的站");
  assert.ok(highStop, "贺知章名下有高信站");

  const { unmount } = await mountApp({ footprint, searchIndex });
  await pickPerson("贺知章");
  await waitFor(() => $(".footprint-stops"), "跳站带渲染");
  await waitFor(() => liveFootprintMarkers().length === groupFootprintStopsByCity(person.stops).length, "城市路牌就绪");

  const stopRow = (stop) => document.querySelector(`.footprint-stop[data-stop-order="${stop.order}"]`);
  const poemPageId = (poemId) => '.footprint-poem[data-poem-id="' + poemId + '"]';
  const ticketText = () => $(".footprint-poem__ticket")?.textContent ?? "";

  click(stopRow(lowPlaceStop));
  await waitFor(() => $(poemPageId(lowPlaceStop.poem_id)), "展示低信地点诗境");
  assert.match(
    ticketText(),
    new RegExp("大致" + lowPlaceStop.place.name),
    "地点可信度 low 写「大致」，与人物页「写作地」的写法一致",
  );

  const highPoem = footprint.poemsById.get(highStop.poem_id);
  click(stopRow(highStop));
  await waitFor(() => $(poemPageId(highStop.poem_id)), "展示高信诗境");
  assert.match(ticketText(), new RegExp("公元 " + highPoem.writing_year + " 年"), "高信年份照写公元");
  assert.doesNotMatch(ticketText(), /约|大致/, "高信年份与地点不加「约」「大致」");
  unmount();
});

test("星槎联调：位于顶栏右侧弹性槽位（ADR 0019，不占时间轴宽度且非 fixed 压色带），展开手账显示真实故事与朝代并持久化切换进度", async () => {
  globalThis.window?.localStorage?.removeItem("history_map_voyage_v1");
  const { unmount } = await mountApp();

  const topbar = $(".atlas-topbar");
  const timeline = $(".dynasty-timeline");
  const raftButtons = [...document.querySelectorAll("button")].filter((b) =>
    b.textContent.includes("星槎"),
  );
  assert.equal(raftButtons.length, 1, "全页仅有一个星槎入口");
  const raftBtn = raftButtons[0];
  assert.ok(topbar.contains(raftBtn), "星槎位于顶栏 .atlas-topbar 弹性容器内");
  assert.ok(!timeline.contains(raftBtn), "星槎不再占据底部 .dynasty-timeline 宽度");
  assert.notEqual(raftBtn.style.position, "fixed", "星槎按钮不用 fixed 硬编码叠盖色带");

  click(raftBtn);
  const dialog = await waitFor(
    () => document.querySelector('[role="dialog"][aria-label*="乘槎手账"]'),
    "展开天河星图卷浮层",
  );
  assert.doesNotMatch(dialog.textContent, /未命名故事/, "手账无未命名故事回退");
  assert.doesNotMatch(dialog.textContent, /未知朝代/, "手账无未知朝代回退");
  assert.doesNotMatch(dialog.textContent, /建安四年/, "手账归并建安细分纪年为主朝代");
  assert.match(dialog.textContent, /项羽乌江自刎/, "显示真实故事标题");
  assert.match(dialog.textContent, /楚汉/, "显示归并后的主朝代里程");

  const xiangYuCard = [...dialog.querySelectorAll("button")].find((b) =>
    b.textContent.includes("项羽乌江自刎"),
  );
  assert.ok(xiangYuCard, "找到项羽乌江自刎卡片");
  click(xiangYuCard);
  await waitFor(() => /泊岸 1 · ★ 0/.test(raftBtn.textContent), "一次点击切为泊岸");
  click(xiangYuCard);
  await waitFor(() => /泊岸 0 · ★ 1/.test(raftBtn.textContent), "二次点击切为点亮星辰");

  const saved = JSON.parse(window.localStorage.getItem("history_map_voyage_v1") ?? "{}");
  assert.equal(saved.story_000_xiang_yu_wujiang, "lit", "按真实 story_id 写入 localStorage");
  window.localStorage.removeItem("history_map_voyage_v1");
  unmount();
});

test("星槎联调：诗文与典故分栏，诗卡点「读」进诗人足迹并打开诗页（ADR 0015）", async () => {
  globalThis.window?.localStorage?.removeItem("history_map_voyage_v1");
  const footprint = await getFootprintData();
  // 条数不写死：每批导入都会变。分母取真实产物。
  const poemCount = footprint.poemsById.size;
  const storyCount = (await realEntries()).length;
  const { unmount } = await mountApp({ footprint, searchIndex: buildSearchIndex(footprint.people) });

  const raftBtn = [...document.querySelectorAll("button")].find((b) =>
    b.textContent.includes("星槎"),
  );
  assert.ok(raftBtn, "有星槎入口");
  click(raftBtn);

  let dialog = await waitFor(
    () => document.querySelector('[role="dialog"][aria-label*="乘槎手账"]'),
    "展开天河星图卷浮层",
  );

  const buttons = () => [...dialog.querySelectorAll("button")];
  const formChip = (label) => buttons().find((b) => b.getAttribute("data-tag") === label && b.textContent.includes(label));
  const subjectChip = (label) => buttons().find((b) => b.getAttribute("data-tag") === label && b.textContent.includes(label));

  // 形式轴：两栏相加 = 条目总数（条数从真实产物取，见下）
  assert.ok(
    formChip("诗文").textContent.includes(`(${poemCount} · ★0)`),
    `形式轴的「诗文」命中全部 ${poemCount} 首诗，实际 ${formChip("诗文").textContent}`,
  );
  assert.ok(
    formChip("故事").textContent.includes(`(${storyCount} · ★0)`),
    `形式轴的「故事」命中 ${storyCount} 条故事，实际 ${formChip("故事").textContent}`,
  );
  // 主题轴只有四栏，典故不再是 chip
  for (const label of ["人物", "山河/都城", "器物/发明", "制度/战事"]) {
    assert.ok(subjectChip(label), `主题轴有「${label}」栏`);
  }
  assert.equal(
    buttons().filter((b) => b.getAttribute("data-tag") === "典故").length,
    0,
    "典故已降级为卡片徽章，不再占筛选栏",
  );

  // 筛形式「故事」：只剩故事卡
  click(formChip("故事"));
  await waitFor(
    () => buttons().some((b) => b.textContent.includes("谢道韫咏雪")),
    "故事栏出现谢道韫咏雪",
  );
  assert.ok(
    !buttons().some((b) => b.getAttribute("data-voyage-kind") === "poem"),
    "形式=故事时没有诗卡",
  );
  // 典故徽章挂在卡片上
  assert.ok(
    buttons().some((b) => b.textContent.includes("✽ 典故")),
    "典故故事卡带「✽ 典故」徽章",
  );

  // 回到形式「诗文」：诗卡出现，点卡体进诗页
  click(formChip("诗文"));
  const chunXiaoCard = await waitFor(
    () =>
      [...dialog.querySelectorAll('[data-voyage-kind="poem"]')].find((el) =>
        el.textContent.includes("春晓"),
      ),
    "形式=诗文时出现《春晓》",
  );
  const readButton = [...chunXiaoCard.querySelectorAll("button")].find((b) =>
    b.getAttribute("aria-label")?.startsWith("读"),
  );
  assert.ok(readButton, "诗卡有「读」按钮");
  click(readButton);

  await waitFor(
    () => document.querySelector('[data-poem-id="poem_chun_xiao_meng_haoran"]'),
    "点「读」后抽屉打开《春晓》诗页",
  );
  await waitFor(() => !document.querySelector('[aria-label*="乘槎手账"]'), "星槎浮层自动收起");

  window.localStorage.removeItem("history_map_voyage_v1");
  unmount();
});

test("星槎联调：零站诗人的诗也能读（无足迹线，SPEC 0005 T19.0）", async () => {
  globalThis.window?.localStorage?.removeItem("history_map_voyage_v1");
  const footprint = await getFootprintData();
  // 不绑死具体诗人：取任意一位「有诗、没有足迹线」的诗人，避免他日后补站就把测试弄红。
  const zeroStop = footprint.people.find(
    (person) => person.has_footprint === false && person.poem_ids.length > 0,
  );
  assert.ok(zeroStop, "库里应至少有一位零站诗人（SPEC 0005 的 B 档）");
  const zeroStopPoem = footprint.poemsById.get(zeroStop.poem_ids[0]);
  assert.ok(zeroStopPoem, "零站诗人的诗产物应存在");

  const { unmount } = await mountApp({ footprint, searchIndex: buildSearchIndex(footprint.people) });

  const raftBtn = [...document.querySelectorAll("button")].find((b) =>
    b.textContent.includes("星槎"),
  );
  click(raftBtn);
  const dialog = await waitFor(
    () => document.querySelector('[role="dialog"][aria-label*="乘槎手账"]'),
    "展开星槎",
  );

  const poemCard = await waitFor(
    () =>
      [...dialog.querySelectorAll('[data-voyage-kind="poem"]')].find((el) =>
        el.textContent.includes(zeroStopPoem.title),
      ),
    `诗文栏里出现《${zeroStopPoem.title}》`,
  );
  const readButton = [...poemCard.querySelectorAll("button")].find((b) =>
    b.getAttribute("aria-label")?.startsWith("读"),
  );
  assert.ok(readButton, "零站诗人的诗卡也有「读」按钮");
  click(readButton);

  await waitFor(
    () => document.querySelector(`[data-poem-id="${zeroStopPoem.poem_id}"]`),
    "没有足迹线的诗人，点「读」也能打开诗页",
  );
  const poem = document.querySelector(`[data-poem-id="${zeroStopPoem.poem_id}"]`);
  assert.ok(poem.textContent.includes(zeroStopPoem.lines[0]), "诗页显示正文首句");
  await waitFor(() => !document.querySelector('[aria-label*="乘槎手账"]'), "星槎自动收起");

  window.localStorage.removeItem("history_map_voyage_v1");
  unmount();
});

test("星槎联调：题材是「形式=诗文」下的第三行，与主题轴 AND 组合（SPEC 0005 T19.0b）", async () => {
  globalThis.window?.localStorage?.removeItem("history_map_voyage_v1");
  const footprint = await getFootprintData();
  const poems = [...footprint.poemsById.values()];
  // 期望值只从真实产物取，不写死条数：每批导入都会改数字（SPEC 0005）。
  const THEME_LABELS = ["山水", "送别", "思乡", "边塞", "咏物", "田园", "怀古", "讽喻", "羁旅", "节日", "哲理", "爱国"];
  const themesOf = (poem) =>
    (Array.isArray(poem.tags) ? poem.tags : []).filter((tag) => THEME_LABELS.includes(tag));
  const poemsWith = (...labels) =>
    poems.filter((poem) => labels.every((label) => themesOf(poem).includes(label)));
  const subjectPoems = poems.filter((poem) => (poem.tags ?? []).includes("人物"));

  assert.ok(poems.some((poem) => themesOf(poem).length > 0), "库里应有判出题材的诗");
  assert.ok(poems.some((poem) => themesOf(poem).length === 0), "也应允许判不清题材的诗（不强塞）");

  const { unmount } = await mountApp({ footprint, searchIndex: buildSearchIndex(footprint.people) });
  const raftBtn = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("星槎"));
  assert.ok(raftBtn, "有星槎入口");
  click(raftBtn);

  const dialog = await waitFor(
    () => document.querySelector('[role="dialog"][aria-label*="乘槎手账"]'),
    "展开乘槎手账",
  );
  const row = (key) => dialog.querySelector(`[data-filter-row="${key}"]`);
  const rowChip = (key, label) =>
    [...(row(key)?.querySelectorAll("button") ?? [])].find((b) => b.getAttribute("data-tag") === label);
  const poemCardIds = () =>
    [...dialog.querySelectorAll('[data-voyage-kind="poem"]')].map((el) => el.getAttribute("data-voyage-id"));
  const sorted = (ids) => [...ids].sort();

  // 1. 形式轴未选诗文时不显示题材行：题材挂在「诗文」这一格下面（ADR 0016 Amendment）
  assert.equal(row("theme"), null, "形式=全部时没有题材行");

  // 2. 形式=诗文：第三行出现，十二栏计数与真实产物一致
  click(rowChip("form", "诗文"));
  await waitFor(() => row("theme"), "形式=诗文时出现题材行");
  for (const label of THEME_LABELS) {
    const chip = rowChip("theme", label);
    assert.ok(chip, `题材行有「${label}」栏`);
    assert.ok(
      chip.textContent.includes(`(${poemsWith(label).length} · ★0)`),
      `题材「${label}」计数应等于产物里挂该题材的诗数，实际 ${chip.textContent}`,
    );
  }

  // 3. 选「送别」：命中产物里全部送别诗，题材为空的诗被排除
  click(rowChip("theme", "送别"));
  await waitFor(
    () => sorted(poemCardIds()).join() === sorted(poemsWith("送别").map((p) => p.poem_id)).join(),
    `送别筛出 ${poemsWith("送别").length} 首，实际 ${poemCardIds().length} 首`,
  );

  // 4. 叠加主题「人物」：三行 AND，只留既送别又挂人物的诗
  click(rowChip("subject", "人物"));
  await waitFor(
    () => sorted(poemCardIds()).join() === sorted(poemsWith("送别").filter((p) => subjectPoems.includes(p)).map((p) => p.poem_id)).join(),
    "题材 × 主题 AND 组合",
  );
  const andIds = poemCardIds();
  assert.ok(andIds.length > 0, "AND 组合仍有命中");
  assert.ok(andIds.length < poemsWith("送别").length, "AND 组合比单轴更窄");

  // 5. 切到形式=故事：题材行收起，题材筛选不再吞掉故事
  click(rowChip("form", "故事"));
  await waitFor(() => !row("theme"), "形式=故事时收起题材行");
  await waitFor(
    () => dialog.querySelectorAll('[data-voyage-kind="story"]').length > 0,
    "故事卡不被题材筛选吞掉",
  );

  // 6. 切回形式=诗文：题材行回来且回到「全部」，题材为空的诗照样在场
  click(rowChip("form", "诗文"));
  const themeRow = await waitFor(() => row("theme"), "题材行回到诗文形式下");
  const allChip = [...themeRow.querySelectorAll("button")].find((b) => b.textContent === "全部");
  assert.equal(allChip.getAttribute("aria-pressed"), "true", "换形式后题材轴归位到「全部」");
  const noThemePoem = poems.find((poem) => themesOf(poem).length === 0);
  assert.ok(
    poemCardIds().includes(noThemePoem.poem_id),
    `题材为空的《${noThemePoem.title}》在「全部」下照样在场`,
  );

  window.localStorage.removeItem("history_map_voyage_v1");
  unmount();
});

test("SPEC 0006 / T20.1 故事抽屉：底部渲染干净的「典出：《…》」（不重复包裹书名号），展开「给家长展开」呈现「正史与文学边界」，且仅有史料边界时亦渲染折叠区", async () => {
  const base = await realEntries();
  const src = base.find((e) => e.story.story_id === "story_010_xie_daoyun_yong_xue");
  const boundaryOnlyStory = JSON.parse(JSON.stringify(src.story));
  boundaryOnlyStory.story_id = "story_test_boundary_only";
  boundaryOnlyStory.panel.parent_prompt = [];
  boundaryOnlyStory.panel.source_boundary = ["测试史料边界：仅保留此项时折叠区仍须可见"];
  boundaryOnlyStory.event.result = null;
  boundaryOnlyStory.event.importance = null;
  boundaryOnlyStory.sources.bibliography = ["《世说新语·言语》", "《三国志》（含裴注）", "三国志（含裴注）", "晋书"];
  const boundaryOnlyEvent = {
    ...src.event,
    id: "event_test_boundary_only",
    result: null,
    importance: null,
    questions: [],
    sources: { ...src.event.sources, bibliography: ["《世说新语·言语》", "《三国志》（含裴注）", "三国志（含裴注）", "晋书"] },
  };

  const { unmount } = await mountApp({
    entries: [{ event: boundaryOnlyEvent, story: boundaryOnlyStory }, ...base],
  });
  await openDrawer();
  const inspectStory = async (storyId, fn) => {
    $(".exploration-story-catalog").open = true;
    await enterStory(storyId);
    try {
      const reader = $(".story-reader");
      await fn({
        reader,
        metaText: reader.querySelector(".story-reader__meta")?.textContent ?? "",
        classicText: reader.querySelector(".classic-list")?.textContent ?? "",
        details: reader.querySelector("details.parent-details"),
      });
    } finally {
      await exitStory();
    }
  };

  // 1) 真实故事：杨修绝妙好辞（归并后双篇名 + 双小节合并史料边界，无断裂参见尾巴）
  await inspectStory("story_015_yang_xiu_jue_miao_hao_ci", ({ reader, metaText, details }) => {
    assert.ok(reader.querySelector(".story-reader__meta"), "存在底部元数据区");
    assert.match(metaText, /典出：《后汉书·列女传》《世说新语·捷悟》/);
    assert.doesNotMatch(reader.textContent, /来源\s*\/\s*署名/);
    assert.doesNotMatch(reader.textContent, /女儿口述|家长讲述|\.md/);

    assert.ok(details, "存在「给家长展开」折叠区");
    assert.equal(details.open, false, "「给家长展开」默认收起，保持首屏极简");
    assert.match(details.querySelector("summary").textContent, /给家长展开/);
    details.open = true;
    const bodyText = details.querySelector(".parent-details__body").textContent;
    const resultIdx = bodyText.indexOf("历史结果");
    const importanceIdx = bodyText.indexOf("为什么重要");
    const boundaryIdx = bodyText.indexOf("正史与文学边界");
    assert.ok(resultIdx >= 0 && importanceIdx > resultIdx && boundaryIdx > importanceIdx, "正史与文学边界排在历史结果、为什么重要之后");
    assert.match(bodyText, /笔记小说 \+ 传说附会/);
    assert.match(bodyText, /曹娥碑/, "同页「史料边界」具体考据条目同步透传");
    assert.doesNotMatch(bodyText, /参见\s*正史与文学边界/, "不得泄露内部断裂 wiki 参见尾巴");
  });

  // 2) 真实故事：谢道韫咏雪（T20.2 对齐后门类落款《世说新语·言语》与点睛原句）
  await inspectStory("story_010_xie_daoyun_yong_xue", ({ metaText, classicText, details }) => {
    assert.match(metaText, /典出：《晋书》《世说新语·言语》/);
    assert.match(classicText, /未若柳絮因风起/);
    details.open = true;
    assert.match(details.textContent, /正史与文学边界/);
    assert.match(details.textContent, /谢太傅寒雪日内集/);
  });

  // 2b) 真实故事：曹植七步成诗（T20.2 对齐后单原典门类落款《世说新语·文学》、原典金句与四句/六句版本边界）
  await inspectStory("story_006_cao_zhi_qi_bu_cheng_shi", ({ metaText, classicText, details }) => {
    assert.match(metaText, /典出：《世说新语·文学》/);
    assert.doesNotMatch(metaText, /典出：《世说新语》$/);
    assert.match(classicText, /本自同根生，相煎何太急/);
    details.open = true;
    assert.match(details.textContent, /正史与文学边界/);
    assert.match(details.textContent, /四句与六句版本边界/);
  });

  // 3) 边界用例：词条已带《》（含带括注）不重复包，且仅有 source_boundary（无追问/结果/意义）时仍渲染折叠区
  await inspectStory("story_test_boundary_only", ({ metaText, details }) => {
    assert.match(metaText, /典出：《世说新语·言语》《三国志》（含裴注）《三国志》（含裴注）《晋书》/);
    assert.doesNotMatch(metaText, /《《|》》/, "已带书名号的词条不得重复包裹");
    assert.ok(details, "仅有 source_boundary 时仍须渲染 parent-details 折叠区");
    assert.match(details.textContent, /正史与文学边界/);
    assert.match(details.textContent, /测试史料边界：仅保留此项时折叠区仍须可见/);
  });

  unmount();
});

test("T21.1/ADR 0019 探索态滑入前403年以前（夏商周/春秋）且星槎置顶：清空政权叠加、保留大区底衬、显示轻提示与清晰时代概览，回到战国恢复快照", async () => {
  const { unmount } = await mountApp();

  // 星槎入口位于顶栏右侧，不再占据底部时间轴左侧空间（ADR 0019 方案 C）
  const topbar = $(".atlas-topbar");
  const timeline = $(".dynasty-timeline");
  assert.ok(topbar && [...topbar.querySelectorAll("button")].some((b) => b.textContent.includes("星槎")), "星槎按钮位于顶栏");
  assert.ok(timeline && ![...timeline.querySelectorAll("button")].some((b) => b.textContent.includes("星槎")), "时间轴内不再渲染星槎按钮");

  // 先进入战国（-403），确保政权层与标签存在
  await setExploreYear(-403);
  await waitFor(() => polityData()?.name === "s_zhanguo_a", "先停在战国 -403（s_zhanguo_a）");
  assert.ok(map().getLayer("polity-fill") && map().getLayer("polity-outline"), "战国存在政权填充与描边图层");
  const zhanguoLabels = globalThis.__ums.markers.filter((m) => !m.removed && m._el.classList?.contains("polity-label"));
  assert.ok(zhanguoLabels.length > 0, "战国存在政权标签");

  // 滑入夏商周（-2070）：点击最左侧朝代带
  const firstBand = document.querySelector(".dynasty-timeline__band");
  assert.ok(firstBand && firstBand.textContent.trim() === "夏商周", "最左侧朝代带为夏商周");
  assert.match(firstBand.getAttribute("title") ?? "", /夏商周/, "title 为夏商周");
  click(firstBand);
  await waitFor(() => /前2070/.test($(".dynasty-timeline__bubble")?.textContent ?? ""), "进入前2070");
  await waitFor(() => polityData() === null, "清空政权数据源");

  // 阶段步进按钮可向前步进到 -770（春秋），再从 -403 向后步进回 -770（春秋）
  const nextStageBtn = document.querySelector('[aria-label="下一阶段"]');
  const prevStageBtn = document.querySelector('[aria-label="上一阶段"]');
  assert.ok(nextStageBtn && prevStageBtn, "存在阶段步进按钮");
  click(nextStageBtn);
  await waitFor(() => /前770/.test($(".dynasty-timeline__bubble")?.textContent ?? ""), "阶段步进从前2070跳至春秋前770");
  await setExploreYear(-403);
  await waitFor(() => polityData()?.name === "s_zhanguo_a", "切至 -403 战国");
  click(prevStageBtn);
  await waitFor(() => /前770/.test($(".dynasty-timeline__bubble")?.textContent ?? ""), "阶段步进从前403退回春秋前770");
  click(firstBand);
  await waitFor(() => /前2070/.test($(".dynasty-timeline__bubble")?.textContent ?? ""), "切回前2070");

  assert.equal($(".dynasty-timeline__bubble").textContent.trim(), "前2070 · 夏商周");
  assert.equal(map().getLayer("polity-fill"), undefined, "polity-fill 已移除");
  assert.equal(map().getLayer("polity-outline"), undefined, "polity-outline 已移除");
  const staleLabels = globalThis.__ums.markers.filter((m) => !m.removed && m._el.classList?.contains("polity-label"));
  assert.equal(staleLabels.length, 0, "不得残留战国政权标签");
  assert.ok(map().getLayer("regions-fill"), "常驻大区水彩底衬仍在");

  const notice = $("[data-pre403-fallback]");
  assert.ok(notice, "显示无快照轻提示");
  assert.match(notice.textContent, /此时期暂无朝代疆域快照，以大区底衬示意/);

  // 展开 ⓘ 示意舆图时代概览：无 undefined、信息清晰
  click($(".exploration-phase-info-btn"));
  await waitFor(() => $("#exploration-phase-details"), "展开时代概览浮层");
  const detailsText = $("#exploration-phase-details").textContent;
  assert.match(detailsText, /夏商周/);
  assert.match(detailsText, /前2070/);
  assert.doesNotMatch(detailsText, /undefined/i);

  // 输入「前770」进入春秋：同样无政权残影、显示轻提示
  typeInto($(".dynasty-timeline__input"), "前770");
  await sleep(5);
  click($(".dynasty-timeline__go"));
  await waitFor(() => /前770/.test($(".dynasty-timeline__bubble")?.textContent ?? ""), "输入前770 进入春秋");
  assert.equal($(".dynasty-timeline__bubble").textContent.trim(), "前770 · 春秋");
  assert.equal(polityData(), null, "春秋时期无政权快照");
  assert.ok($("[data-pre403-fallback]"), "春秋时期显示无快照轻提示");

  // 切回战国 -403：恢复政权快照并隐藏轻提示
  await setExploreYear(-403);
  await waitFor(() => polityData()?.name === "s_zhanguo_a", "回到 -403 恢复战国快照");
  assert.equal($("[data-pre403-fallback]"), null, "有快照时期不显示无快照轻提示");

  // 滑杆拖动进入前403年以前（模拟 pointerdown 拖到轨道左端 5%）
  const track = $(".dynasty-timeline__track");
  track.getBoundingClientRect = () => ({ left: 0, width: 1000, top: 0, height: 34, right: 1000, bottom: 34 });
  track.dispatchEvent(new window.MouseEvent("pointerdown", { clientX: 50, bubbles: true, cancelable: true }));
  await waitFor(() => polityData() === null, "拖动滑杆进先秦区间清空政权快照");
  assert.match($(".dynasty-timeline__bubble").textContent, /前\d+/, "拖动滑杆停在先秦年份（不钳回战国）");
  assert.ok($("[data-pre403-fallback]"), "拖动滑杆进先秦显示轻提示");
  unmount();
});

test("T21.1 故事态进入前403年以前故事：清空政权叠加与手绘政权，保留大区底衬、地点标记与故事路线，显示轻提示", async () => {
  const base = await realEntries();
  const src = base.find((e) => e.story.story_id === "story_009_guan_ning_ge_xi");
  const pre403Story = {
    event: { ...src.event, id: "event_test_shanggu", title: "大禹治水（测试）", period: "夏" },
    story: {
      ...src.story,
      story_id: "story_test_dayu",
      timeline: { ...src.story.timeline, year: -2070, label: "大禹治水" },
      map_plan: { id: "map_plan_test_dayu", display_type: "route" },
      places: [
        { id: "place_jizhou", name: "冀州", map_label: "冀州", lng: 112.5, lat: 36.1, certainty: "medium" },
        { id: "place_longmen", name: "龙门", map_label: "龙门", lng: 110.6, lat: 35.6, certainty: "medium" },
      ],
      scene: {
        ...src.story.scene,
        overlay_boundary: null,
        geojson: {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: { kind: "route", color: "#8B5A2B" },
              geometry: { type: "LineString", coordinates: [[110.6, 35.6], [112.5, 36.1]] },
            },
          ],
        },
      },
    },
  };

  const { unmount } = await mountApp({ entries: [pre403Story, ...base] });
  await setExploreYear(-202);
  await waitFor(() => polityData()?.name === "s_xihan_a", "探索态停在 -202 西汉");
  await openDrawer();
  $(".exploration-story-catalog").open = true;
  await enterStory("story_test_dayu");

  await waitFor(() => /前2070/.test($(".dynasty-timeline__bubble")?.textContent ?? ""), "锁定显示故事年份前2070");
  await waitFor(() => map().getLayer("story-route-line"), "渲染故事路线");

  assert.equal(polityData(), null, "故事态前403年以前无政权快照（不残留西汉）");
  assert.equal(map().getLayer("polity-fill"), undefined, "无政权填充层");
  assert.equal(map().getLayer("polity-outline"), undefined, "无政权描边层");
  assert.equal(map().getLayer("story-historical-fill"), undefined, "无手绘政权多边形");
  assert.ok(map().getLayer("regions-fill"), "保留常驻八大区底衬");
  const placeMarkers = globalThis.__ums.markers.filter((m) => !m.removed && m._el.classList?.contains("map-marker"));
  assert.equal(placeMarkers.length, 2, "保留故事地点标记");
  assert.match($("[data-pre403-fallback]")?.textContent ?? "", /此时期暂无朝代疆域快照，以大区底衬示意/);

  await exitStory();
  await waitFor(() => polityData()?.name === "s_xihan_a", "退出故事恢复探索态 -202 西汉快照");
  unmount();
});

test("T21.3 故事抽屉打开《周亚夫治军》（-158）：渲染 7 行讲述脉络、史记·绛侯周勃世家落款、真实口述状态与史料边界", async () => {
  const { unmount } = await mountApp();
  await openDrawer();
  $(".exploration-story-catalog").open = true;
  await enterStory("story_035_zhou_ya_fu_zhi_jun");

  await waitFor(() => /前158/.test($(".dynasty-timeline__bubble")?.textContent ?? ""), "锁定前158 年");
  await waitFor(() => map().getLayer("story-route-line"), "渲染长安至细柳营路线");

  const reader = $(".story-reader");
  assert.equal(reader?.dataset?.storyId, "story_035_zhou_ya_fu_zhi_jun");
  assert.equal($(".story-reader__narration")?.dataset?.narrationStatus, "recorded");
  assert.match($(".story-reader__narration")?.textContent ?? "", /真实口述已记录/);

  const flowSteps = document.querySelectorAll(".narration-flow__step");
  assert.equal(flowSteps.length, 7, "渲染 7 行周亚夫治军讲述脉络");
  assert.match(reader?.textContent ?? "", /匈奴侵边/);
  assert.match(reader?.textContent ?? "", /军中闻将军令，不闻天子之诏/);
  assert.match(reader?.textContent ?? "", /典出：《史记·绛侯周勃世家》/);

  const details = $(".parent-details");
  assert.ok(details, "存在给家长展开折叠区");
  assert.match(details.textContent, /前 158/);
  assert.match(details.textContent, /前 154/);
  assert.match(details.textContent, /七国之乱/);

  await exitStory();

  // 星槎内 StoryVoyageCard 显式展示已录口述状态
  const raftBtn = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("星槎"));
  click(raftBtn);
  const zhouCard = await waitFor(
    () => document.querySelector('[data-voyage-id="story_035_zhou_ya_fu_zhi_jun"]'),
    "星槎内出现周亚夫治军故事卡",
  );
  assert.equal(zhouCard.getAttribute("data-narration-status"), "recorded");
  assert.match(zhouCard.textContent, /已录口述/);

  unmount();
});

