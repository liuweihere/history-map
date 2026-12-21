/**
 * 诗页与足迹诚实格式化纯函数（ADR 0002 / SPEC 0005）。
 *
 * 供 ExplorationDrawer、FootprintJourneyPlayer 与舞台会话共享，
 * 避免兄弟组件交叉导入与重复实现。
 */

export function lookupPoem(poemsById, id) {
  if (!id) return null;
  if (poemsById instanceof Map) return poemsById.get(id) ?? null;
  return poemsById?.[id] ?? null;
}

/**
 * 诚实年龄计算（ADR 0002）：
 * 仅当生年确凿（无「约」字）且站点年份非 low 时换算年龄，绝不把代表年包装为确凿岁数。
 */
export function honestPoetAge(lifespan, year, certainty) {
  if (!Number.isInteger(year) || certainty === "low") return null;
  if (typeof lifespan !== "string") return null;
  const m = lifespan.trim().match(/^(\d{3,4})\s*[-—–]/);
  if (!m) return null;
  const birth = Number(m[1]);
  const age = year - birth;
  if (age < 0 || age > 95) return null;
  if (age === 0) return "出生";
  return `${certainty === "medium" ? "约 " : ""}${age} 岁`;
}

/**
 * 诚实系年口径（SPEC 0005 / T19.7）：
 * high「公元 727 年」/ medium「约 727 年」/ low「约 727 年（据作者活动期推定）」。
 */
export function honestPoemYearLabel(year, certainty) {
  if (!Number.isInteger(year)) return "年份待考";
  if (certainty === "low") return `约 ${year} 年（据作者活动期推定）`;
  if (certainty === "medium") return `约 ${year} 年`;
  return `公元 ${year} 年`;
}

/** 地点可信度 low 时写作地须标「大致」（ADR 0002 / GLOSSARY）。 */
export function honestPoemPlaceLabel(placeName, certainty) {
  if (!placeName) return "地点待考";
  return certainty === "low" ? `大致${placeName}` : placeName;
}
