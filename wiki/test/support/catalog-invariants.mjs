// 数据契约辅助：诗目与系年表 × 地点页 × 人物页 的跨页不变量。
// 只读源页文本，不碰导出器内部实现；供 test/*.test.mjs 复用。
//
// 调用方传入目录而不是写死仓库路径，fixture 用例才能把违例植进临时目录，
// 证明断言不是恒空的（见 poem-catalog-cross-page.test.mjs）。

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const CATALOG_SUFFIX = "-诗目与系年.md";

export function parseFrontmatter(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return {};
  const fields = {};
  for (const line of match[1].split("\n")) {
    const keyValue = line.match(/^([A-Za-z_]+):\s*(.*)$/);
    if (!keyValue) continue;
    const raw = keyValue[2].trim();
    if (raw.startsWith("[") && raw.endsWith("]")) {
      fields[keyValue[1]] = raw
        .slice(1, -1)
        .split(",")
        .map((item) => item.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean);
    } else {
      fields[keyValue[1]] = raw.replace(/^["']|["']$/g, "");
    }
  }
  return fields;
}

// 与导出器同一口径：诗目表是「## 诗目与系年」下唯一一张 8 列表。
export async function readCatalogRows(sourcesDir) {
  const rows = [];
  const names = (await readdir(sourcesDir)).filter((name) => name.endsWith(CATALOG_SUFFIX));
  for (const name of names) {
    const author = name.slice(0, -CATALOG_SUFFIX.length);
    const text = await readFile(path.join(sourcesDir, name), "utf8");
    const lines = text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("|"));
    if (lines.length < 3) continue;
    const header = lines[0]
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    for (const line of lines.slice(2)) {
      const cells = line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim());
      if (cells.length !== header.length) continue;
      rows.push({ ...Object.fromEntries(header.map((key, index) => [key, cells[index]])), author, file: name });
    }
  }
  return rows;
}

export async function readPlacePages(placesDir) {
  const places = new Map();
  const names = (await readdir(placesDir)).filter((name) => name.endsWith(".md"));
  for (const name of names) {
    const fields = parseFrontmatter(await readFile(path.join(placesDir, name), "utf8"));
    if (fields.type !== "place" || !fields.id) continue;
    places.set(fields.id, {
      name: fields.name ?? fields.title ?? "",
      modern_location: fields.modern_location ?? "",
      certainty: fields.certainty ?? "",
    });
  }
  return places;
}

// 人物页 `## 足迹` 的数据行（8 列），表头与分隔行跳过。
// 只做词法切分（与导出器同一张表），业务不变量留给各调用方。
export function parseFootprintStops(text) {
  const section = sectionBody(text, "足迹");
  if (!section) return [];
  const stops = [];
  for (const line of section
    .split("\n")
    .map((item) => item.trim())
    .filter((item) => item.startsWith("|"))) {
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length !== 8) continue;
    if (cells[0] === "年份" || /^:?-+:?$/.test(cells[0])) continue;
    stops.push(cells);
  }
  return stops;
}

// 人物页的 `## 足迹` 第 7 列（「诗」）即该站承担的诗；骨架站写「—」。
// 返回 Map(人物 name → { personId, poemIds })，键用 name 是因为诗目表以作者姓名开头。
export async function readPersonStopPoems(peopleDir) {
  const people = new Map();
  const names = (await readdir(peopleDir)).filter((name) => name.endsWith(".md"));
  for (const name of names) {
    const text = await readFile(path.join(peopleDir, name), "utf8");
    const fields = parseFrontmatter(text);
    if (fields.type !== "person" || !fields.id || !fields.name) continue;
    const poemIds = new Set();
    for (const cells of parseFootprintStops(text)) {
      if (cells[6] && cells[6] !== "—") poemIds.add(cells[6]);
    }
    people.set(fields.name, { personId: fields.id, poemIds });
  }
  return people;
}

export function sectionBody(text, heading) {
  const body = text.replace(/^---\n[\s\S]*?\n---\n?/, "");
  const sections = new Map();
  let current = "__intro__";
  let buffer = [];
  for (const line of body.split("\n")) {
    const match = line.match(/^##\s+(.+)$/);
    if (match) {
      sections.set(current, buffer.join("\n").trim());
      current = match[1].trim();
      buffer = [];
      continue;
    }
    if (line.startsWith("# ")) continue;
    buffer.push(line);
  }
  sections.set(current, buffer.join("\n").trim());
  return sections.get(heading);
}

// 一处「写作时地」是自由文本、place_id 是引用。产物 writing_place 由 place_id 决定，
// 所以地名与地点页不同名时，站点上显示的就是另一个地名（地图上还是同一个点）。
export function placeLabelProblems(rows, places) {
  const problems = [];
  for (const row of rows) {
    const placeId = row["place_id"];
    if (!placeId || placeId === "—") continue;
    const place = places.get(placeId);
    if (!place) {
      problems.push(`${row.file} / ${row["poem_id"]}：place_id「${placeId}」没有对应地点页`);
      continue;
    }
    const label = row["写作时地"] ?? "";
    if (!label.includes(place.name)) {
      problems.push(
        `${row.file} / ${row["poem_id"]}：写作时地写「${label}」，${placeId} 的地名却是「${place.name}」` +
          `（产物 writing_place.name 会取地点页的地名）`,
      );
    }
  }
  return problems;
}

export function footprintColumnProblems(rows, peopleByName) {
  const problems = [];
  const stopPoemsByPerson = new Map();

  for (const row of rows) {
    if (!row["poem_id"] || row["poem_id"] === "—") continue; // 骨架站行没有诗
    const person = peopleByName.get(row.author);
    if (!person) {
      problems.push(`${row.file} / ${row["poem_id"]}：作者「${row.author}」没有人物页，无法对足迹列`);
      continue;
    }
    const inStops = person.poemIds.has(row["poem_id"]);
    if (row["足迹"] === "进" && !inStops) {
      problems.push(
        `${row.file} / ${row["poem_id"]}：「足迹」写「进」，人物页「## 足迹」却没有引用这首诗的站`,
      );
    }
    if (row["足迹"] !== "进" && inStops) {
      problems.push(
        `${row.file} / ${row["poem_id"]}：「足迹」写「${row["足迹"]}」，人物页「## 足迹」却立了引用它的站`,
      );
    }
  }

  for (const [name, person] of peopleByName) {
    for (const poemId of person.poemIds) stopPoemsByPerson.set(poemId, name);
  }
  for (const [poemId, name] of stopPoemsByPerson) {
    const row = rows.find((item) => item["poem_id"] === poemId && item.author === name);
    if (!row) {
      problems.push(`${name} 的「## 足迹」引用了 ${poemId}，但诗目与系年表里没有这一行`);
      continue;
    }
    if (row["足迹"] !== "进") {
      problems.push(
        `${name} 的「## 足迹」立了 ${poemId} 的站，诗目表「足迹」却写「${row["足迹"]}」`,
      );
    }
  }
  return problems;
}
