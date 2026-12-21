// 生产解析函数：从先秦历史事件表表格行构建与上游 milestones.geojson 100% 同构的 FeatureCollection。
//
// 设计原则：
// - 只接受无朝代疆域快照的先秦朝代带（sandai: -2070..-771，chunqiu: -770..-404）；
// - source_key 格式固定为 `<dynasty>:<year>:<正整数>` 且全局唯一；
// - 坐标须满足 73 <= lng <= 135、18 <= lat <= 54；两列均为空或「—」时输出 geometry: null；
// - 按 year 升序、source_key 升序稳定排序，不写入「考据备注」等内部列。

export const VALID_REVIEW_STATUSES = Object.freeze([
  "draft",
  "ai_generated",
  "human_reviewed",
]);

export function validatePre403Frontmatter(frontmatter) {
  const status = typeof frontmatter?.review_status === "string"
    ? frontmatter.review_status.trim()
    : "";
  if (!VALID_REVIEW_STATUSES.includes(status)) {
    throw new Error(
      `pre403-milestones 校验失败: 非法 review_status "${status}"（仅允许 ${VALID_REVIEW_STATUSES.join(" / ")}）`,
    );
  }
  return status;
}

export const PRE403_DYNASTY_RANGES = Object.freeze({
  sandai: Object.freeze({ from: -2070, to: -771 }),
  chunqiu: Object.freeze({ from: -770, to: -404 }),
});

export const PRE403_MILESTONE_HEADERS = Object.freeze([
  "dynasty",
  "年份",
  "source_key",
  "事件摘要",
  "headline_en",
  "古地名",
  "site_en",
  "lng",
  "lat",
  "考据备注",
]);

function isEmptyCoord(value) {
  return value === "" || value === "—";
}

function requireText(row, col, rowIndex, sourceKey) {
  const value = (row[col] ?? "").trim();
  if (!value) {
    throw new Error(
      `pre403-milestones 校验失败: 行 ${rowIndex + 1} (${sourceKey}) 「${col}」不能为空`,
    );
  }
  return value;
}

function parseCoordinatePair(lngRaw, latRaw, rowIndex, sourceKey) {
  const lngEmpty = isEmptyCoord(lngRaw);
  const latEmpty = isEmptyCoord(latRaw);
  if (lngEmpty && latEmpty) {
    return null;
  }
  if (lngEmpty || latEmpty) {
    throw new Error(
      `pre403-milestones 校验失败: 行 ${rowIndex + 1} (${sourceKey}) 经纬度必须成对填写或同时留空/填「—」`,
    );
  }
  const lng = Number(lngRaw);
  const lat = Number(latRaw);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
    throw new Error(
      `pre403-milestones 校验失败: 行 ${rowIndex + 1} (${sourceKey}) 经纬度非合法数字 (lng="${lngRaw}", lat="${latRaw}")`,
    );
  }
  if (lng < 73 || lng > 135 || lat < 18 || lat > 54) {
    throw new Error(
      `pre403-milestones 校验失败: 行 ${rowIndex + 1} (${sourceKey}) 坐标越界 (lng=${lng}, lat=${lat})，须满足 73<=lng<=135 且 18<=lat<=54`,
    );
  }
  return { type: "Point", coordinates: [lng, lat] };
}

/**
 * 从先秦历史事件表行构建 GeoJSON FeatureCollection。
 *
 * @param {Array<Record<string,string>>} rows
 * @returns {{ type: "FeatureCollection", features: Array<object> }}
 */
export function buildPre403MilestonesGeoJson(rows) {
  const input = Array.isArray(rows) ? rows : [];
  if (input.length === 0) {
    return { type: "FeatureCollection", features: [] };
  }

  const requiredColumns = PRE403_MILESTONE_HEADERS.filter((col) => col !== "考据备注");
  const sampleKeys = Object.keys(input[0]);
  for (const col of requiredColumns) {
    if (!sampleKeys.includes(col)) {
      throw new Error(`pre403-milestones 校验失败: 表格缺少必填列 "${col}"`);
    }
  }

  const seenSourceKeys = new Map();
  const features = input.map((row, index) => {
    const dynasty = (row["dynasty"] ?? "").trim();
    const range = PRE403_DYNASTY_RANGES[dynasty];
    if (!range) {
      throw new Error(
        `pre403-milestones 校验失败: 行 ${index + 1} 非法 dynasty "${dynasty}"（仅允许 sandai / chunqiu）`,
      );
    }

    const yearRaw = (row["年份"] ?? "").trim();
    const year = Number(yearRaw);
    if (!yearRaw || !Number.isInteger(year) || year === 0) {
      throw new Error(
        `pre403-milestones 校验失败: 行 ${index + 1} 年份非法 "${yearRaw}"（须为非零整数）`,
      );
    }
    if (year < range.from || year > range.to) {
      throw new Error(
        `pre403-milestones 校验失败: 行 ${index + 1} 年份 ${year} 超出 ${dynasty} 范围 [${range.from}, ${range.to}]`,
      );
    }

    const sourceKey = (row["source_key"] ?? "").trim();
    const keyPattern = new RegExp(`^${dynasty}:${year}:[1-9]\\d*$`);
    if (!sourceKey || !keyPattern.test(sourceKey)) {
      throw new Error(
        `pre403-milestones 校验失败: 行 ${index + 1} source_key 非法 "${sourceKey}"（须匹配 ${dynasty}:${year}:<正整数>）`,
      );
    }
    const prevRow = seenSourceKeys.get(sourceKey);
    if (prevRow !== undefined) {
      throw new Error(
        `pre403-milestones 校验失败: source_key "${sourceKey}" 重复（行 ${prevRow + 1} 与行 ${index + 1}）`,
      );
    }
    seenSourceKeys.set(sourceKey, index);

    const headline = requireText(row, "事件摘要", index, sourceKey);
    const headlineEn = requireText(row, "headline_en", index, sourceKey);
    const site = requireText(row, "古地名", index, sourceKey);
    const siteEn = requireText(row, "site_en", index, sourceKey);

    const geometry = parseCoordinatePair(
      (row["lng"] ?? "").trim(),
      (row["lat"] ?? "").trim(),
      index,
      sourceKey,
    );

    return {
      type: "Feature",
      geometry,
      properties: {
        dynasty,
        headline,
        headline_en: headlineEn,
        site,
        site_en: siteEn,
        source_key: sourceKey,
        year,
      },
    };
  });

  features.sort((a, b) => {
    if (a.properties.year !== b.properties.year) {
      return a.properties.year - b.properties.year;
    }
    return a.properties.source_key.localeCompare(b.properties.source_key);
  });

  return {
    type: "FeatureCollection",
    features,
  };
}
