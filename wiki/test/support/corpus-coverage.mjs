// 数据契约辅助：75+80 底本 155 首的覆盖登记。
// SPEC 0005 §批次：「每批结束在 BACKLOG 勾掉已覆盖的序号区间，剩余区间一目了然」；
// T19.6b 收尾要求按「诗目与系年」页登记的底本序号统计 1–155 的覆盖。
//
// 登记口径：每首底本内的诗在所属诗人的「## 底本与核对状态」里有一行
//   - 《诗题》：底本 #N，p.P（…），已逐字核对 …
// 序号必须写在这一行的「底本」之后（同页注释里出现的别的 #N 不算登记）。
// 只读源页文本，不碰导出器；调用方传目录，fixture 才能把违例植进临时目录。

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

// 底本 155 首是 SPEC 0005 的验收分母（不是某一批的诗数）。
export const CORPUS_SIZE = 155;

const CATALOG_SUFFIX = "-诗目与系年.md";
const REGISTRATION = /^-\s*《(.+?)》[：:]?\s*底本/;

export async function readCorpusRegistrations(sourcesDir) {
  const names = (await readdir(sourcesDir)).filter((name) => name.endsWith(CATALOG_SUFFIX));
  const entries = [];
  const unnumbered = [];
  for (const file of names) {
    const author = file.slice(0, -CATALOG_SUFFIX.length);
    const text = await readFile(path.join(sourcesDir, file), "utf8");
    const section = catalogStatusSection(text);
    if (section === null) {
      unnumbered.push({ file, author, title: "", line: "缺少「## 底本与核对状态」小节" });
      continue;
    }
    for (const rawLine of section.split("\n")) {
      const line = rawLine.trim();
      const match = line.match(REGISTRATION);
      if (!match) continue;
      // 「底本未收」「非底本」不是登记行（如《回乡偶书·其二》）。
      if (/底本未收|非\s*75\+80\s*底本/.test(line)) continue;
      const numberMatch = line.match(/底本\s*#(\d+)/);
      if (!numberMatch) {
        unnumbered.push({ file, author, title: match[1], line });
        continue;
      }
      entries.push({ file, author, title: match[1], number: Number(numberMatch[1]), line });
    }
  }
  return { entries, unnumbered };
}

function catalogStatusSection(text) {
  const start = text.indexOf("## 底本与核对状态");
  if (start < 0) return null;
  const rest = text.slice(start + "## 底本与核对状态".length);
  const end = rest.indexOf("\n## ");
  return end < 0 ? rest : rest.slice(0, end);
}

export function coverageProblems({ entries, unnumbered, corpusSize = CORPUS_SIZE }) {
  const problems = [];
  const byNumber = new Map();
  for (const entry of entries) {
    if (!Number.isInteger(entry.number) || entry.number < 1 || entry.number > corpusSize) {
      problems.push(`${entry.file}：序号 #${entry.number} 不在 1–${corpusSize} 范围内`);
      continue;
    }
    const previous = byNumber.get(entry.number);
    if (previous) {
      problems.push(
        `#${entry.number} 登记了两次：${previous.file}《${previous.title}》与 ${entry.file}《${entry.title}》`,
      );
      continue;
    }
    byNumber.set(entry.number, entry);
  }
  for (const item of unnumbered) {
    problems.push(`${item.file}《${item.title}》的登记行没有写底本序号：${item.line}`);
  }
  const missing = [];
  for (let number = 1; number <= corpusSize; number += 1) {
    if (!byNumber.has(number)) missing.push(number);
  }
  if (missing.length > 0) {
    problems.push(`${corpusSize} 个底本序号里还缺 ${missing.length} 个：${missing.join("、")}`);
  }
  return problems;
}

// 底本目录对《惠崇〈春江晚景〉》用了内层单书名号，诗目表与诗页用《惠崇《春江晚景》》，
// 只统一书名号形式再比，不放过真正换题的漂移。
function normalizeTitle(title) {
  return title.replace(/〈/g, "《").replace(/〉/g, "》").trim();
}

// 登记行的诗题必须在同一位诗人的诗目表里有一行，否则序号指向的是一首不存在的诗。
export function registrationTitleProblems(entries, rows) {
  const problems = [];
  const titlesByAuthor = new Map();
  for (const row of rows) {
    const author = row.author;
    if (!titlesByAuthor.has(author)) titlesByAuthor.set(author, new Set());
    titlesByAuthor.get(author).add(normalizeTitle(row["诗题"]));
  }
  for (const entry of entries) {
    const titles = titlesByAuthor.get(entry.author);
    if (!titles) {
      problems.push(`${entry.file}：登记了 #${entry.number}《${entry.title}》，但该作者没有诗目表行`);
      continue;
    }
    if (!titles.has(normalizeTitle(entry.title))) {
      problems.push(
        `${entry.file}：#${entry.number} 登记的是《${entry.title}》，诗目表里没有这个诗题`,
      );
    }
  }
  return problems;
}
