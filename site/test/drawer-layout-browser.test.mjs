// 右侧「故事与事件」抽屉真实布局测试（真实 Chrome + 真实 MapLibre WebGL）。
//
// 隔离：esbuild 把真实 HistoryAtlasApp + globals.css 打包到系统临时目录（mkdtemp，
// 测试结束删除），用随机端口的 node http 静态服务提供页面与 site/public/data 只读文件；
// 不使用 next build/dev，不触碰 .next 或 3457 服务。CartoDB 底图请求被拦截以走
// 本站离线回退底图（确定性）。本机无 Chrome 时整组跳过并明确说明（不伪称通过）。
//
// 运行：cd site && node --import tsx --test test/drawer-layout-browser.test.mjs

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import { getChronicleData } from "../lib/history-data.js";

const SITE = fileURLToPath(new URL("..", import.meta.url));
const PUBLIC_DIR = join(SITE, "public");
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);
const CHROME = CHROME_CANDIDATES.find((p) => existsSync(p)) ?? null;
const SKIP = CHROME ? false : "本机未找到 Chrome，真实浏览器布局测试未运行（未验证，不视为通过）";

let workDir = null;
let server = null;
let baseUrl = null;
let browser = null;

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".geojson": "application/json" };

before(async () => {
  if (SKIP) return;
  workDir = mkdtempSync(join(tmpdir(), "hm-drawer-layout-"));
  const { entries } = await getChronicleData();
  writeFileSync(join(workDir, "entries.json"), JSON.stringify(entries));
  const entry = join(workDir, "entry.jsx");
  writeFileSync(entry, `
    import React from "react";
    import { createRoot } from "react-dom/client";
    import { HistoryAtlasApp } from ${JSON.stringify(join(SITE, "components/history-atlas-app.jsx"))};
    import entries from "./entries.json";
    // 仅测试探针：捕获真实 MapLibre 实例以读取相机（不改组件源码）
    import maplibregl from "maplibre-gl";
    window.__maps = [];
    const OrigMap = maplibregl.Map;
    maplibregl.Map = class extends OrigMap { constructor(o) { super(o); window.__maps.push(this); } };
    window.__cameraCalls = [];
    createRoot(document.getElementById("root")).render(React.createElement(HistoryAtlasApp, { entries, timeline: { milestones: [] } }));
  `);
  await build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    jsx: "automatic",
    outfile: join(workDir, "bundle.js"),
    nodePaths: [join(SITE, "node_modules")],
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "silent",
  });
  await build({
    entryPoints: [join(SITE, "app/globals.css")],
    bundle: true,
    outfile: join(workDir, "globals.css"),
    nodePaths: [join(SITE, "node_modules")],
    loader: { ".png": "dataurl", ".svg": "dataurl", ".woff": "dataurl", ".woff2": "dataurl" },
    logLevel: "silent",
  });
  writeFileSync(join(workDir, "index.html"), `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/globals.css"></head>
    <body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>`);

  server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    let file;
    if (path === "/") file = join(workDir, "index.html");
    else if (path === "/bundle.js" || path === "/globals.css") file = join(workDir, path.slice(1));
    else if (path.startsWith("/data/")) file = normalize(join(PUBLIC_DIR, path));
    if (!file || !file.startsWith(workDir) && !file.startsWith(PUBLIC_DIR) || !existsSync(file)) {
      res.writeHead(404); res.end(); return;
    }
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  baseUrl = `http://127.0.0.1:${server.address().port}/`;

  const puppeteer = (await import("puppeteer-core")).default;
  browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-first-run", "--no-default-browser-check"],
  });
});

after(async () => {
  try { await browser?.close(); } catch { /* noop */ }
  try { server?.close(); } catch { /* noop */ }
  if (workDir) rmSync(workDir, { recursive: true, force: true });
});

async function openPage(width, height) {
  const page = await browser.newPage(); // 每场景新标签（WebGL 上下文教训）
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setRequestInterception(true);
  page.on("request", (r) => (r.url().includes("cartocdn.com") ? r.abort() : r.continue()));
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".exploration-map-canvas canvas.maplibregl-canvas", { timeout: 20000 });
  await page.waitForFunction(() => {
    const c = document.querySelector(".exploration-map-canvas canvas.maplibregl-canvas");
    return c && c.width > 0 && c.height > 0;
  }, { timeout: 20000 });
  return { page, errors };
}

const rect = (page, sel) => page.$eval(sel, (el) => {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
});
const canvasInfo = (page) => page.$eval(".exploration-map-canvas canvas.maplibregl-canvas", (c) => {
  const r = c.getBoundingClientRect();
  const gl = c.getContext("webgl2") || c.getContext("webgl");
  return { w: r.width, h: r.height, pxW: c.width, pxH: c.height, webgl: Boolean(gl) };
});
async function clickSel(page, sel) {
  await page.$eval(sel, (el) => el.click());
  await new Promise((r) => setTimeout(r, 250));
}

for (const [vw, vh] of [[1440, 900], [2000, 1100]]) test(`桌面 ${vw}×${vh}：默认收起时地图占满舞台宽度，右侧只是紧凑入口（非整列/整高）；开合不改变画布尺寸`, { skip: SKIP }, async () => {
  const { page, errors } = await openPage(vw, vh);
  try {
    const stage = await rect(page, ".exploration-stage");
    const mapBox = await rect(page, ".exploration-stage__map");
    const drawer = await rect(page, ".exploration-drawer");
    const c0 = await canvasInfo(page);
    assert.ok(c0.webgl && c0.pxW > 0, "真实 WebGL 画布有效");
    assert.ok(mapBox.w >= stage.w - 2, `收起时地图宽 ${mapBox.w} 应占满舞台 ${stage.w}`);
    assert.ok(drawer.w <= 280, `收起入口宽 ${drawer.w} 应紧凑（≤280）`);
    assert.ok(drawer.h <= 80, `收起入口高 ${drawer.h} 应紧凑（≤80），不占整高`);
    assert.ok(drawer.right <= mapBox.right + 1 && drawer.y >= mapBox.y - 1, "入口位于地图右上角区域");
    const toggle = await rect(page, ".exploration-drawer__toggle");
    assert.ok(toggle.w >= 44 && toggle.h >= 44, "入口触控 ≥44px");

    await clickSel(page, ".exploration-drawer__toggle");
    const open = await rect(page, ".exploration-drawer");
    assert.ok(open.w >= 300 && open.w <= 440, `展开侧栏宽 ${open.w}`);
    assert.ok(open.h >= mapBox.h * 0.6, `展开侧栏高 ${open.h} 可阅读`);
    assert.equal((await page.$$(".exploration-drawer__tab")).length, 2, "展开显示历史故事/历史事件");
    const c1 = await canvasInfo(page);
    assert.deepEqual([c1.w, c1.h], [c0.w, c0.h], "展开不改变地图画布尺寸（相机不受 resize 影响）");
    assert.ok(mapBox.w - open.w >= mapBox.w * 0.5, "展开后地图仍有一半以上可见可操作");

    await clickSel(page, ".exploration-drawer__toggle");
    const closed = await rect(page, ".exploration-drawer");
    assert.ok(closed.w <= 280 && closed.h <= 80, "关闭后收回紧凑入口");
    const c2 = await canvasInfo(page);
    assert.deepEqual([c2.w, c2.h], [c0.w, c0.h], "关闭不改变画布尺寸");
    assert.deepEqual(errors, [], "无页面错误");
  } finally {
    await page.close();
  }
});

test("桌面故事模式：正文侧栏可读，地图左侧可见区可点击（未被全屏遮挡）；面板可收起", { skip: SKIP }, async () => {
  const { page, errors } = await openPage(1440, 900);
  try {
    await clickSel(page, ".exploration-drawer__toggle");
    await page.waitForSelector(".exploration-story-catalog");
    await page.$eval(".exploration-story-catalog", (d) => { d.open = true; });
    await clickSel(page, '[data-story-id="story_000_xiang_yu_wujiang"]');
    await page.waitForSelector(".story-reader", { timeout: 5000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const mapBox = await rect(page, ".exploration-stage__map");
    const drawer = await rect(page, ".exploration-drawer");
    const body = await rect(page, ".exploration-drawer__body");
    assert.ok(drawer.w >= 300 && body.h >= 200, `故事正文可读：侧栏 ${drawer.w}×${body.h}`);
    const hit = await page.evaluate((x, y) => {
      const chain = [];
      for (let el = document.elementFromPoint(x, y); el; el = el.parentElement) {
        chain.push(`${el.tagName}.${typeof el.className === "string" ? el.className : ""}`);
      }
      return chain.join(" < ");
    }, mapBox.x + mapBox.w * 0.3, Math.min(mapBox.y + 220, mapBox.bottom - 20));
    assert.match(hit, /exploration-map-canvas/, `地图可见区可直接交互（命中地图容器内元素），命中：${hit}`);
    assert.doesNotMatch(hit.split(" < ")[0], /exploration-drawer/, "未被侧栏遮挡");
    const scroll = await page.$eval(".exploration-drawer__body", (el) => el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY);
    assert.ok(scroll === "auto" || scroll === "scroll" || scroll === false, "正文区可滚动");
    await clickSel(page, ".exploration-drawer__toggle");
    const closed = await rect(page, ".exploration-drawer");
    assert.ok(closed.w <= 280 && closed.h <= 80, "故事态面板也可收起为紧凑入口");
    await clickSel(page, ".exploration-drawer__toggle");
    assert.ok(await page.$(".story-reader"), "再展开仍是故事正文（状态未误隐藏）");
    assert.deepEqual(errors, [], "无页面错误");
  } finally {
    await page.close();
  }
});

test("小屏 390×844：收起入口紧凑、地图占满宽；展开后列表可用且可关闭", { skip: SKIP }, async () => {
  const { page, errors } = await openPage(390, 844);
  try {
    const stage = await rect(page, ".exploration-stage");
    const mapBox = await rect(page, ".exploration-stage__map");
    const drawer = await rect(page, ".exploration-drawer");
    assert.ok(mapBox.w >= stage.w - 2, `小屏地图占满宽 ${mapBox.w}/${stage.w}`);
    assert.ok(drawer.h <= 80, `小屏收起入口高 ${drawer.h}`);
    assert.ok(mapBox.h >= 300, `小屏地图高度可用 ${mapBox.h}`);
    const docW = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(docW <= 390, `无横向溢出 ${docW}`);
    await clickSel(page, ".exploration-drawer__toggle");
    const open = await rect(page, ".exploration-drawer");
    assert.ok(open.w >= 300 && open.right <= 391, `小屏展开宽 ${open.w} 不越界`);
    assert.ok(await page.$(".exploration-drawer__tab"), "标签可见");
    await clickSel(page, ".exploration-drawer__toggle");
    assert.ok((await rect(page, ".exploration-drawer")).h <= 80, "可关闭");
    assert.deepEqual(errors, [], "无页面错误");
  } finally {
    await page.close();
  }
});

// ── 回归门：长故事正文不得撑高地图（用户反馈「地图跑到蒙古/俄罗斯」）────────
// 根因（真实 Chrome 实测）：正文撑高抽屉 → 撑高共享 grid 行 → 地图容器 655→1588px，
// MapLibre resize 保持 center，屏幕可见区中心纬度落到 ≈54°N。相机本身未动。
// 门槛：打开长故事 / 开合 / 退出期间，地图容器与画布高度不变（±2px），
// document.scrollHeight 不被正文拉长（±2px），可见地图中心经纬度与探索时相同
// （±0.05°），相机 center/zoom 不变；正文在侧栏内部滚动；无任何相机调用。
const LAYOUT_VIEWPORTS = [[1440, 900], [2000, 1100], [390, 844]];
const PX_TOL = 2;
const DEG_TOL = 0.05;

async function layoutSnap(page, label) {
  return page.evaluate((label) => {
    const m = window.__maps[0];
    const c = m.getCenter();
    const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const x = e.getBoundingClientRect(); return { x: x.x, y: x.y, w: x.width, h: x.height, bottom: x.bottom }; };
    const mapEl = document.querySelector(".exploration-stage__map").getBoundingClientRect();
    const vis = {
      top: Math.max(0, mapEl.top), bottom: Math.min(innerHeight, mapEl.bottom),
      left: Math.max(0, mapEl.left), right: Math.min(innerWidth, mapEl.right),
    };
    const cv = m.getCanvas().getBoundingClientRect();
    const vc = m.unproject([((vis.left + vis.right) / 2) - cv.left, ((vis.top + vis.bottom) / 2) - cv.top]);
    const body = document.querySelector(".exploration-drawer__body");
    return {
      label, maps: window.__maps.length, cameraCalls: window.__cameraCalls.slice(),
      center: [c.lng, c.lat], zoom: m.getZoom(),
      stage: r(".exploration-stage"), mapBox: r(".exploration-stage__map"),
      canvas: r(".exploration-map-canvas canvas.maplibregl-canvas"), drawer: r(".exploration-drawer"),
      timeline: r(".dynasty-timeline"),
      timelineParts: [...document.querySelectorAll(".dynasty-timeline > *, .dynasty-timeline__controls > *")].map((e) => `${e.className}:${Math.round(e.getBoundingClientRect().height)}`),
      docH: document.documentElement.scrollHeight, scrollY,
      visibleCenter: [vc.lng, vc.lat],
      body: body ? { clientH: body.clientHeight, scrollH: body.scrollHeight, overflowY: getComputedStyle(body).overflowY } : null,
    };
  }, label);
}

function assertSameView(a, b, ctx) {
  const fmt = (s) => JSON.stringify({ mapH: s.mapBox.h, canvasH: s.canvas.h, docH: s.docH, vc: s.visibleCenter.map((v) => +v.toFixed(3)), center: s.center.map((v) => +v.toFixed(3)), zoom: +s.zoom.toFixed(3) });
  const msg = `${ctx}: ${a.label} ${fmt(a)} → ${b.label} ${fmt(b)}`;
  assert.ok(Math.abs(a.mapBox.h - b.mapBox.h) <= PX_TOL, `地图容器高度不被撑高 ${msg}`);
  assert.ok(Math.abs(a.canvas.h - b.canvas.h) <= PX_TOL && Math.abs(a.canvas.w - b.canvas.w) <= PX_TOL, `画布尺寸不变 ${msg}`);
  assert.ok(Math.abs(a.docH - b.docH) <= PX_TOL, `document.scrollHeight 不被正文拉长 ${msg}`);
  assert.ok(Math.abs(a.visibleCenter[0] - b.visibleCenter[0]) <= DEG_TOL && Math.abs(a.visibleCenter[1] - b.visibleCenter[1]) <= DEG_TOL, `可见地图中心经纬度不变（±${DEG_TOL}°） ${msg}`);
  assert.ok(Math.abs(a.center[0] - b.center[0]) < 1e-6 && Math.abs(a.center[1] - b.center[1]) < 1e-6 && Math.abs(a.zoom - b.zoom) < 1e-6, `相机 center/zoom 不变 ${msg}`);
}

for (const [vw, vh] of LAYOUT_VIEWPORTS) {
  test(`回归门 ${vw}×${vh}：长故事正文不撑高地图，可见中心不偏移；正文内部滚动；开合 / 退出地图尺寸稳定`, { skip: SKIP }, async (t) => {
    const { page, errors } = await openPage(vw, vh);
    try {
      await page.waitForFunction(() => window.__maps?.length === 1 && window.__maps[0].loaded(), { timeout: 20000 });
      // 记录全部程序化相机调用（打开故事应为 0）
      await page.evaluate(() => {
        window.__cameraCalls = [];
        const m = window.__maps[0];
        for (const k of ["jumpTo", "flyTo", "easeTo", "fitBounds", "setCenter", "setZoom", "panTo", "zoomTo"]) {
          const orig = m[k].bind(m);
          m[k] = (...a) => { window.__cameraCalls.push(k); return orig(...a); };
        }
      });
      const explore = await layoutSnap(page, "explore");
      await clickSel(page, ".exploration-drawer__toggle");
      const drawerOpen = await layoutSnap(page, "drawer-open");
      await page.$eval(".exploration-story-catalog", (d) => { d.open = true; });
      await clickSel(page, '[data-story-id="story_000_xiang_yu_wujiang"]');
      await page.waitForSelector(".story-reader");
      await new Promise((r) => setTimeout(r, 1200));
      const story = await layoutSnap(page, "story-open");
      await clickSel(page, ".parent-details summary");
      const parentText = await page.$eval(".parent-details", (el) => ({ open: el.open, text: el.textContent }));
      const parentExpanded = await layoutSnap(page, "parent-details-open");
      await clickSel(page, ".exploration-drawer__toggle");
      const storyClosed = await layoutSnap(page, "story-panel-closed");
      await clickSel(page, ".exploration-drawer__toggle");
      const storyReopened = await layoutSnap(page, "story-panel-reopened");
      const calls = story.cameraCalls.length;
      await page.$eval(".exploration-drawer__body", (el) => { el.scrollTop = 400; });
      const scrolled = await page.$eval(".exploration-drawer__body", (el) => el.scrollTop);
      const exitBtn = await page.$(".story-reader__exit");
      await exitBtn.evaluate((b) => b.click());
      await new Promise((r) => setTimeout(r, 600));
      const exited = await layoutSnap(page, "exited");
      const evidence = [explore, drawerOpen, story, parentExpanded, storyClosed, storyReopened, exited].map((s) => ({
        label: s.label, mapH: Math.round(s.mapBox.h), canvasH: Math.round(s.canvas.h), docH: s.docH,
        drawerH: Math.round(s.drawer.h), timelineH: Math.round(s.timeline.h), timelineParts: s.timelineParts, visibleCenter: s.visibleCenter.map((v) => +v.toFixed(3)),
        center: s.center.map((v) => +v.toFixed(3)), zoom: +s.zoom.toFixed(3), body: s.body, cameraCalls: s.cameraCalls,
      }));
      t.diagnostic(JSON.stringify(evidence));
      console.log(`[layout-evidence ${vw}x${vh}]`, JSON.stringify(evidence));

      assertSameView(explore, drawerOpen, "开抽屉");
      assertSameView(explore, story, "打开长故事");
      assert.equal(parentText.open, true, "给家长展开已展开");
      assert.match(parentText.text, /正史与文学边界/, "展开可见正史与文学边界");
      assertSameView(explore, parentExpanded, "展开给家长展开（含正史与文学边界）");
      assertSameView(explore, storyClosed, "故事中收起面板");
      assertSameView(explore, storyReopened, "故事中重开面板");
      assert.equal(calls, 0, `打开故事 0 次相机调用，实际 ${story.cameraCalls}`);
      assert.ok(story.body && story.body.scrollH > story.body.clientH + 20, `长正文在侧栏内部溢出：${JSON.stringify(story.body)}`);
      assert.match(story.body.overflowY, /auto|scroll/, "正文区可滚动");
      assert.ok(story.drawer.bottom <= story.mapBox.bottom + PX_TOL, "侧栏不超出地图区域");
      assert.ok(scrolled > 0, `故事正文在侧栏内可实际滚动（scrollTop=${scrolled}）`);
      assert.equal(exited.maps, 1, "单一地图实例");
      assert.ok(Math.abs(exited.mapBox.h - explore.mapBox.h) <= PX_TOL && Math.abs(exited.docH - explore.docH) <= PX_TOL, "退出后尺寸恢复");
      assert.deepEqual(errors, [], "无页面错误");
    } finally {
      await page.close();
    }
  });
}

test("回归门 精密标尺（前477）：pre403 轻提示不纵向拉伸、示意舆图不压标尺、标尺基线无杂点且无横向溢出", async () => {
  const { page, errors } = await openPage(1440, 900);
  try {
    await clickSel(page, ".dynasty-timeline__mode-btn");
    await page.waitForSelector(".oldmaps-timeline__track");
    const box = await page.$eval(".oldmaps-timeline__track", (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    await page.mouse.click(box.x + box.w * 0.2, box.y + box.h / 2);
    await page.waitForSelector(".exploration-pre403-notice");

    const metrics = await page.evaluate(() => {
      const rect = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      };
      return {
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        pre403: rect(".exploration-pre403-notice"),
        phaseCard: rect(".exploration-phase-card"),
        ruler: rect(".oldmaps-timeline"),
        dotCount: document.querySelectorAll(".oldmaps-timeline__dot").length,
      };
    });

    assert.ok(metrics.pre403 && metrics.pre403.h <= 48, `pre403 轻提示不应被纵向拉伸：${JSON.stringify(metrics.pre403)}`);
    assert.ok(
      metrics.phaseCard && metrics.ruler && metrics.phaseCard.y + metrics.phaseCard.h <= metrics.ruler.y + 18,
      `示意舆图按钮应位于精密标尺上方：phaseCard=${JSON.stringify(metrics.phaseCard)}, ruler=${JSON.stringify(metrics.ruler)}`,
    );
    assert.equal(metrics.dotCount, 0, `精密标尺基线不应堆叠杂点：dotCount=${metrics.dotCount}`);
    assert.ok(metrics.scrollW <= metrics.innerW, `无横向溢出：scrollW=${metrics.scrollW}, innerW=${metrics.innerW}`);
    assert.deepEqual(errors, [], "无页面错误");
  } finally {
    await page.close();
  }
});
