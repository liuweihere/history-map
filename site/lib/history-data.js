import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const dataRoot = path.join(process.cwd(), "public/data/generated");

async function readJsonFile(fileName, root = dataRoot) {
  const absolutePath = path.join(root, fileName);
  const content = await readFile(absolutePath, "utf8");
  return JSON.parse(content);
}

export async function getChronicleData() {
  const fileNames = await readdir(dataRoot);
  const storyFiles = fileNames.filter((fileName) => fileName.startsWith("story-") && fileName.endsWith(".json")).sort();
  const eventFiles = fileNames.filter((fileName) => fileName.startsWith("event_") && fileName.endsWith(".json")).sort();
  const hasTimelineRail = fileNames.includes("timeline-rail.json");

  const [stories, events, timelineRail] = await Promise.all([
    Promise.all(storyFiles.map((fileName) => readJsonFile(fileName))),
    Promise.all(eventFiles.map((fileName) => readJsonFile(fileName))),
    hasTimelineRail ? readJsonFile("timeline-rail.json") : Promise.resolve({ milestones: [] }),
  ]);

  const eventById = new Map(events.map((event) => [event.id, event]));

  const entries = stories
    .map((story) => {
      const event = eventById.get(story.event.id);
      if (!event) {
        throw new Error(`Missing event export for story ${story.story_id}: ${story.event.id}`);
      }

      return { event, story };
    })
    .sort((a, b) => a.story.timeline.year - b.story.timeline.year);

  return {
    entries,
    timeline: timelineRail,
  };
}

const emptyFootprintData = () => ({
  people: [],
  poemsById: new Map(),
  peopleById: new Map(),
});

const isJsonNamed = (prefix) => (fileName) =>
  fileName.startsWith(prefix) && fileName.endsWith(".json");

// 足迹产物解析失败时补上文件路径（只作用于足迹读取，getChronicleData 的
// 抛错行为保持逐字不变）。
async function readFootprintJson(fileName, root) {
  try {
    return await readJsonFile(fileName, root);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Invalid JSON in ${path.join(root, fileName)}: ${error.message}`);
    }
    throw error;
  }
}

/**
 * 读取人物足迹产物（spec 0001 §4.4），供足迹态使用。
 *
 * 数据来源：
 * - `person_*.json` → `people` / `peopleById`（`person_id` 为键）
 * - `poem_*.json`   → `poemsById`（`poem_id` 为键）
 *
 * `people` 按 `stops[0].year` 升序；无站（零站）或首站年份非数值时排末尾。
 * `peopleById` / `poemsById` 只用于按 id 查表，遍历顺序是文件名顺序——需要
 * 展示顺序时遍历 `people`，不要遍历 Map。目录不存在或没有足迹产物时返回
 * 空结构且不抛错——T5 必须能在没有任何足迹数据时正常渲染主页。
 *
 * @param {{ root?: string }} [options]
 * @param {string} [options.root] 产物目录，默认 `public/data/generated`
 * @returns {Promise<{ people: object[], poemsById: Map<string, object>, peopleById: Map<string, object> }>}
 */
export async function getFootprintData({ root = dataRoot } = {}) {
  let fileNames;
  try {
    fileNames = await readdir(root);
  } catch (error) {
    if (error?.code === "ENOENT") return emptyFootprintData();
    throw error;
  }

  const personFiles = fileNames.filter(isJsonNamed("person_")).sort();
  const poemFiles = fileNames.filter(isJsonNamed("poem_")).sort();

  const [people, poems] = await Promise.all([
    Promise.all(personFiles.map((fileName) => readFootprintJson(fileName, root))),
    Promise.all(poemFiles.map((fileName) => readFootprintJson(fileName, root))),
  ]);

  const poemsById = new Map();
  for (const poem of poems) {
    if (poem && typeof poem.poem_id === "string") poemsById.set(poem.poem_id, poem);
  }

  const peopleById = new Map();
  for (const person of people) {
    if (person && typeof person.person_id === "string") peopleById.set(person.person_id, person);
  }

  const firstStopYear = (person) => {
    const year = person?.stops?.[0]?.year;
    return Number.isFinite(year) ? year : Number.POSITIVE_INFINITY;
  };

  people.sort((a, b) => {
    const yearA = firstStopYear(a);
    const yearB = firstStopYear(b);
    if (yearA === yearB) return 0;
    return yearA < yearB ? -1 : 1;
  });

  return { people, poemsById, peopleById };
}

/**
 * 由人物足迹产物构建检索索引（纯函数，不读文件）。
 *
 * `search_keys` 直取产物字段（导出器已按 name ∪ courtesy_name ∪ aliases 去重保序），
 * site 侧不重拼，避免两套匹配规则漂移。顺序沿用入参顺序（`getFootprintData`
 * 已按首站年份升序排好）。
 *
 * `poemCount` 来自 `poem_ids.length`，供 §4.2 零站人物次行「暂未收录足迹 · N 首」
 * 直接使用，避免 T5 再绕道 `peopleById`。
 *
 * @param {object[]} people
 * @returns {{ person_id: string, name: string, search_keys: string[], lifespan: string, dynasty_label: string, stopCount: number, poemCount: number, has_footprint: boolean }[]}
 */
export function buildSearchIndex(people) {
  const list = Array.isArray(people) ? people : [];

  return list.map((person) => {
    const stops = Array.isArray(person?.stops) ? person.stops : [];
    const name = person?.name ?? "";
    const keys = Array.isArray(person?.search_keys) ? person.search_keys : [];
    return {
      person_id: person?.person_id ?? "",
      name,
      // 兜底：产物异常导致 search_keys 为空时，至少还能按姓名搜到人；
      // 浅拷贝一份，避免下游误改产物对象。
      search_keys: keys.length ? [...keys] : [name].filter(Boolean),
      lifespan: person?.lifespan ?? "",
      dynasty_label: person?.dynasty_label ?? "",
      stopCount: stops.length,
      poemCount: Array.isArray(person?.poem_ids) ? person.poem_ids.length : 0,
      has_footprint: person?.has_footprint === true,
    };
  });
}
