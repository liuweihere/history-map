/**
 * 人物检索纯函数（spec 0001 §4.2 / §4.4）。
 *
 * 只匹配 `search_keys`（姓名 ∪ 字 ∪ 号 ∪ 别名，导出器已去重保序），
 * 不搜诗题、不搜诗句（决议 3）。`index` 为 `buildSearchIndex(people)` 的输出。
 */

/** 去首尾空白，不改大小写；非字符串一律视为空查询。 */
export function normalizeQuery(raw) {
  return typeof raw === "string" ? raw.trim() : "";
}

/**
 * 在人物检索索引里做子串匹配。
 *
 * - `query` 去首尾空白后为空 → `[]`（不显示下拉）；
 * - 不区分大小写（两边 `toLowerCase()`），但返回原对象、回显原文；
 * - 保持入参顺序，最多 8 条。
 *
 * @param {Array<{person_id:string,name:string,search_keys:string[]}>} index
 * @param {string} query
 * @returns {Array<object>}
 */
export function matchPeople(index, query) {
  const q = normalizeQuery(query);
  if (!q) return [];

  const needle = q.toLowerCase();
  const list = Array.isArray(index) ? index : [];
  const hits = [];

  for (const person of list) {
    const keys = Array.isArray(person?.search_keys) ? person.search_keys : [];
    const matched = keys.some(
      (key) => typeof key === "string" && key.toLowerCase().includes(needle),
    );
    if (!matched) continue;
    hits.push(person);
    if (hits.length >= 8) break;
  }

  return hits;
}
