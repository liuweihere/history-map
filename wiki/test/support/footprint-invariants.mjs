// 数据契约辅助：人物页 `## 足迹` 自身的结构不变量（SPEC 0005 / T19.9）。
// 只读源页文本，不碰导出器；调用方传入目录，fixture 才能把违例植进临时目录，
// 证明断言不是恒空的（见 footprint-stops-contract.test.mjs）。
//
// 三件事导出层都看不全，必须在这里拦：
//   1. 年份升序/不重复只在**导出时**才报错，源页写错时本地单测不会红；
//   2. 相邻两站同 place_id（ADR 0014）导出器刻意不校验（ADR 0014 Consequences），
//      只能靠数据侧契约拦——同坐标会叠成一点并产出零长度折线；
//   3. 站点与诗目表的年份/地点只有单向检查，反向与骨架站不计。

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import { parseFootprintStops, parseFrontmatter } from "./catalog-invariants.mjs";

const CERTAINTIES = new Set(["high", "medium", "low"]);
const SKELETON_LIMIT = 3; // ADR 0005：每位人物一到三站

// 返回 Map(人物 name → { personId, poemIds, hasSection, stops, file })。
// 站点只取「## 足迹」下唯一那张 8 列表的数据行（表头与分隔行跳过）。
export async function readPersonFootprints(peopleDir) {
  const people = new Map();
  const names = (await readdir(peopleDir)).filter((name) => name.endsWith(".md"));
  for (const file of names) {
    const text = await readFile(path.join(peopleDir, file), "utf8");
    const fields = parseFrontmatter(text);
    if (fields.type !== "person" || !fields.id || !fields.name) continue;
    const stops = parseFootprintStops(text).map((cells) => ({
      year: cells[0],
      yearCertainty: cells[1],
      place: cells[2],
      placeId: cells[3],
      placeCertainty: cells[4],
      kind: cells[5],
      poemId: cells[6],
      line: cells[7],
    }));
    people.set(fields.name, {
      personId: fields.id,
      poemIds: Array.isArray(fields.poem_ids) ? fields.poem_ids : [],
      hasSection: /^##\s+足迹\s*$/m.test(text),
      stops,
      file,
    });
  }
  return people;
}

// 年份必须能写成整数，且严格升序、不重复（ADR 0011）。
export function yearOrderProblems(person) {
  const problems = [];
  let previousYear = null;
  person.stops.forEach((stop, index) => {
    const where = `${person.file}「## 足迹」第 ${index + 1} 站（${stop.placeId || "?"}）`;
    if (!/^-?\d+$/.test(stop.year)) {
      problems.push(`${where}：年份必须是整数，实际「${stop.year}」`);
      return;
    }
    const year = Number(stop.year);
    if (previousYear !== null && year <= previousYear) {
      problems.push(
        `${where}：年份必须严格升序且不重复，${year} 不大于上一站 ${previousYear}（ADR 0011）`,
      );
    }
    previousYear = year;
  });
  return problems;
}

// 相邻两行不得指向同一个 place_id（ADR 0014：同一次停留只立一站）。
export function adjacentPlaceProblems(person) {
  const problems = [];
  for (let index = 1; index < person.stops.length; index += 1) {
    const previous = person.stops[index - 1];
    const current = person.stops[index];
    if (previous.placeId && previous.placeId === current.placeId) {
      problems.push(
        `${person.file}「## 足迹」第 ${index}、${index + 1} 站同为 ${current.placeId}` +
          `（${previous.year}/${current.year} 年）——相邻两站不得是同一地点（ADR 0014）`,
      );
    }
  }
  return problems;
}

// 站点字段自洽：类型与「诗」列、可信度闭集、place_id 非空、骨架站上限。
export function stopShapeProblems(person) {
  const problems = [];
  let skeletonCount = 0;

  person.stops.forEach((stop, index) => {
    const where = `${person.file}「## 足迹」第 ${index + 1} 站（${stop.year} ${stop.placeId || "?"}）`;

    if (!CERTAINTIES.has(stop.yearCertainty)) {
      problems.push(`${where}：年份可信度只能是 high/medium/low，实际「${stop.yearCertainty}」`);
    }
    if (!CERTAINTIES.has(stop.placeCertainty)) {
      problems.push(`${where}：地点可信度只能是 high/medium/low，实际「${stop.placeCertainty}」`);
    }

    if (stop.kind === "骨架站") {
      skeletonCount += 1;
      if (stop.poemId !== "—") {
        problems.push(`${where}：骨架站的「诗」列必须写「—」，实际「${stop.poemId}」`);
      }
    } else if (stop.kind === "诗文站") {
      if (!stop.poemId || stop.poemId === "—") {
        problems.push(`${where}：诗文站必须引用一首诗，实际「${stop.poemId}」`);
      } else if (!person.poemIds.includes(stop.poemId)) {
        problems.push(`${where}：诗「${stop.poemId}」未出现在本页 poem_ids 里`);
      }
    } else {
      problems.push(`${where}：类型只能是 诗文站 / 骨架站，实际「${stop.kind}」`);
    }

    if (!stop.placeId) {
      problems.push(`${where}：place_id 不能为空`);
    }
  });

  if (skeletonCount > SKELETON_LIMIT) {
    problems.push(
      `${person.file}：骨架站 ${skeletonCount} 个，超过 ADR 0005 的上限 ${SKELETON_LIMIT}`,
    );
  }
  return problems;
}

// 人物页站点 ↔ 诗目与系年表「足迹」列的双向对齐：
// 站点诗的年份与 place_id 必须与诗目表逐字一致；诗目表标「进」的行必须真有站点。
export function catalogStopProblems(rows, peopleByName) {
  const problems = [];
  const poemRowByAuthorAndId = new Map();
  for (const row of rows) {
    if (!row.poem_id || row.poem_id === "—") continue;
    poemRowByAuthorAndId.set(`${row.author}\u0000${row.poem_id}`, row);
  }

  for (const [name, person] of peopleByName) {
    for (const stop of person.stops) {
      if (stop.kind !== "诗文站") continue;
      const row = poemRowByAuthorAndId.get(`${name}\u0000${stop.poemId}`);
      if (!row) {
        problems.push(
          `${person.file}：站点诗「${stop.poemId}」在 ${name}-诗目与系年.md 里没有对应行`,
        );
        continue;
      }
      if (row["足迹"] !== "进") {
        problems.push(
          `${person.file}：立了「${stop.poemId}」的站，诗目表「足迹」却写「${row["足迹"]}」`,
        );
      }
      if (row["年份"] !== stop.year) {
        problems.push(
          `${person.file}：站点「${stop.poemId}」写 ${stop.year} 年，诗目表写「${row["年份"]}」——两表各说各话`,
        );
      }
      if (row["place_id"] !== stop.placeId) {
        problems.push(
          `${person.file}：站点「${stop.poemId}」写 ${stop.placeId}，诗目表写「${row["place_id"]}」`,
        );
      }
    }
  }

  for (const row of rows) {
    if (row["足迹"] !== "进" || !row.poem_id || row.poem_id === "—") continue;
    const person = peopleByName.get(row.author);
    if (!person) {
      problems.push(`${row.file} / ${row.poem_id}：作者「${row.author}」没有人物页，无法对足迹列`);
      continue;
    }
    if (!person.stops.some((stop) => stop.poemId === row.poem_id)) {
      problems.push(
        `${row.file} / ${row.poem_id}：诗目表标「进」，人物页「## 足迹」却没有引用这首诗的站`,
      );
    }
  }
  return problems;
}

// ---- T19.9b：A 档收口名单（SPEC 0005「诗人分档」） --------------------------
// 分档是逐人考订的裁定，名单本身是内容；站数门槛才是可写死的数字。
// 三个函数都只读已解析的人物页 Map，fixture 才能把违例植进临时目录。

// 名单要求有足迹：缺「## 足迹」或站数少于门槛都算未收口。
export function missingFootprintProblems(people, names, minStops) {
  const problems = [];
  for (const name of names) {
    const person = people.get(name);
    if (!person) {
      problems.push(`找不到人物页：${name}`);
      continue;
    }
    if (!person.hasSection) {
      problems.push(`${person.file}：A 档名单要求建足迹，却没有「## 足迹」`);
      continue;
    }
    if (person.stops.length < minStops) {
      problems.push(
        `${person.file}：A 档名单要求至少 ${minStops} 站，实际 ${person.stops.length} 站`,
      );
    }
  }
  return problems;
}

// 名单裁为 B 档：不得有足迹（有站就会出现一个孤点，ADR 0004 的反面）。
export function unexpectedFootprintProblems(people, names) {
  const problems = [];
  for (const name of names) {
    const person = people.get(name);
    if (!person) {
      problems.push(`找不到人物页：${name}`);
      continue;
    }
    if (person.hasSection || person.stops.length > 0) {
      problems.push(
        `${person.file}：名单裁定不建足迹，却有 ${person.stops.length} 站（一个点不构成一条线）`,
      );
    }
  }
  return problems;
}

// 诗数 1 一律不建：一位诗人名下只有一首诗时，足迹只会是一个孤点。
export function singlePoemFootprintProblems(people) {
  const problems = [];
  for (const [name, person] of people) {
    if (person.poemIds.length === 1 && (person.hasSection || person.stops.length > 0)) {
      problems.push(
        `${person.file}（${name}）：只有 1 首诗却有 ${person.stops.length} 站足迹——一个点不构成一条线`,
      );
    }
  }
  return problems;
}
// 站点「地点可信度」与地点页 certainty 同口径（ADR 0002）：站点可以比地点页更保守
// （地点页 high、这一站只能到「大致」），但不得比地点页更笃定——9a 就在这条上漂移过
// （蒲州页 medium，站点却写 high），地图与抽屉都会把近似坐标说成确址。
const CERTAINTY_ORDER = new Map([["low", 0], ["medium", 1], ["high", 2]]);

export function placeCertaintyProblems(people, placeCertaintyById) {
  const problems = [];
  for (const person of people.values()) {
    for (const stop of person.stops) {
      const placeCertainty = placeCertaintyById.get(stop.placeId);
      if (!placeCertainty) {
        problems.push(
          `${person.file}：站点 ${stop.year} 引用的 ${stop.placeId} 没有地点页（或地点页缺 certainty）`,
        );
        continue;
      }
      const stopRank = CERTAINTY_ORDER.get(stop.placeCertainty);
      const placeRank = CERTAINTY_ORDER.get(placeCertainty);
      if (stopRank === undefined || placeRank === undefined) continue; // 闭集由 stopShapeProblems 管
      if (stopRank > placeRank) {
        problems.push(
          `${person.file}：站点 ${stop.year} ${stop.placeId} 的地点可信度写「${stop.placeCertainty}」，` +
            `地点页却是「${placeCertainty}」——站点不得比地点页更笃定（ADR 0002）`,
        );
      }
    }
  }
  return problems;
}
// 有足迹就必须成线：一个人物只有 1 站时，地图上是一个孤点，连不出任何「他走过这里」
// （ADR 0004 的反面）。这条与「诗数 1 不建足迹」互为表里：前者管「有没有线」，后者管「一条线几个点」。
export function oneStopFootprintProblems(people) {
  const problems = [];
  for (const [name, person] of people) {
    if (person.hasSection && person.stops.length === 1) {
      problems.push(
        `${person.file}（${name}）：只有 1 站足迹——一个点不构成一条线，要么补齐要么不建`,
      );
    }
  }
  return problems;
}
