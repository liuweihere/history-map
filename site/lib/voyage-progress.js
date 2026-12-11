/**
 * 「星槎」漫游进度与天河星宿主题聚合模块。
 *
 * 职责边界：
 * - 纯函数：状态流转、星宿主题推断、朝代/星宿统计汇总。
 * - 副作用隔离：localStorage 读写通过可注入的 storage 参数与容错包装完成，
 *   在 SSR / 无 window / JSON 损坏 / 配额异常时均安全降级。
 */

export const VOYAGE_STORAGE_KEY = "history_map_voyage_v1";

export const VOYAGE_STATUSES = Object.freeze(["none", "docked", "lit"]);

const NEXT_STATUS_MAP = Object.freeze({
  none: "docked",
  docked: "lit",
  lit: "none",
});

export const CONSTELLATION_THEMES = Object.freeze([
  Object.freeze({ key: "person", label: "人物" }),
  Object.freeze({ key: "geography", label: "山河/都城" }),
  Object.freeze({ key: "artifact", label: "器物/发明" }),
  Object.freeze({ key: "institution", label: "制度/战事" }),
  Object.freeze({ key: "literature", label: "诗文/典故" }),
]);

const THEME_KEYWORDS = Object.freeze({
  person: [
    "帝", "王", "公", "侯", "将", "相", "子", "圣", "太史", "孔子", "老子",
    "秦始皇", "汉武帝", "张骞", "司马迁", "诸葛亮", "李白", "杜甫", "苏轼",
    "人物", "英雄", "名臣", "诗人", "学者",
  ],
  geography: [
    "山", "河", "江", "海", "湖", "关", "城", "都", "京", "洛阳", "长安",
    "咸阳", "丝绸之路", "西域", "中原", "江南", "长城", "运河", "地理", "山河", "都城",
  ],
  artifact: [
    "器", "鼎", "钟", "剑", "车", "船", "纸", "印", "瓷", "丝", "茶", "药",
    "指南针", "火药", "活字", "青铜", "甲骨", "发明", "工艺", "器物", "科技",
  ],
  institution: [
    "制", "法", "律", "政", "朝", "战", "役", "伐", "盟", "变法", "科举",
    "郡县", "分封", "统一", "起义", "制度", "战事", "军事", "政治",
  ],
  literature: [
    "诗", "词", "赋", "文", "书", "经", "史", "典", "故", "成语", "寓言",
    "论语", "史记", "唐诗", "宋词", "诗文", "典故", "文学", "艺术",
  ],
});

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

function matchThemeByText(text) {
  if (!text) {
    return null;
  }
  for (const theme of CONSTELLATION_THEMES) {
    if (text.includes(theme.key) || text.includes(theme.label)) {
      return theme.key;
    }
    const keywords = THEME_KEYWORDS[theme.key] ?? [];
    if (keywords.some((kw) => text.includes(kw))) {
      return theme.key;
    }
  }
  return null;
}

function collectEntryTags(entry) {
  const direct = Array.isArray(entry?.tags) ? entry.tags : [];
  const yearTags = Array.isArray(entry?.story?.panel?.year_tags)
    ? entry.story.panel.year_tags
    : [];
  return [...direct, ...yearTags];
}

function extractEntryTitle(entry) {
  return (
    entry?.title ??
    entry?.event?.title ??
    entry?.story?.timeline?.label ??
    entry?.story?.child_story?.title ??
    "未命名故事"
  );
}

const MACRO_DYNASTY_SPANS = Object.freeze([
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

function extractEntryDynasty(entry) {
  if (entry?.dynastyLabel || entry?.dynastyKey || entry?.dynasty) {
    return {
      dynastyKey: entry?.dynastyKey ?? entry?.dynasty ?? entry?.dynastyLabel ?? "unknown",
      dynastyLabel: entry?.dynastyLabel ?? entry?.dynasty ?? entry?.dynastyKey ?? "未知朝代",
    };
  }
  const year =
    entry?.year ??
    entry?.story?.timeline?.year ??
    entry?.event?.year ??
    entry?.story?.event?.year ??
    null;
  const rawPeriod =
    entry?.event?.period ?? entry?.story?.event?.period ?? entry?.event?.era ?? null;
  const macro = resolveMacroDynasty(year, rawPeriod);
  if (macro) {
    return macro;
  }
  return { dynastyKey: "unknown", dynastyLabel: "未知朝代" };
}

export function inferConstellationTheme(entry, index = 0) {
  const tags = collectEntryTags(entry);
  for (const tag of tags) {
    const matched = matchThemeByText(String(tag ?? ""));
    if (matched) {
      return matched;
    }
  }

  const text = [
    entry?.title,
    entry?.summary,
    entry?.subtitle,
    entry?.event?.title,
    entry?.story?.child_story?.title,
    entry?.story?.timeline?.lesson,
    entry?.event?.result,
    entry?.event?.child_summary,
  ]
    .filter(Boolean)
    .join(" ");
  const matchedByText = matchThemeByText(text);
  if (matchedByText) {
    return matchedByText;
  }

  const safeIndex = Number.isFinite(index) ? Math.abs(Math.trunc(index)) : 0;
  return CONSTELLATION_THEMES[safeIndex % CONSTELLATION_THEMES.length].key;
}

export function normalizeVoyageEntry(entry, index = 0) {
  const id =
    entry?.id ??
    entry?.storyId ??
    entry?.story?.story_id ??
    entry?.event?.id ??
    String(index);
  const title = extractEntryTitle(entry);
  const { dynastyKey, dynastyLabel } = extractEntryDynasty(entry);
  const theme = inferConstellationTheme(entry, index);
  return {
    id,
    title,
    dynasty: dynastyLabel,
    dynastyKey,
    dynastyLabel,
    theme,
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

export function summarizeVoyage(entries = [], progress = {}) {
  const safeEntries = Array.isArray(entries) ? entries : [];
  const safeProgress = progress && typeof progress === "object" ? progress : {};

  let litCount = 0;
  let dockedCount = 0;

  const dynastyMap = new Map();
  const themeBuckets = CONSTELLATION_THEMES.map((t) => createBucket(t.key, t.label));
  const themeMap = new Map(themeBuckets.map((b) => [b.key, b]));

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
    recordEntryInBucket(themeMap.get(normalized.theme), rawEntry, status);
  });

  return {
    litCount,
    dockedCount,
    totalCount: safeEntries.length,
    dynasties: Array.from(dynastyMap.values()),
    themes: themeBuckets,
  };
}
