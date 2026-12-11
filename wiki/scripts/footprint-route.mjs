// 足迹连线分段算法（spec 0001 §3.3）—— 唯一实现。
//
// 输入：已按年份升序的 stops，每项 { year, connects, lng, lat }。
// 规则：
//   1. 只连 connects === true 的站；
//   2. 相邻两站之间在「全年序列」里若夹着任意 connects === false 的站，
//      该段为 dashed（这一段之间还有诗，但写作年份不可考），否则 solid；
//   3. 同类 segment 合并为一条 MultiLineString（最多 2 个 feature，solid 在前）；
//   4. connected 站少于 2 → features 为空；
//   5. 坐标顺序固定 [lng, lat]；只输出 LineString / MultiLineString，禁止 Polygon。
//
// 纯函数：不读文件、不写文件、不改入参。

/**
 * @param {Array<{ year: number, connects: boolean, lng: number, lat: number }>} stops
 * @returns {{ type: "FeatureCollection", features: Array<object> }}
 */
export function buildFootprintRoute(stops) {
  const empty = { type: "FeatureCollection", features: [] };
  if (!Array.isArray(stops) || stops.length < 2) return empty;

  const connectedCount = stops.filter((stop) => stop.connects).length;
  if (connectedCount < 2) return empty;

  // 按 segment 收集连续折线：连续同段的相邻站共享端点，合并为一条 line part。
  /** @type {{ segment: "solid" | "dashed", lines: number[][][] }} */
  const groups = { solid: { segment: "solid", lines: [] }, dashed: { segment: "dashed", lines: [] } };
  let activeLine = null;
  let activeSegment = null;
  let previousConnectedIndex = -1;

  for (let index = 0; index < stops.length; index += 1) {
    const stop = stops[index];
    if (!stop.connects) continue;

    if (previousConnectedIndex >= 0) {
      const previous = stops[previousConnectedIndex];
      const hasExcludedStopBetween = stops
        .slice(previousConnectedIndex + 1, index)
        .some((inner) => !inner.connects);
      const segment = hasExcludedStopBetween ? "dashed" : "solid";
      const from = [previous.lng, previous.lat];
      const to = [stop.lng, stop.lat];

      if (segment !== activeSegment) {
        activeLine = [from, to];
        groups[segment].lines.push(activeLine);
        activeSegment = segment;
      } else {
        activeLine.push(to);
      }
    }

    previousConnectedIndex = index;
  }

  const features = ["solid", "dashed"]
    .filter((segment) => groups[segment].lines.length > 0)
    .map((segment) => ({
      type: "Feature",
      properties: { segment },
      geometry: {
        type: "MultiLineString",
        coordinates: groups[segment].lines,
      },
    }));

  return { type: "FeatureCollection", features };
}
