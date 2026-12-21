/**
 * 「星槎」漫游进度与天河星宿标签聚合模块（ADR 0015）。
 *
 * 职责边界：
 * - 纯函数：状态流转、条目归一化、朝代/标签统计汇总。
 * - 副作用隔离：localStorage 读写通过可注入的 storage 参数与容错包装完成，
 *   在 SSR / 无 window / JSON 损坏 / 配额异常时均安全降级。
 *
 * 标签是一等数据：条目的星宿归属只读导出产物里的 `tags`，不在前端按标题
 * 关键词猜（ADR 0015）。条目有两类——**故事**（`{event, story}`）与**诗**
 * （`poem_*` 产物）。一条条目可以同时属于多个标签，所以标签计数会重叠，
 * 「全部」才是分母。
 */

export const VOYAGE_STORAGE_KEY = "history_map_voyage_v1";

export const VOYAGE_STATUSES = Object.freeze(["none", "docked", "lit"]);

const NEXT_STATUS_MAP = Object.freeze({
  none: "docked",
  docked: "lit",
  lit: "none",
});

/**
 * 星宿图谱的六个标签（ADR 0015：原「诗文/典故」拆成「诗文」与「典故」）。
 * `key` 只用于内部与图标映射；数据里存的是 `label`（导出产物 `tags` 的原文）。
 */
export const CONSTELLATION_TAGS = Object.freeze([
  Object.freeze({ key: "person", label: "人物" }),
  Object.freeze({ key: "geography", label: "山河/都城" }),
  Object.freeze({ key: "artifact", label: "器物/发明" }),
  Object.freeze({ key: "institution", label: "制度/战事" }),
  Object.freeze({ key: "literature", label: "诗文" }),
  Object.freeze({ key: "allusion", label: "典故" }),
]);

const TAG_KEY_BY_LABEL = new Map(CONSTELLATION_TAGS.map((tag) => [tag.label, tag.key]));

/**
 * 主题轴（ADR 0016）：条目「讲什么」——人、地方、器物、制度。
 * 「诗文」是**形式轴**（作品原文），由条目类型派生，不是主题；「典故」降级为
 * 卡片徽章，不再占筛选栏。
 */
export const SUBJECT_TAGS = Object.freeze([
  Object.freeze({ key: "person", label: "人物" }),
  Object.freeze({ key: "geography", label: "山河/都城" }),
  Object.freeze({ key: "artifact", label: "器物/发明" }),
  Object.freeze({ key: "institution", label: "制度/战事" }),
]);

/** 形式轴：由条目类型派生，不读标签。 */
export const FORM_TAGS = Object.freeze([
  Object.freeze({ key: "poem", label: "诗文" }),
  Object.freeze({ key: "story", label: "故事" }),
]);

/**
 * 题材轴（SPEC 0005 第二层标签，ADR 0016 Amendment）：只在「形式=诗文」这一格
 * 下面出现，**不是**第三条轴。题材可选——判不清的诗不写，所以：
 * - 空题材的诗不因题材行消失（选「全部」时它照样在场）；
 * - 只有选中某个题材时，它才被排除。
 * 故事不挂题材，题材桶只统计诗。
 */
export const THEME_TAGS = Object.freeze([
  Object.freeze({ key: "landscape", label: "山水" }),
  Object.freeze({ key: "farewell", label: "送别" }),
  Object.freeze({ key: "homesick", label: "思乡" }),
  Object.freeze({ key: "frontier", label: "边塞" }),
  Object.freeze({ key: "object", label: "咏物" }),
  Object.freeze({ key: "pastoral", label: "田园" }),
  Object.freeze({ key: "remembrance", label: "怀古" }),
  Object.freeze({ key: "satire", label: "讽喻" }),
  Object.freeze({ key: "travel", label: "羁旅" }),
  Object.freeze({ key: "festival", label: "节日" }),
  Object.freeze({ key: "philosophy", label: "哲理" }),
  Object.freeze({ key: "patriotic", label: "爱国" }),
]);

const THEME_KEY_BY_LABEL = new Map(THEME_TAGS.map((tag) => [tag.label, tag.key]));

const VALID_STATUS_SET = new Set(VOYAGE_STATUSES);

function resolveStorage(storage) {
  if (storage !== undefined) {
    return storage;
  }
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function nextVoyageStatus(status) {
  return NEXT_STATUS_MAP[status] ?? "docked";
}

export function loadVoyageProgress(storage) {
  const target = resolveStorage(storage);
  if (!target || typeof target.getItem !== "function") {
    return {};
  }
  try {
    const raw = target.getItem(VOYAGE_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const result = {};
    for (const [id, status] of Object.entries(parsed)) {
      if (VALID_STATUS_SET.has(status)) {
        result[id] = status;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveVoyageProgress(progress, storage) {
  const target = resolveStorage(storage);
  if (!target || typeof target.setItem !== "function") {
    return false;
  }
  try {
    const payload = progress && typeof progress === "object" && !Array.isArray(progress)
      ? progress
      : {};
    target.setItem(VOYAGE_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

// 长河里程保持细分朝代口径，与底部紧凑色带（ADR 0019）解耦，便于按具体朝代精确统计。
const MACRO_DYNASTY_SPANS = Object.freeze([
  Object.freeze({ key: "shanggu", label: "上古", from: -2697, to: -2071 }),
  Object.freeze({ key: "xia", label: "夏", from: -2070, to: -1601 }),
  Object.freeze({ key: "shang", label: "商", from: -1600, to: -1047 }),
  Object.freeze({ key: "xizhou", label: "西周", from: -1046, to: -771 }),
  Object.freeze({ key: "chunqiu", label: "春秋", from: -770, to: -404 }),
  Object.freeze({ key: "zhanguo", label: "战国", from: -403, to: -222 }),
  Object.freeze({ key: "qin", label: "秦", from: -221, to: -207 }),
  Object.freeze({ key: "chuhan", label: "楚汉", from: -206, to: -203 }),
  Object.freeze({ key: "xihan", label: "西汉", from: -202, to: 24 }),
  Object.freeze({ key: "donghan", label: "东汉", from: 25, to: 219 }),
  Object.freeze({ key: "sanguo", label: "三国", from: 220, to: 279 }),
  Object.freeze({ key: "xijin", label: "西晋", from: 280, to: 316 }),
  Object.freeze({ key: "dongjin", label: "东晋", from: 317, to: 419 }),
  Object.freeze({ key: "nanbei", label: "南北朝", from: 420, to: 580 }),
  Object.freeze({ key: "sui", label: "隋", from: 581, to: 617 }),
  Object.freeze({ key: "tang", label: "唐", from: 618, to: 906 }),
  Object.freeze({ key: "wudai", label: "五代十国", from: 907, to: 959 }),
  Object.freeze({ key: "beisong", label: "北宋", from: 960, to: 1126 }),
  Object.freeze({ key: "nansong", label: "南宋", from: 1127, to: 1278 }),
  Object.freeze({ key: "yuan", label: "元", from: 1279, to: 1367 }),
  Object.freeze({ key: "ming", label: "明", from: 1368, to: 1643 }),
  Object.freeze({ key: "qing", label: "清", from: 1644, to: 1911 }),
  Object.freeze({ key: "roc", label: "中华民国", from: 1912, to: 1948 }),
]);

function resolveMacroDynasty(year, rawPeriod) {
  const periodText = typeof rawPeriod === "string" ? rawPeriod.trim() : "";
  if (periodText.startsWith("楚汉")) {
    return { dynastyKey: "chuhan", dynastyLabel: "楚汉" };
  }
  if (Number.isInteger(year)) {
    const matched = MACRO_DYNASTY_SPANS.find((d) => year >= d.from && year <= d.to);
    if (matched) {
      return { dynastyKey: matched.key, dynastyLabel: matched.label };
    }
  }
  if (periodText) {
    const cleaned = periodText.replace(/[（(].*?[）)]/g, "").trim() || periodText;
    return { dynastyKey: cleaned, dynastyLabel: cleaned };
  }
  return null;
}

function isPoemEntry(entry) {
  return typeof entry?.poem_id === "string" && entry.poem_id.length > 0;
}

function readTags(entry) {
  const raw = isPoemEntry(entry) ? entry.tags : entry?.story?.tags ?? entry?.tags;
  const list = Array.isArray(raw) ? raw : [];
  const keys = [];
  for (const label of list) {
    const key = TAG_KEY_BY_LABEL.get(label);
    if (key && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

/**
 * 读题材标签——只读诗页上的（ADR 0016 Amendment：题材只允许出现在诗页）。
 * 题材与主题正交，所以单独一列，不并进 tags，否则题材行会污染主题轴的筛选。
 */
function readThemeKeys(entry) {
  if (!isPoemEntry(entry)) {
    return [];
  }
  const list = Array.isArray(entry.tags) ? entry.tags : [];
  const keys = [];
  for (const label of list) {
    const key = THEME_KEY_BY_LABEL.get(label);
    if (key && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

function readStoryYear(entry) {
  const year = entry?.story?.timeline?.year ?? entry?.event?.year ?? entry?.year;
  return Number.isInteger(year) ? year : null;
}

/**
 * 归一化一个条目（故事或诗），供星槎列表与统计使用。
 *
 * - 故事：`{ event, story }`，标题取 child_story.title，年份取 timeline.year；
 * - 诗：`poem_*` 产物，标题取 title，副标题取诗人名，年份取 writing_year
 *   （待考的诗歌没有年份，排序时排末尾）。
 * 两类的 id 分别是 story_id 与 poem_id，同一个 localStorage 里不会撞车。
 */
export function normalizeVoyageEntry(entry, index = 0) {
  const safeIndex = Number.isFinite(index) ? Math.abs(Math.trunc(index)) : 0;

  if (isPoemEntry(entry)) {
    const year = Number.isInteger(entry.writing_year) ? entry.writing_year : null;
    const dynasty = resolveMacroDynasty(year, entry.dynasty_label ?? null) ?? {
      dynastyKey: "unknown",
      dynastyLabel: "未知朝代",
    };
    return {
      id: entry.poem_id,
      kind: "poem",
      title: typeof entry.title === "string" && entry.title ? entry.title : "未命名诗",
      subtitle: entry.author_name ?? "",
      personId: entry.author_id ?? null,
      poemId: entry.poem_id,
      year,
      ...dynasty,
      tags: readTags(entry),
      themes: readThemeKeys(entry),
    };
  }

  const id =
    entry?.story?.story_id ??
    entry?.event?.id ??
    entry?.id ??
    entry?.storyId ??
    String(safeIndex);
  // 卡片用短标题（时间线上的故事名），完整副标题留给故事页；顺序与旧版一致。
  const title =
    entry?.story?.timeline?.label ??
    entry?.event?.title ??
    entry?.title ??
    entry?.story?.child_story?.title ??
    "未命名故事";
  const year = readStoryYear(entry);
  const rawPeriod = entry?.event?.period ?? entry?.story?.event?.period ?? null;
  const dynasty = resolveMacroDynasty(year, rawPeriod) ?? {
    dynastyKey: "unknown",
    dynastyLabel: "未知朝代",
  };

  return {
    id,
    kind: "story",
    title,
    subtitle: dynasty.dynastyLabel,
    personId: null,
    poemId: null,
    year,
    narrationStatus: entry?.story?.narration_status ?? entry?.narration_status ?? "unknown",
    ...dynasty,
    tags: readTags(entry),
    themes: [],
  };
}

function createBucket(key, label) {
  return {
    key,
    label,
    totalCount: 0,
    dockedCount: 0,
    litCount: 0,
    entries: [],
  };
}

function recordEntryInBucket(bucket, entry, status) {
  bucket.totalCount += 1;
  if (status === "docked") {
    bucket.dockedCount += 1;
  } else if (status === "lit") {
    bucket.litCount += 1;
  }
  bucket.entries.push(entry);
}

/**
 * 汇总漫游进度。
 *
 * `totalCount` 是条目总数（故事 + 诗），各标签桶的计数会重叠——一条典故可以
 * 同时属于「典故」与「人物」，所以标签计数之和大于总数是正常现象。
 */
export function summarizeVoyage(entries = [], progress = {}) {
  const safeEntries = Array.isArray(entries) ? entries : [];
  const safeProgress = progress && typeof progress === "object" ? progress : {};

  let litCount = 0;
  let dockedCount = 0;

  const dynastyMap = new Map();
  const subjectBuckets = SUBJECT_TAGS.map((tag) => createBucket(tag.key, tag.label));
  const bucketByKey = new Map(subjectBuckets.map((bucket) => [bucket.key, bucket]));
  const formBuckets = FORM_TAGS.map((tag) => createBucket(tag.key, tag.label));
  const formByKey = new Map(formBuckets.map((bucket) => [bucket.key, bucket]));
  const themeBuckets = THEME_TAGS.map((tag) => createBucket(tag.key, tag.label));
  const themeByKey = new Map(themeBuckets.map((bucket) => [bucket.key, bucket]));

  safeEntries.forEach((rawEntry, index) => {
    const normalized = normalizeVoyageEntry(rawEntry, index);
    const status = VALID_STATUS_SET.has(safeProgress[normalized.id])
      ? safeProgress[normalized.id]
      : "none";

    if (status === "lit") {
      litCount += 1;
    } else if (status === "docked") {
      dockedCount += 1;
    }

    if (!dynastyMap.has(normalized.dynastyKey)) {
      dynastyMap.set(
        normalized.dynastyKey,
        createBucket(normalized.dynastyKey, normalized.dynastyLabel),
      );
    }
    recordEntryInBucket(dynastyMap.get(normalized.dynastyKey), rawEntry, status);

    const formBucket = formByKey.get(normalized.kind);
    if (formBucket) recordEntryInBucket(formBucket, rawEntry, status);

    for (const tagKey of normalized.tags) {
      const bucket = bucketByKey.get(tagKey);
      if (bucket) recordEntryInBucket(bucket, rawEntry, status);
    }

    for (const themeKey of normalized.themes) {
      const bucket = themeByKey.get(themeKey);
      if (bucket) recordEntryInBucket(bucket, rawEntry, status);
    }
  });

  return {
    litCount,
    dockedCount,
    totalCount: safeEntries.length,
    dynasties: Array.from(dynastyMap.values()),
    subjects: subjectBuckets,
    forms: formBuckets,
    themes: themeBuckets,
  };
}
