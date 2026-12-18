// PLAN §7A 任务 2 · 统一地图舞台的故事地图参考加载（从 history-map-stage.jsx
// 迁移的审定校验 + 手绘回退语义，供单一常驻地图复用）。
//
// 优先级（§7A 产品契约 8）：
// 1. 有效 approved map_ref → index 与快照字节均经 manifest 校验后使用；
// 2. 无 map_ref → 按故事年份解析（resolveDynasty / resolvePhase）；
// 3. 有 map_ref 但 proposed / 理由或版本无效 / 快照缺失 / 请求或字节校验失败
//    → 明示待审或不可用，保留既有手绘回退（scene.overlay_boundary），
//    **不**静默按年份替换审定参考；
// 4. 超覆盖 / 未知年份 → 不钳制、不猜测，显示「这个年代暂无参考地图」。
//
// 竞态：每个 await 之后检查 signal 与 isCurrent()；过期续体抛 AbortError，
// 调用方静默丢弃，旧请求不写地图 / 状态。

import {
  JIANGSHAN_DATA_BASE,
  JIANGSHAN_INDEX_URL,
  JIANGSHAN_MIN_YEAR,
  resolveDynasty,
  resolvePhase,
  resolveStorySnapshotRef,
  snapshotUrlForPhase,
  snapshotUrlForRef,
  verifyBytesAgainstManifest,
  verifySnapshotBytes,
  decideMapRefLoad,
  mapRefStatusOnApprovedFailure,
  mapRefBadgeText,
  isByteVerificationAvailable,
} from "./jiangshan-data.js";
import { formatYear } from "./jiangshan-time.js";

export const JIANGSHAN_MANIFEST_URL = `${JIANGSHAN_DATA_BASE}/manifest.json`;

function abortError() {
  const err = new Error("story map reference superseded");
  err.name = "AbortError";
  return err;
}

function dynastyOfPhase(index, phase) {
  if (!index || !phase) return null;
  for (const d of index.dynasties ?? []) {
    if ((d.phases ?? []).includes(phase)) return d;
  }
  return null;
}

async function fetchHandDrawn(story, signal, guard) {
  const overlayId = story?.scene?.overlay_boundary ?? null;
  if (!overlayId) return null;
  try {
    const res = await fetch(`/data/historical/${overlayId}.geojson`, { signal });
    guard();
    if (!res.ok) return null;
    const data = await res.json();
    guard();
    return data;
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    return null;
  }
}

/**
 * 加载故事的地图参考。
 *
 * @param {object} story  故事 JSON
 * @param {{index:object|null, signal:AbortSignal, isCurrent:() => boolean}} opts
 * @returns {Promise<{kind:"approved"|"year"|"fallback"|"no_coverage"|"year_failed",
 *   snapshot:object|null, snapshotKey:string|null, phase:object|null,
 *   dynasty:object|null, status:object|null, handDrawn:object|null}>}
 *   过期 / 取消时 reject AbortError。
 */
export async function loadStoryMapReference(story, { index, signal, isCurrent = () => true }) {
  const guard = () => {
    if (signal?.aborted || !isCurrent()) throw abortError();
  };
  const result = {
    kind: "no_coverage", snapshot: null, snapshotKey: null, phase: null, dynasty: null,
    status: null, handDrawn: null,
  };
  const year = story?.timeline?.year;
  // 早于 -403 无朝代疆域快照覆盖，直接退回大区底衬，不加载快照或手绘政权色块（ADR 0018）。
  if (Number.isInteger(year) && year < JIANGSHAN_MIN_YEAR) {
    return result;
  }
  const mapRef = story?.map_plan?.map_ref;

  // ── 2/4：无 map_ref → 按故事年份解析；超覆盖不钳制 ─────────────────
  if (!mapRef || typeof mapRef !== "object") {
    const dynasty = resolveDynasty(index, year);
    const phase = resolvePhase(dynasty, year);
    if (!phase) return result;
    const url = snapshotUrlForPhase(phase);
    try {
      const res = await fetch(url, { signal });
      guard();
      if (!res.ok) throw new Error(`snapshot HTTP ${res.status}`);
      const snapshot = await res.json();
      guard();
      return {
        ...result, kind: "year", snapshot, phase, dynasty,
        snapshotKey: `story-year::${dynasty.key}::${phase.snapshot}::${phase.from}::${phase.to}`,
      };
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      return { ...result, kind: "year_failed", phase, dynasty, handDrawn: await fetchHandDrawn(story, signal, guard) };
    }
  }

  // ── 1/3：有 map_ref → 审定校验（index 与快照字节均校验）────────────
  const byteCheckAvailable = isByteVerificationAvailable();
  let verifiedIndex = null;
  let manifest = null;
  try {
    const [indexRes, manifestRes] = await Promise.all([
      fetch(JIANGSHAN_INDEX_URL, { signal }),
      fetch(JIANGSHAN_MANIFEST_URL, { signal }),
    ]);
    guard();
    manifest = manifestRes.ok ? await manifestRes.json() : null;
    guard();
    const buf = indexRes.ok ? await indexRes.arrayBuffer() : null;
    guard();
    if (buf && manifest) {
      if (byteCheckAvailable) {
        const ok = await verifyBytesAgainstManifest(buf, manifest, "index.json");
        guard();
        if (ok) verifiedIndex = JSON.parse(new TextDecoder().decode(buf));
      } else {
        // 字节校验不可用：仍解析以给出准确原因；approved 由 decideMapRefLoad 拦截
        verifiedIndex = JSON.parse(new TextDecoder().decode(buf));
      }
    }
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    verifiedIndex = null;
  }
  guard();

  const ref = verifiedIndex && manifest
    ? resolveStorySnapshotRef(verifiedIndex, manifest, story)
    : { kind: "none", reason: "data_load_failed", snapshot_id: mapRef.snapshot_id ?? null, rationale: null, phase: null };
  const plan = decideMapRefLoad(ref, { byteCheckAvailable });

  if (plan.shouldLoad) {
    try {
      const res = await fetch(snapshotUrlForRef(ref), { signal });
      guard();
      if (res.ok !== true) throw new Error(`snapshot HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      guard();
      const bytesOk = await verifySnapshotBytes(new Uint8Array(buf), manifest, ref.snapshot_id);
      guard();
      if (!bytesOk) throw new Error("snapshot byte integrity check failed");
      const snapshot = JSON.parse(new TextDecoder().decode(buf));
      return {
        ...result,
        kind: "approved",
        snapshot,
        snapshotKey: `story-ref::${ref.snapshot_id}`,
        phase: ref.phase,
        dynasty: dynastyOfPhase(verifiedIndex, ref.phase),
        status: { kind: "approved", snapshot_id: ref.snapshot_id, rationale: ref.rationale },
      };
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      const status = mapRefStatusOnApprovedFailure(ref, "snapshot_load_failed");
      return { ...result, kind: "fallback", status, handDrawn: await fetchHandDrawn(story, signal, guard) };
    }
  }

  const status = plan.statusOnSkip ?? {
    kind: ref.kind, snapshot_id: ref.snapshot_id, rationale: ref.rationale, reason: ref.reason,
  };
  return { ...result, kind: "fallback", status, handDrawn: await fetchHandDrawn(story, signal, guard) };
}

function approxRelation(phase, year) {
  if (!phase || !Number.isInteger(year)) return "示意近似";
  if (Number.isInteger(phase.to) && phase.to < year) return "早于故事年份的近似参考";
  if (Number.isInteger(phase.from) && phase.from > year) return "晚于故事年份的近似参考";
  return "示意近似";
}

/**
 * 故事地图参考的主界面一行说明（不显示内部 snapshot key）。
 * @returns {{tone:string, text:string}}
 */
export function storyMapStatusText(ref, year) {
  if (!ref) return { tone: "loading", text: "正在准备故事的参考地图…" };
  const span = ref.phase ? `${formatYear(ref.phase.from)}—${formatYear(ref.phase.to)}` : "";
  if (ref.kind === "approved") {
    return {
      tone: "approved",
      text: `审定参考地图：${ref.dynasty?.title ?? "参考阶段"}（${span}）· ${approxRelation(ref.phase, year)}`,
    };
  }
  if (ref.kind === "year") {
    return { tone: "year", text: `参考地图：按故事年份 · ${ref.dynasty?.title ?? ""}（${span}）· 示意近似` };
  }
  if (ref.kind === "no_coverage") {
    if (Number.isInteger(year) && year < JIANGSHAN_MIN_YEAR) {
      return { tone: "empty", text: "此时期暂无朝代疆域快照，以大区底衬示意" };
    }
    return { tone: "empty", text: "这个年代暂无参考地图" };
  }
  if (ref.kind === "year_failed") {
    return { tone: "fallback", text: "参考地图加载失败，暂不显示疆域（故事仍可阅读）" };
  }
  // fallback：proposed / 失效 / 失败
  if (ref.status?.kind === "proposed") {
    return { tone: "fallback", text: "参考地图待人工审定，暂显示手绘示意" };
  }
  const badge = mapRefBadgeText(ref.status);
  return {
    tone: "fallback",
    text: `审定参考地图暂不可用：${badge?.text ?? "回退手绘示意"}`,
  };
}
