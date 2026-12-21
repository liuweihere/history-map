import { createRequire } from "node:module";
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildTimelineMilestones } from "../timeline-milestone-parser.mjs";
import {
  buildPre403MilestonesGeoJson,
  validatePre403Frontmatter,
} from "../pre403-milestone-parser.mjs";
import { buildFootprintRoute } from "../footprint-route.mjs";
import {
  type CompileScope,
  DEFAULT_PUBLISH_FS,
  ExportRollbackIncompleteError,
  type PublishFs,
  acquireExportLock,
  isExportNameInScope,
  isGeneratedExportName,
  publishOutputs,
  releaseExportLock,
} from "../export-lock.ts";
import {
  POEM_CATALOG_HEADERS,
  inBbox,
  parseFrontmatter,
  parseMarkdownSections,
  parseMarkdownTable,
} from "./markdown.mjs";
import { discoverWorkspace } from "./discovery.mjs";

type FrontmatterValue = string | number | boolean | string[] | undefined;

type FrontmatterRecord = Record<string, FrontmatterValue>;

export type DiscoveredStoryConfig = {
  storyId: string;
  eventId: string;
  eventFile: string;
  childStoryFile: string;
  parentNoteFile: string;
  mapLayerFile: string;
  sourcePageFiles: string[];
  outputEventFile: string;
  outputStoryFile: string;
};

export type ExportOptions = {
  wikiRoot?: string;
  outputDir?: string;
  scope?: CompileScope;
  publishFs?: Partial<PublishFs>;
};

export type ExportResult = {
  scope: CompileScope;
  outputDir: string;
  counts: { stories: number; poems: number; footprints: number };
  storyIds: string[];
  personIds: string[];
  writtenFiles: string[];
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const DEFAULT_WIKI_ROOT = path.resolve(__dirname, "../..");
const ROOT = DEFAULT_WIKI_ROOT;


const require = createRequire(import.meta.url);

// 中国全景默认视野：[west, south, east, north]，map-layer 缺 map_bounds 时使用。
const DEFAULT_MAP_BOUNDS = [78.0, 15.5, 132.0, 44.5];

function loadZod() {
  const lookupPaths = [
    path.join(ROOT, "node_modules"),
    process.env.NODE_PATH,
    process.env.CODEX_NODE_MODULES,
    "/Users/mialiu/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules",
  ].filter((value): value is string => Boolean(value));

  for (const lookupPath of lookupPaths) {
    try {
      const resolved = require.resolve("zod", { paths: [lookupPath] });
      return require(resolved);
    } catch {
      // Try next candidate.
    }
  }

  try {
    return require("zod");
  } catch {
    throw new Error(
      "Unable to load Zod. Install it locally or make it available via NODE_PATH before running export.",
    );
  }
}

const { z } = loadZod();

const stringArraySchema = z.array(z.string().min(1));
const reviewStatusSchema = z.enum(["draft", "ai_generated", "human_reviewed"]);

const eventFrontmatterSchema = z.object({
  type: z.literal("event"),
  id: z.string().min(1),
  story_id: z.string().min(1),
  title: z.string().min(1),
  created: z.string().min(1),
  updated: z.string().min(1),
  review_status: reviewStatusSchema,
  source_refs: stringArraySchema.min(1),
  year: z.number().int(),
  period: z.string().min(1),
  era: z.string().min(1),
  event_type: z.string().min(1),
  factions: stringArraySchema,
  people: stringArraySchema.min(1),
  places: stringArraySchema.min(1),
  content_mode: z.string().min(1),
  child_ready: z.boolean(),
  map_required: z.boolean(),
  certainty: z.enum(["high", "medium", "low"]),
  sources: stringArraySchema.min(1),
  causes: stringArraySchema.optional(),
  effects: stringArraySchema.optional(),
});

const childStoryFrontmatterSchema = z.object({
  type: z.literal("child_story"),
  id: z.string().min(1),
  title: z.string().min(1),
  created: z.string().min(1),
  updated: z.string().min(1),
  review_status: reviewStatusSchema,
  source_refs: stringArraySchema.min(1),
  event: z.string().min(1),
  age_level: z.number().int(),
  content_mode: z.string().min(1),
  child_ready: z.boolean(),
  tags: z.array(z.string().min(1)).min(1),
});

const parentNoteFrontmatterSchema = z.object({
  type: z.literal("parent_note"),
  id: z.string().min(1),
  title: z.string().min(1),
  created: z.string().min(1),
  updated: z.string().min(1),
  review_status: reviewStatusSchema,
  source_refs: stringArraySchema.min(1),
  event: z.string().min(1),
});

// Phase 2 · 故事地图参考审定绑定（PLAN V3 §2/§3/§7 夜间变体）。
// map_ref 由 wiki 在地图计划 frontmatter 以扁平 map_ref_* 键维护（现有
// frontmatter 解析器为扁平结构），导出时组装为嵌套 map_ref 对象透传至
// story JSON。status="proposed" = 候选待人工审定（不作正式地图激活，手绘
// 回退）；status="approved" = 人工批准（须非空理由 + 可校验版本），批准后
// 无需改码激活。候选不含 AI 审定理由；rationale 由人工填写。
const mapRefOutputSchema = z.object({
  snapshot_id: z.string().min(1),
  rationale: z.string(),
  status: z.enum(["proposed", "approved"]),
  data_version: z.object({
    index_sha256: z.string().optional(),
    snapshot_sha256: z.string().optional(),
    adapter_version: z.string().optional(),
  }).optional(),
}).optional();

const mapLayerFrontmatterSchema = z.object({
  type: z.literal("map_layer"),
  id: z.string().min(1),
  title: z.string().min(1),
  created: z.string().min(1),
  updated: z.string().min(1),
  review_status: reviewStatusSchema,
  source_refs: stringArraySchema.min(1),
  year: z.number().int(),
  event: z.string().min(1),
  display_type: z.string().min(1),
  certainty: z.enum(["high", "medium", "low"]),
  geojson_file: z.string(),
  map_bounds: z.preprocess(
    (value) => (Array.isArray(value) ? value.map((item) => Number(item)) : value),
    z.array(z.number()).length(4).optional(),
  ),
  related_factions: stringArraySchema,
  related_places: stringArraySchema,
  map_ref_snapshot_id: z.string().optional(),
  map_ref_rationale: z.string().optional(),
  map_ref_status: z.enum(["proposed", "approved"]).optional(),
  map_ref_index_sha256: z.string().optional(),
  map_ref_snapshot_sha256: z.string().optional(),
  map_ref_adapter_version: z.string().optional(),
});

const factionFrontmatterSchema = z.object({
  type: z.literal("faction"),
  id: z.string().min(1),
  title: z.string().min(1),
  name: z.string().min(1),
  review_status: reviewStatusSchema,
  color: z.string().min(1),
  source_refs: stringArraySchema.min(1),
});

const placeFrontmatterSchema = z.object({
  type: z.literal("place"),
  id: z.string().min(1),
  title: z.string().min(1),
  name: z.string().min(1),
  review_status: reviewStatusSchema,
  certainty: z.enum(["high", "medium", "low"]),
  source_refs: stringArraySchema.min(1),
  lat: z.number(),
  lng: z.number(),
  map_label: z.string().min(1),
});

const personFrontmatterSchema = z.object({
  type: z.literal("person"),
  id: z.string().min(1),
  title: z.string().min(1),
  name: z.string().min(1),
  review_status: reviewStatusSchema,
  roles: stringArraySchema.min(1),
  source_refs: stringArraySchema.min(1),
});

type NarrationStatus = "recorded" | "placeholder" | "unknown";

const sourceFrontmatterSchema = z.object({
  type: z.literal("source"),
  id: z.string().min(1),
  title: z.string().min(1),
  created: z.string().min(1),
  updated: z.string().min(1),
  review_status: reviewStatusSchema,
  source_refs: stringArraySchema.min(1),
  content_mode: z.string().min(1),
  child_ready: z.boolean(),
  narration_status: z.enum(["recorded", "placeholder", "unknown"]).optional(),
  sources: stringArraySchema.min(1),
});

const storyBundleSchema = z.object({
  story_id: z.string().min(1),
  tags: z.array(z.string().min(1)).min(1),
  review_status: reviewStatusSchema,
  // narration_status：真实口述状态，从「小星星讲述」source 正文编译。
  // recorded = 已有真实转写；placeholder = 占位待回填；unknown = 无法判定。
  // 与 timeline 的 story_status（recorded/planned=是否有故事包/可打开）分离。
  narration_status: z.enum(["recorded", "placeholder", "unknown"]).default("unknown"),
  timeline: z.object({
    year: z.number().int(),
    label: z.string().min(1),
    lesson: z.string().min(1),
  }),
  event: z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    type: z.string().min(1),
    year: z.number().int(),
    result: z.string().min(1),
    importance: z.string().min(1),
  }),
  sources: z.object({
    page_ids: stringArraySchema.min(1),
    raw_files: stringArraySchema.min(1),
    bibliography: stringArraySchema.min(1),
  }),
  people: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      role: z.string().min(1),
    }),
  ),
  factions: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      color: z.string().min(1),
    }),
  ),
  places: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      certainty: z.enum(["high", "medium", "low"]),
      lat: z.number(),
      lng: z.number(),
      map_label: z.string().min(1),
    }),
  ),
  child_story: z.object({
    id: z.string().min(1),
    title: z.string().min(1),
  }),
  panel: z.object({
    child_spotlight: z.string().min(1),
    year_tags: z.array(z.string().min(1)).min(1),
    map_focus: z.array(z.string().min(1)).min(1),
    reading_keys: z.array(
      z.object({
        label: z.string().min(1),
        value: z.string().min(1),
      }),
    ).min(1),
    memory_anchors: z.array(z.string().min(1)).min(1),
    parent_prompt: z.array(z.string().min(1)).min(1),
    source_boundary: z.array(z.string().min(1)).min(1),
  }),
  narration_flow: z.array(
    z.object({
      label: z.string().min(1),
      value: z.string().min(1),
    }),
  ).min(1),
  scene: z.object({
    deck: z.string().min(1),
    map_headline: z.string().min(1),
    map_headline_en: z.string().min(1),
    meta_label: z.string().min(1),
    caption: z.string().min(1),
    // 按需叠加的历史政权边界（public/data/historical/<id>.geojson）。
    // null = 纯净 8 大区底座（传记类故事）；有值 = 战争/割据故事淡入政权色块。
    overlay_boundary: z.enum(["chuhan", "sanguo"]).nullable().optional(),
    bounds: z.array(z.number()).length(4),
    annotations: z.array(
      z.object({
        kind: z.enum(["region", "disturbance"]),
        label: z.string().min(1),
        left: z.string().optional(),
        right: z.string().optional(),
        top: z.string().optional(),
        bottom: z.string().optional(),
      }),
    ),
    legend: z.array(
      z.object({
        key: z.string().min(1),
        label: z.string().min(1),
      }),
    ),
    markers: z.array(
      z.object({
        place_id: z.string().min(1),
        subtitle: z.string().min(1),
        kind: z.enum(["capital", "uprising"]),
      }),
    ),
    geojson: z.object({
      type: z.literal("FeatureCollection"),
      features: z.array(z.object({}).passthrough()),
    }),
  }),
  map_plan: z.object({
    id: z.string().min(1),
    display_type: z.string().min(1),
    certainty: z.enum(["high", "medium", "low"]),
    map_ref: mapRefOutputSchema,
  }),
});

const timelineRailSchema = z.object({
  milestones: z.array(
    z.object({
      // 持久身份：在课程源维护，修改标题/年份/重排不改变身份。
      // 禁止凭年份标题派生（旧 ms-{year}-{label} 方案已废弃）。
      milestone_id: z.string().min(1),
      // render_key：唯一渲染键（React key），等于 milestone_id（全部唯一）。
      render_key: z.string().min(1),
      year: z.number().int(),
      period: z.string().min(1),
      label: z.string().min(1),
      note: z.string().min(1),
      lesson: z.string().min(1),
      story_id: z.string().nullable(),
      story_status: z.enum(["recorded", "planned"]),
      narration_status: z.enum(["recorded", "placeholder", "unknown"]).default("unknown"),
      region_id: z.string().nullable().default(null),
      duplicate: z.boolean().default(false),
      duplicate_index: z.number().int().min(0).default(0),
      duplicate_count: z.number().int().min(1).default(1),
    }),
  ).min(1),
});

const eventBundleSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  year: z.number().int(),
  period: z.string().min(1),
  era: z.string().min(1),
  type: z.string().min(1),
  review_status: reviewStatusSchema,
  source_refs: z.array(z.string()).min(1),
  sources: z.object({
    page_ids: stringArraySchema.min(1),
    raw_files: stringArraySchema.min(1),
    bibliography: stringArraySchema.min(1),
  }),
  people: z.array(z.string()).min(1),
  factions: z.array(z.string()),
  places: z.array(z.string()).min(1),
  result: z.string().min(1),
  importance: z.string().min(1),
  child_summary: z.string().min(1),
  questions: z.array(z.string()).min(1),
  map_plan_id: z.string().min(1),
  child_story_id: z.string().min(1),
  parent_note_id: z.string().min(1),
});

// ===== 诗与人物足迹（spec 0001 §3.1 / §3.2）=====
// 诗不是故事包：不占时间线里程碑（ADR 0003）。
// 足迹只由可辩护站点构成（ADR 0004）；站点年份与地点分两个可信度（ADR 0002）。
const footprintCertaintySchema = z.enum(["high", "medium", "low"]);

const footprintPlaceSchema = z.object({
  place_id: z.string().min(1),
  name: z.string().min(1),
  lng: z.number(),
  lat: z.number(),
});

const poemOutputSchema = z.object({
  poem_id: z.string().min(1),
  title: z.string().min(1),
  author_id: z.string().min(1),
  author_name: z.string().min(1),
  base_text: z.string().min(1),
  lines: z.array(z.string().min(1)).min(1),
  tags: z.array(z.string().min(1)).min(1),
  // 年份与年份可信度由诗目与系年表回填（SPEC 0005）；写作地与地点可信度
  // 只由人物页「## 足迹」的站点行提供——非站诗不编造地点可信度。
  writing_year: z.number().int().optional(),
  year_certainty: footprintCertaintySchema.optional(),
  writing_place: z
    .object({
      place_id: z.string().min(1),
      name: z.string().min(1),
      modern_location: z.string(),
      lng: z.number(),
      lat: z.number(),
    })
    .optional(),
  place_certainty: footprintCertaintySchema.optional(),
});

const footprintStopSchema = z.object({
  order: z.number().int().min(1),
  year: z.number().int(),
  year_certainty: footprintCertaintySchema,
  kind: z.enum(["poem", "narrative"]),
  poem_id: z.string().min(1).nullable(),
  line: z.string().min(1),
  place: footprintPlaceSchema,
  place_certainty: footprintCertaintySchema,
  connects: z.boolean(),
});

const footprintRouteFeatureSchema = z
  .object({
    type: z.literal("Feature"),
    properties: z.object({ segment: z.enum(["solid", "dashed"]) }),
    // 只允许 LineString / MultiLineString，禁止 Polygon（套娃色块事故根因）。
    geometry: z
      .object({
        type: z.enum(["LineString", "MultiLineString"]),
      })
      .passthrough(),
  })
  .passthrough();

const personOutputSchema = z.object({
  person_id: z.string().min(1),
  name: z.string().min(1),
  aliases: z.array(z.string().min(1)),
  search_keys: z.array(z.string().min(1)).min(1),
  lifespan: z.string().min(1),
  dynasty_label: z.string().min(1),
  has_footprint: z.boolean(),
  poem_ids: z.array(z.string().min(1)),
  stops: z.array(footprintStopSchema),
  route: z.object({
    type: z.literal("FeatureCollection"),
    features: z.array(footprintRouteFeatureSchema),
  }),
});


function extractListItems(sectionText: string): string[] {
  return sectionText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- ") || /^\d+\.\s+/.test(line))
    .map((line) => line.replace(/^-\s+/, "").replace(/^\d+\.\s+/, "").trim())
    .filter(Boolean);
}

function compactText(sectionText: string): string {
  const bullets = extractListItems(sectionText);
  if (bullets.length > 0) return bullets.join("；");
  return sectionText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ");
}

function extractParagraphText(sectionText: string): string {
  return sectionText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => Boolean(line) && !line.startsWith("- ") && !/^\d+\.\s+/.test(line))
    .join(" ");
}

function extractFirstSentence(sectionText: string): string {
  return extractParagraphText(sectionText).replace(/^["“]|["”]$/g, "").trim();
}

function extractKeyValueItems(sectionText: string): Array<{ label: string; value: string }> {
  return extractListItems(sectionText)
    .map((item) => {
      const [label, value] = item.split("｜").map((part) => part.trim());
      if (!label || !value) return null;
      return { label, value };
    })
    .filter((item): item is { label: string; value: string } => Boolean(item));
}

function extractSingleValue(sectionText: string): string {
  return (
    extractParagraphText(sectionText) ||
    extractListItems(sectionText)[0] ||
    compactText(sectionText)
  ).trim();
}

function extractLegendItems(sectionText: string): Array<{ key: string; label: string }> {
  return extractListItems(sectionText)
    .map((item) => {
      const [key, label] = item.split("｜").map((part) => part.trim());
      if (!key || !label) return null;
      return { key, label };
    })
    .filter((item): item is { key: string; label: string } => Boolean(item));
}

type SceneMarker = {
  place_id: string;
  subtitle: string;
  kind: "capital" | "uprising";
};

function extractSceneMarkerItems(sectionText: string): SceneMarker[] {
  return extractListItems(sectionText)
    .map((item) => {
      const [placeId, subtitle, kindRaw] = item.split("｜").map((part) => part.trim());
      if (!placeId || !subtitle || !kindRaw) return null;
      if (kindRaw !== "capital" && kindRaw !== "uprising") {
        throw new Error(`Unsupported scene marker kind: ${kindRaw}`);
      }
      return { place_id: placeId, subtitle, kind: kindRaw };
    })
    .filter((item): item is SceneMarker => Boolean(item));
}

function extractSceneGeojson(sectionText: string): {
  type: "FeatureCollection";
  features: Array<Record<string, unknown>>;
} {
  const codeBlockMatch = sectionText.match(/```json\n([\s\S]*?)\n```/);
  if (!codeBlockMatch) {
    throw new Error("Scene geojson section missing ```json code block.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(codeBlockMatch[1]);
  } catch (error) {
    throw new Error(`Scene geojson JSON.parse failed: ${(error as Error).message}`);
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    (parsed as { type?: unknown }).type !== "FeatureCollection" ||
    !Array.isArray((parsed as { features?: unknown }).features)
  ) {
    throw new Error("Scene geojson must be a GeoJSON FeatureCollection with a features array.");
  }

  return parsed as { type: "FeatureCollection"; features: Array<Record<string, unknown>> };
}

function extractAnnotationItems(sectionText: string): Array<{
  kind: "region" | "disturbance";
  label: string;
  left?: string;
  right?: string;
  top?: string;
  bottom?: string;
}> {
  return extractListItems(sectionText)
    .map((item) => {
      const [kindRaw, label, positionRaw] = item.split("｜").map((part) => part.trim());
      if (!kindRaw || !label) return null;
      if (kindRaw !== "region" && kindRaw !== "disturbance") {
        throw new Error(`Unsupported annotation kind: ${kindRaw}`);
      }

      const annotation: {
        kind: "region" | "disturbance";
        label: string;
        left?: string;
        right?: string;
        top?: string;
        bottom?: string;
      } = { kind: kindRaw, label };

      if (positionRaw) {
        for (const part of positionRaw.split(";")) {
          const [positionKey, positionValue] = part.split(":").map((segment) => segment.trim());
          if (!positionKey || !positionValue) continue;
          if (positionKey === "left" || positionKey === "right" || positionKey === "top" || positionKey === "bottom") {
            annotation[positionKey] = positionValue;
          }
        }
      }

      return annotation;
    })
    .filter(
      (
        item,
      ): item is {
        kind: "region" | "disturbance";
        label: string;
        left?: string;
        right?: string;
        top?: string;
        bottom?: string;
      } => Boolean(item),
    );
}

function stripWikiMarkup(value: string): string {
  return value.replace(/\[\[([^\]|]+)(\|([^\]]+))?\]\]/g, (_match, target, _pipe, alias) => {
    return alias ?? target;
  }).trim();
}

const SOURCE_BOUNDARY_HEADINGS = [
  "正史与文学区分",
  "正史 / 文学区分",
  "史料边界",
  "典故出处与史料分层（重要）",
] as const;

function cleanBoundaryLine(value: string): string {
  const withoutTrailingWikiPointer = value.replace(
    /(?:[（(]?\s*(?:参见|详见|参看)\s*\[\[[^\]]+\]\]\s*[）)]?[。；;]?)\s*$/g,
    "",
  );
  return stripWikiMarkup(withoutTrailingWikiPointer)
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}

function narrowBoundarySubsection(sectionText: string): string {
  const subsections = new Map<string, string>();
  let currentHeading: string | null = null;
  let buffer: string[] = [];

  const flush = () => {
    if (currentHeading) {
      subsections.set(currentHeading, buffer.join("\n").trim());
    }
  };

  for (const line of sectionText.split("\n")) {
    const subMatch = line.match(/^###\s+(.+)$/);
    if (subMatch) {
      flush();
      currentHeading = subMatch[1].trim();
      buffer = [];
      continue;
    }
    if (currentHeading) buffer.push(line);
  }
  flush();

  for (const heading of SOURCE_BOUNDARY_HEADINGS) {
    const sub = subsections.get(heading);
    if (sub && sub.trim().length > 0) return sub;
  }
  return sectionText;
}

function extractBoundaryLines(sectionText: string): string[] {
  const bullets = extractListItems(sectionText).map(cleanBoundaryLine).filter(Boolean);
  if (bullets.length > 0) return bullets;

  return sectionText
    .split(/\n\s*\n/)
    .map((block) =>
      block
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => Boolean(line) && !/^#{1,6}\s/.test(line))
        .map((line) => line.replace(/^>\s*/, "").trim())
        .filter(Boolean)
        .join(" "),
    )
    .map(cleanBoundaryLine)
    .filter(Boolean);
}

function extractSourceBoundary(sections: Map<string, string>): string[] {
  const collected: string[] = [];
  const seen = new Set<string>();
  for (const heading of SOURCE_BOUNDARY_HEADINGS) {
    const raw = sections.get(heading);
    if (!raw || !raw.trim()) continue;
    const narrowed = narrowBoundarySubsection(raw);
    for (const item of extractBoundaryLines(narrowed)) {
      if (!seen.has(item)) {
        seen.add(item);
        collected.push(item);
      }
    }
  }
  return collected;
}


async function readMarkdownPage(pagePath: string, rootDir: string = ROOT) {
  const absolutePath = path.join(rootDir, pagePath);
  const content = await readFile(absolutePath, "utf8");
  const { frontmatter, body } = parseFrontmatter(content);
  return { absolutePath, frontmatter, body, sections: parseMarkdownSections(body) };
}

function failWithContext(label: string, error: unknown): never {
  if (error instanceof z.ZodError) {
    const message = error.issues
      .map((issue: { path: Array<string | number>; message: string }) => {
        return `${label}: ${issue.path.join(".") || "(root)"} ${issue.message}`;
      })
      .join("\n");
    throw new Error(message);
  }

  if (error instanceof Error) {
    throw new Error(`${label}: ${error.message}`);
  }

  throw new Error(`${label}: ${String(error)}`);
}

function stableOrder<T>(items: T[], getKey: (item: T) => string): T[] {
  return [...items].sort((a, b) => getKey(a).localeCompare(getKey(b), "zh-Hans-CN"));
}

const NON_ANCHOR_CLASSIC_PATTERNS: RegExp[] = [
  /^(女儿口述|儿童口述|孩子口述|小星星讲述|家长讲述|家长说明|亲子讲义|亲子讲述|亲子讲述提纲|亲子共读|儿童改写|项目来源规划)$/,
  /(女儿|儿童|孩子|小星星)口述|家长(讲述|说明)|亲子(讲义|讲述|共读)/,
  /[\\/]/,
  /\.(md|markdown|pdf|txt|json|csv|yaml|yml)$/i,
  /漫画世说新语|世说新语来了|歪歪兔|戴建业|果麦|三全本|全注全译|中华书局|精装典藏版|轻松读懂小古文|小学生必背|75\+80|^底本\s*p\./i,
  /藏在地图里的史记|写给孩子的[〈《<]?史记[〉》>]?|天子与诸侯|谋臣与名相|国难思良将|诸子与百家|士人的绝唱|孙立权|李大成|卢丽艳|刘鹤|麦芽文化|陈曦|周旻|韩兆琦|张大可|丁德科|杨照|商务印书馆|吉林出版集团|史记通解|史记百讲/,
];

function compactEditionKey(value: string): string {
  return value
    .replace(/[\s·・《》「」『』]/g, "")
    .trim()
    .toLowerCase();
}

async function loadRegisteredReadingEditions(rootDir: string): Promise<Set<string>> {
  const editions = new Set<string>();
  let page: Awaited<ReturnType<typeof readMarkdownPage>>;
  try {
    page = await readMarkdownPage("wiki/sources/历史来源总表.md", rootDir);
  } catch {
    return editions;
  }

  const anchorClassics = new Set<string>();
  for (const [heading, text] of page.sections) {
    if (!heading.startsWith("一、")) continue;
    for (const match of text.matchAll(/《([^《》]+)》/g)) {
      const title = match[1].trim();
      if (title) anchorClassics.add(title);
    }
  }

  for (const [heading, text] of page.sections) {
    if (!heading.startsWith("二、")) continue;
    for (const rawLine of text.split("\n")) {
      const line = rawLine.trim();
      if (!line.startsWith("|")) continue;
      const firstCell = line.split("|")[1]?.trim() ?? "";
      if (!firstCell || firstCell === "共读读本" || firstCell === "底本名称" || /^:?-+/.test(firstCell)) {
        continue;
      }
      editions.add(firstCell);
      editions.add(compactEditionKey(firstCell));
      for (const match of firstCell.matchAll(/《([^《》]+)》/g)) {
        const inner = match[1].trim();
        if (!inner || anchorClassics.has(inner)) continue;
        editions.add(inner);
        editions.add(compactEditionKey(inner));
        const stem = inner.split(/[！!：:（(]/)[0]?.trim() ?? "";
        if (stem && !anchorClassics.has(stem)) {
          editions.add(stem);
          editions.add(compactEditionKey(stem));
        }
      }
    }
  }

  return editions;
}

function expandClassicRef(rawRef: string): string[] {
  const trimmed = rawRef.trim().replace(/・/g, "·");
  if (!trimmed) return [];

  if (/^(?:《[^《》]+》[、，,\s]*){2,}$/.test(trimmed)) {
    return [...trimmed.matchAll(/《([^《》]+)》/g)]
      .map((match) => match[1].trim())
      .filter(Boolean);
  }

  const singleWrapped = trimmed.match(/^《([^《》]+)》((?:（[^）]+）|\([^)]+\))?)$/);
  if (singleWrapped) {
    return [`${singleWrapped[1].trim()}${singleWrapped[2].trim()}`];
  }

  return [trimmed];
}

function isAnchorClassicRef(ref: string, readingEditions: Set<string>): boolean {
  if (!ref || ref.startsWith("source_")) return false;
  if (readingEditions.has(ref) || readingEditions.has(compactEditionKey(ref))) {
    return false;
  }
  return !NON_ANCHOR_CLASSIC_PATTERNS.some((pattern) => pattern.test(ref));
}

function buildAnchorBibliography(rawRefs: string[], readingEditions: Set<string>): string[] {
  const candidates = uniqueStrings(
    rawRefs
      .filter((ref) => !ref.startsWith("source_"))
      .flatMap(expandClassicRef)
      .filter((ref) => isAnchorClassicRef(ref, readingEditions)),
  );
  return candidates.filter(
    (item) => !candidates.some((other) => other !== item && other.startsWith(`${item}·`)),
  );
}

function uniqueStrings(items: string[]): string[] {
  return [...new Set(items)].sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
}

async function assertFileExists(label: string, filePath: string) {
  try {
    await access(filePath);
  } catch {
    throw new Error(`${label}: missing file ${filePath}`);
  }
}

async function readEntityPages(
  ids: string[],
  fileMap: Record<string, string>,
  label: string,
  rootDir: string = ROOT,
) {
  return Promise.all(
    ids.map(async (id) => {
      const fileName = fileMap[id];
      if (!fileName) {
        throw new Error(`No file mapping configured for ${label} ${id}.`);
      }
      return readMarkdownPage(fileName, rootDir);
    }),
  );
}

async function compileStory(
  config: DiscoveredStoryConfig,
  workspace: {
    personFileById: Record<string, string>;
    factionFileById: Record<string, string>;
    placeFileById: Record<string, string>;
  },
  timelineRows: Array<Record<string, string>>,
  outputDir: string,
  rootDir: string = ROOT,
  readingEditions: Set<string> = new Set(),
) {
  const [eventPage, childStoryPage, parentNotePage, mapLayerPage, ...sourcePageDocs] =
    await Promise.all([
      readMarkdownPage(config.eventFile, rootDir),
      readMarkdownPage(config.childStoryFile, rootDir),
      readMarkdownPage(config.parentNoteFile, rootDir),
      readMarkdownPage(config.mapLayerFile, rootDir),
      ...config.sourcePageFiles.map((file) => readMarkdownPage(file, rootDir)),
    ]);

  const event = eventFrontmatterSchema.parse(eventPage.frontmatter);
  const childStory = childStoryFrontmatterSchema.parse(childStoryPage.frontmatter);
  const parentNote = parentNoteFrontmatterSchema.parse(parentNotePage.frontmatter);
  const mapLayer = mapLayerFrontmatterSchema.parse(mapLayerPage.frontmatter);
  const parsedSourceDocs = sourcePageDocs.map((page) => ({
    page,
    fm: sourceFrontmatterSchema.parse(page.frontmatter),
  }));
  const sourcePages = stableOrder(
    parsedSourceDocs.map((entry) => entry.fm),
    (item) => item.id,
  );

  // 真实口述状态：从「小星星讲述」source 页正文与显式 frontmatter 声明编译。
  // 只有在 content_mode=儿童口述 的 source 页显式声明 narration_status=recorded
  // 且正文不含占位标记时才允许输出 recorded；否则仅按正文判定 placeholder/unknown。
  const narrationSourceEntry = parsedSourceDocs.find(
    ({ fm }) => fm.content_mode === "儿童口述",
  );
  const narrationStatus: NarrationStatus = narrationSourceEntry
    ? resolveNarrationStatus(
        config.storyId,
        narrationSourceEntry.fm,
        narrationSourceEntry.page.body,
      )
    : "unknown";

  const sourcePageIds = sourcePages.map((page) => page.id);
  const sourcePageIdSet = new Set(sourcePageIds);
  const rawSourceFiles = uniqueStrings(sourcePages.flatMap((page) => page.sources));
  const bibliography = buildAnchorBibliography(
    [
      ...event.source_refs,
      ...sourcePages.flatMap((page) => page.source_refs),
    ],
    readingEditions,
  );
  if (bibliography.length === 0) {
    throw new Error(
      `Story ${config.storyId} (${config.eventFile}) bibliography 为空：净化后至少需要 1 项古代主轴原典。`,
    );
  }

  if (childStory.event !== event.id) {
    throw new Error(
      `Child story event mismatch: expected ${event.id}, received ${childStory.event}.`,
    );
  }

  if (parentNote.event !== event.id) {
    throw new Error(
      `Parent note event mismatch: expected ${event.id}, received ${parentNote.event}.`,
    );
  }

  if (mapLayer.event !== event.id) {
    throw new Error(
      `Map layer event mismatch: expected ${event.id}, received ${mapLayer.event}.`,
    );
  }

  for (const sourcePageId of sourcePageIds) {
    if (!event.source_refs.includes(sourcePageId)) {
      throw new Error(`Event source_refs is missing canonical source page ${sourcePageId}.`);
    }
    if (!childStory.source_refs.includes(sourcePageId)) {
      throw new Error(`Child story source_refs is missing canonical source page ${sourcePageId}.`);
    }
    if (!parentNote.source_refs.includes(sourcePageId)) {
      throw new Error(`Parent note source_refs is missing canonical source page ${sourcePageId}.`);
    }
  }

  const nonOralSourceIds = new Set(
    sourcePages
      .filter((page) => page.content_mode !== "儿童口述")
      .map((page) => page.id),
  );
  if (!mapLayer.source_refs.some((ref) => nonOralSourceIds.has(ref))) {
    throw new Error(
      `Map layer source_refs must reference at least one non-oral L2 source page for ${config.storyId}.`,
    );
  }

  for (const sourceFile of event.sources) {
    if (!rawSourceFiles.includes(sourceFile)) {
      throw new Error(`Event sources contains ${sourceFile}, but no source page exposes it.`);
    }
  }

  for (const sourcePage of sourcePages) {
    for (const sourceRef of sourcePage.source_refs.filter((ref) => ref.startsWith("source_"))) {
      if (!sourcePageIdSet.has(sourceRef)) {
        throw new Error(`Source page ${sourcePage.id} references missing source page ${sourceRef}.`);
      }
    }
  }

  for (const rawSourceFile of rawSourceFiles) {
    await assertFileExists("raw source", path.join(rootDir, "raw/sources", rawSourceFile));
  }

  const historyMeaningSection = eventPage.sections.get("历史意义") ?? "";
  const eventResult =
    compactText(eventPage.sections.get("结果") ?? "") ||
    (Array.isArray(event.effects) ? event.effects.join("；") : "") ||
    compactText(historyMeaningSection);
  const eventImportance =
    compactText(eventPage.sections.get("为什么重要") ?? "") ||
    extractParagraphText(historyMeaningSection) ||
    compactText(historyMeaningSection);
  const eventQuestions = extractListItems(eventPage.sections.get("亲子问题") ?? "");
  const childSummary = compactText(eventPage.sections.get("儿童讲述") ?? "");

  if (!eventResult) throw new Error("Event page missing 结果 section content.");
  if (!eventImportance) throw new Error("Event page missing 为什么重要 section content.");
  if (eventQuestions.length === 0) throw new Error("Event page missing 亲子问题 list.");
  if (!childSummary) throw new Error("Event page missing 儿童讲述 section content.");

  const childSpotlight =
    extractFirstSentence(mapLayerPage.sections.get("先看地图") ?? "") ||
    extractFirstSentence(mapLayerPage.sections.get("儿童提示语") ?? "");
  const yearTags = extractListItems(mapLayerPage.sections.get("年度标签") ?? "");
  const mapFocus = extractListItems(mapLayerPage.sections.get("地图阅读步骤") ?? "");
  const readingKeys = extractKeyValueItems(mapLayerPage.sections.get("阅读抓手") ?? "");
  const memoryAnchors = extractListItems(mapLayerPage.sections.get("记忆锚点") ?? "");
  const parentPrompt = extractListItems(parentNotePage.sections.get("适合追问孩子的问题") ?? "");
  const sourceBoundary = extractSourceBoundary(parentNotePage.sections);
  const sceneDeck = extractSingleValue(mapLayerPage.sections.get("页首导语") ?? "");
  const sceneHeadline = extractSingleValue(mapLayerPage.sections.get("地图标题") ?? "");
  const sceneHeadlineEn = extractSingleValue(mapLayerPage.sections.get("地图标题英文") ?? "");
  const sceneMetaLabel = extractSingleValue(mapLayerPage.sections.get("焦点标签") ?? "");
  const sceneCaption = extractSingleValue(mapLayerPage.sections.get("地图注脚") ?? "");
  const sceneAnnotations = extractAnnotationItems(mapLayerPage.sections.get("地图注记") ?? "");
  const sceneLegend = extractLegendItems(mapLayerPage.sections.get("图例") ?? "");
  const sceneBounds = Array.isArray(mapLayer.map_bounds) ? mapLayer.map_bounds : DEFAULT_MAP_BOUNDS;
  const sceneMarkers = extractSceneMarkerItems(mapLayerPage.sections.get("场景标记") ?? "");
  const sceneGeojson = extractSceneGeojson(mapLayerPage.sections.get("场景几何") ?? "");
  const narrationFlow = extractKeyValueItems(mapLayerPage.sections.get("讲述脉络") ?? "");
  if (narrationFlow.length === 0) throw new Error("Map layer page missing 讲述脉络 list.");

  if (!childSpotlight) throw new Error("Map layer page missing 先看地图 or 儿童提示语 content.");
  if (yearTags.length === 0) throw new Error("Map layer page missing 年度标签 list.");
  if (mapFocus.length === 0) throw new Error("Map layer page missing 地图阅读步骤 list.");
  if (readingKeys.length === 0) throw new Error("Map layer page missing 阅读抓手 list.");
  if (memoryAnchors.length === 0) throw new Error("Map layer page missing 记忆锚点 list.");
  if (parentPrompt.length === 0) throw new Error("Parent note page missing 适合追问孩子的问题 list.");
  if (sourceBoundary.length === 0) {
    throw new Error(
      `Story ${config.storyId} (${config.parentNoteFile}) missing 史料性质边界 section (${SOURCE_BOUNDARY_HEADINGS.join(" / ")}).`,
    );
  }
  if (!sceneDeck) throw new Error("Map layer page missing 页首导语 content.");
  if (!sceneHeadline) throw new Error("Map layer page missing 地图标题 content.");
  if (!sceneHeadlineEn) throw new Error("Map layer page missing 地图标题英文 content.");
  if (!sceneMetaLabel) throw new Error("Map layer page missing 焦点标签 content.");
  if (!sceneCaption) throw new Error("Map layer page missing 地图注脚 content.");
  if (sceneLegend.length === 0) throw new Error("Map layer page missing 图例 list.");
  if (sceneMarkers.length === 0) throw new Error("Map layer page missing 场景标记 list.");
  if (sceneGeojson.features.length === 0) throw new Error("Map layer page missing 场景几何 features.");

  for (const marker of sceneMarkers) {
    if (!event.places.includes(marker.place_id)) {
      throw new Error(
        `Scene marker place_id ${marker.place_id} is not listed in event places [${event.places.join(", ")}].`,
      );
    }
  }

  // 时间线行匹配优先级（同年多故事时必须精确，否则会静默取到别人的行）：
  // 1) 年份 + 「事件」列与 event 标题一致（常规路径）
  // 2) story_id 列命中（时间线用短名，如「绝妙好辞」vs「杨修绝妙好辞」；
  //    点亮后 story_id 是权威指针）
  // 3) 年份 + 该行 story_id 为空（新故事首次导出时，占位行还没点亮 → 就是它）
  // 4) 该年只有一行 → 直接用
  // 5) 其余情况视为数据歧义，报错停下，绝不猜
  const rowMatchesYear = (row: Record<string, string>) => row["年份"] === String(event.year);
  const rowStoryId = (row: Record<string, string>) => stripWikiMarkup(row["story_id"]?.trim() || "");
  const timelineRow =
    timelineRows.find(
      (row) =>
        rowMatchesYear(row) &&
        stripWikiMarkup(row["事件"]?.trim() || "") === event.title,
    ) ??
    timelineRows.find((row) => rowStoryId(row) === config.storyId) ??
    (() => {
      const yearRows = timelineRows.filter(rowMatchesYear);
      const unlit = yearRows.filter((row) => rowStoryId(row) === "");
      if (unlit.length === 1) return unlit[0];
      if (yearRows.length === 1) return yearRows[0];
      throw new Error(
        `Timeline year ${event.year} is ambiguous: ${yearRows.length} rows, ` +
          `${unlit.length} of them without story_id, and none matches event title ` +
          `"${event.title}" or story_id "${config.storyId}". ` +
          `Set the timeline 事件 column to match the event title, or fill the planned row's story_id.`,
      );
    })();
  if (!timelineRow) {
    throw new Error(`Timeline is missing year ${event.year}.`);
  }

  const [personPages, factionPages, placePages] = await Promise.all([
    readEntityPages(event.people, workspace.personFileById, "person", rootDir),
    readEntityPages(event.factions, workspace.factionFileById, "faction", rootDir),
    readEntityPages(event.places, workspace.placeFileById, "place", rootDir),
  ]);

  const people = stableOrder(
    personPages.map((page) => personFrontmatterSchema.parse(page.frontmatter)),
    (item) => item.id,
  );
  const factions = stableOrder(
    factionPages.map((page) => factionFrontmatterSchema.parse(page.frontmatter)),
    (item) => item.id,
  );
  const places = stableOrder(
    placePages.map((page) => placeFrontmatterSchema.parse(page.frontmatter)),
    (item) => item.id,
  );

  const eventJson = eventBundleSchema.parse({
    id: event.id,
    title: event.title,
    year: event.year,
    period: event.period,
    era: event.era,
    type: event.event_type,
    review_status: event.review_status,
    source_refs: event.source_refs,
    sources: {
      page_ids: sourcePageIds,
      raw_files: rawSourceFiles,
      bibliography,
    },
    people: stableOrder([...event.people], (item) => item),
    factions: stableOrder([...event.factions], (item) => item),
    places: stableOrder([...event.places], (item) => item),
    result: eventResult,
    importance: eventImportance,
    child_summary: childSummary,
    questions: eventQuestions,
    map_plan_id: mapLayer.id,
    child_story_id: childStory.id,
    parent_note_id: parentNote.id,
  });

  const storyJson = storyBundleSchema.parse({
    story_id: config.storyId,
    tags: assertTags(
      `child-stories/${config.storyId}`,
      Array.isArray(childStory.tags) ? childStory.tags : [],
      STORY_TAGS,
      "故事页",
    ),
    review_status: event.review_status,
    narration_status: narrationStatus,
    timeline: {
      year: event.year,
      label: event.title,
      lesson: timelineRow["孩子要理解"],
    },
    event: {
      id: event.id,
      title: event.title,
      type: event.event_type,
      year: event.year,
      result: eventResult,
      importance: eventImportance,
    },
    sources: {
      page_ids: sourcePageIds,
      raw_files: rawSourceFiles,
      bibliography,
    },
    people: people.map((person) => ({
      id: person.id,
      name: person.name,
      role: person.roles[0],
    })),
    factions: factions.map((faction) => ({
      id: faction.id,
      name: faction.name,
      color: faction.color,
    })),
    places: places.map((place) => ({
      id: place.id,
      name: place.name,
      certainty: place.certainty,
      lat: place.lat,
      lng: place.lng,
      map_label: place.map_label,
    })),
    child_story: {
      id: childStory.id,
      title: childStoryPage.body
        .split("\n")
        .find((line) => line.startsWith("# "))
        ?.replace(/^#\s+/, "")
        .trim() ?? childStory.title,
    },
    panel: {
      child_spotlight: childSpotlight,
      year_tags: yearTags,
      map_focus: mapFocus,
      reading_keys: readingKeys,
      memory_anchors: memoryAnchors,
      parent_prompt: parentPrompt,
      source_boundary: sourceBoundary,
    },
    narration_flow: narrationFlow,
    scene: {
      deck: sceneDeck,
      map_headline: sceneHeadline,
      map_headline_en: sceneHeadlineEn,
      meta_label: sceneMetaLabel,
      caption: sceneCaption,
      // 政权叠加声明：wiki 地图计划「政权叠加」区块填写 chuhan/sanguo；
      // 未填写 → null（纯净 8 大区底座）
      overlay_boundary: extractSingleValue(mapLayerPage.sections.get("政权叠加") ?? "").trim() || null,
      bounds: sceneBounds,
      annotations: sceneAnnotations,
      legend: sceneLegend,
      markers: sceneMarkers,
      geojson: sceneGeojson,
    },
    map_plan: {
      id: mapLayer.id,
      display_type: mapLayer.display_type,
      certainty: mapLayer.certainty,
      map_ref: mapLayer.map_ref_snapshot_id
        ? {
            snapshot_id: mapLayer.map_ref_snapshot_id,
            rationale: mapLayer.map_ref_rationale ?? "",
            status: mapLayer.map_ref_status,
            data_version: {
              index_sha256: mapLayer.map_ref_index_sha256,
              snapshot_sha256: mapLayer.map_ref_snapshot_sha256,
              adapter_version: mapLayer.map_ref_adapter_version,
            },
          }
        : undefined,
    },
  });

  await writeFile(
    path.join(outputDir, config.outputEventFile),
    `${JSON.stringify(eventJson, null, 2)}\n`,
    "utf8",
  );
  await writeFile(
    path.join(outputDir, config.outputStoryFile),
    `${JSON.stringify(storyJson, null, 2)}\n`,
    "utf8",
  );

  return narrationStatus;
}

// detectNarrationStatus：从「小星星讲述」source 正文识别占位标记。
function detectNarrationStatus(sourceBody: string): "placeholder" | "unknown" {
  if (
    sourceBody.includes("占位状态") ||
    sourceBody.includes("待回填") ||
    sourceBody.includes("儿童口述记录位")
  ) {
    return "placeholder";
  }
  return "unknown";
}

function resolveNarrationStatus(
  storyId: string,
  sourceFrontmatter: z.infer<typeof sourceFrontmatterSchema>,
  sourceBody: string,
): NarrationStatus {
  const bodyStatus = detectNarrationStatus(sourceBody);
  if (sourceFrontmatter.narration_status === "recorded") {
    if (bodyStatus === "placeholder") {
      throw new Error(
        `Story ${storyId} (${sourceFrontmatter.id}) 声明 narration_status=recorded，但正文仍含占位标记（占位状态/待回填/儿童口述记录位），禁止冒充真实口述。`,
      );
    }
    return "recorded";
  }
  if (sourceFrontmatter.narration_status === "placeholder") {
    return "placeholder";
  }
  return bodyStatus;
}

async function exportTimelineRail(
  timelineRows: Array<Record<string, string>>,
  narrationByStoryId: Map<string, NarrationStatus>,
  outputDir: string,
) {
  // 使用生产解析函数（timeline-milestone-parser.mjs）：
  // - milestone_id 从课程源 milestone_id 列读取（持久，非年份标题派生）
  // - 缺失/重复 milestone_id 报错（清楚列出冲突行）
  const milestones = buildTimelineMilestones(timelineRows, narrationByStoryId);

  const timelineRail = timelineRailSchema.parse({ milestones });
  await writeFile(
    path.join(outputDir, "timeline-rail.json"),
    `${JSON.stringify(timelineRail, null, 2)}\n`,
    "utf8",
  );
}

async function exportPre403Milestones(rootDir: string, outputDir: string) {
  const page = await readMarkdownPage(
    "wiki/synthesis/chronology/先秦历史事件表.md",
    rootDir,
  );
  validatePre403Frontmatter(page.frontmatter);
  const rows = parseMarkdownTable(page.body);
  const geojson = buildPre403MilestonesGeoJson(rows);
  await writeFile(
    path.join(outputDir, "pre403-milestones.geojson"),
    `${JSON.stringify(geojson, null, 2)}\n`,
    "utf8",
  );
}

// ===== 诗与人物足迹编译（spec 0001 §3.4）=====
// 与故事包相同的事务语义：全部产物先写入同一 staging 目录，任一校验失败即抛错，
// 旧产物原封不动（发布阶段统一由 acquireExportLock → publishOutputs 处理）。

type FootprintCertainty = "high" | "medium" | "low";

type PlaceIndexEntry = {
  place_id: string;
  name: string;
  map_label: string;
  modern_location: string;
  lng: number;
  lat: number;
  certainty: string;
};

type CompiledPoem = {
  poem_id: string;
  title: string;
  author_id: string;
  author_name: string;
  base_text: string;
  lines: string[];
  tags: string[];
};

// 星槎「星宿图谱」的标签词汇表（ADR 0015）。标签是一等数据：写在 wiki 页
// frontmatter 的 tags 里，导出时原样透传；写错/写随意词会在这里硬失败，
// 而不是在站点上静默消失。
const SUBJECT_TAGS = ["人物", "山河/都城", "器物/发明", "制度/战事"] as const;

// 题材是第二层标签（SPEC 0005）：回答「这首诗写的是什么类型的情感/场景」，
// 与主题轴（写的是人/地方/器物/制度）正交。可选，判不清就不写。
const THEME_TAGS = [
  "山水", "送别", "思乡", "边塞", "咏物", "田园", "怀古", "讽喻", "羁旅", "节日", "哲理", "爱国",
] as const;

// 故事允许：四个主题标签 + 典故徽章（ADR 0016）。故事不写「诗文」，也不写题材。
const STORY_TAGS = [...SUBJECT_TAGS, "典故"] as const;
// 诗页允许：诗文（形式，必填）+ 主题标签 + 题材标签。
const POEM_TAGS = ["诗文", ...SUBJECT_TAGS, ...THEME_TAGS] as const;

function assertTags(
  relPath: string,
  tags: string[],
  allowed: readonly string[],
  label: string,
): string[] {
  if (tags.length === 0) {
    throw new Error(`${relPath}: 缺少 tags（${label}，见 ADR 0015 / SPEC 0005）。`);
  }
  for (const tag of tags) {
    if (!allowed.includes(tag)) {
      throw new Error(
        `${relPath}: 未知标签 ${JSON.stringify(tag)}；${label}只允许 ${allowed.join(" / ")}。`,
      );
    }
  }
  return tags;
}

type CompiledStop = {
  order: number;
  year: number;
  year_certainty: FootprintCertainty;
  kind: "poem" | "narrative";
  poem_id: string | null;
  line: string;
  place: { place_id: string; name: string; lng: number; lat: number };
  place_certainty: FootprintCertainty;
  connects: boolean;
};

type CompiledFootprint = {
  person_id: string;
  name: string;
  aliases: string[];
  search_keys: string[];
  lifespan: string;
  dynasty_label: string;
  has_footprint: boolean;
  poem_ids: string[];
  stops: CompiledStop[];
  route: ReturnType<typeof buildFootprintRoute>;
};

const FOOTPRINT_TABLE_HEADERS = [
  "年份",
  "年份可信度",
  "写作地",
  "place_id",
  "地点可信度",
  "类型",
  "诗",
  "一句",
] as const;

const FORBIDDEN_POEM_SECTIONS = ["释义", "译文", "赏析", "注释"] as const;

// 导出 id 会直接拼进产物文件名，限定字符集以防路径穿越。
const SAFE_ID_PATTERN = /^[a-z0-9][a-z0-9_]*$/;

function sortChinese(a: string, b: string): number {
  return a.localeCompare(b, "zh-Hans-CN");
}

// 目录扫描：按文件名排序保证结果确定；目录不存在返回 null（视为 0 个，不报错）。
async function listMarkdownFileNames(dirPath: string): Promise<string[] | null> {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
      .map((entry) => entry.name)
      .sort(sortChinese);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

// 与 readMarkdownPage 同语义，额外返回正文在文件中的起始行偏移，
// 用于校验错误信息给出文件真实行号（不改动 readMarkdownPage 的既有签名/行为）。
async function readMarkdownPageWithLineOffset(pagePath: string, rootDir: string = ROOT) {
  const absolutePath = path.join(rootDir, pagePath);
  const content = await readFile(absolutePath, "utf8");
  const { frontmatter, body } = parseFrontmatter(content);
  const sections = parseMarkdownSections(body);
  const bodyLineOffset = content.slice(0, content.length - body.length).split("\n").length - 1;
  return { absolutePath, frontmatter, body, sections, bodyLineOffset };
}

function frontmatterString(record: FrontmatterRecord, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value.trim() : "";
}

function frontmatterStringArray(record: FrontmatterRecord, key: string): string[] {
  const value = record[key];
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === "string" && value.trim()) {
    return [value.trim()];
  }
  return [];
}

function parseCoordinate(value: FrontmatterValue): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function findHeadingBodyLineIndex(body: string, heading: string): number {
  const lines = body.split("\n");
  return lines.findIndex((line) => {
    const match = line.match(/^##\s+(.+)$/);
    return Boolean(match) && match![1].trim() === heading;
  });
}

// 小节内表格行的正文行下标（0 起），与 parseMarkdownTable 的取行规则一致。
function tableBodyLineIndexes(body: string, heading: string): number[] {
  const lines = body.split("\n");
  let inside = false;
  const indexes: number[] = [];
  lines.forEach((line, index) => {
    const match = line.match(/^##\s+(.+)$/);
    if (match) {
      inside = match[1].trim() === heading;
      return;
    }
    if (inside && line.trim().startsWith("|")) indexes.push(index);
  });
  return indexes;
}

function parseFootprintCertainty(
  rawValue: string,
  relPath: string,
  lineNumber: number,
  column: string,
): FootprintCertainty {
  const value = rawValue.trim();
  if (value === "high" || value === "medium" || value === "low") return value;
  throw new Error(
    `${relPath}:${lineNumber}: 「${column}」只能是 high / medium / low，实际 "${rawValue}"。`,
  );
}

// 地点索引：按 place_id 建坐标索引。缺 lat/lng 的地点不进索引（唯一来源是地点页，
// 站点行不写坐标，避免两处漂移）。
async function buildPlaceIndex(rootDir: string): Promise<Map<string, PlaceIndexEntry>> {
  const directory = path.join(rootDir, "wiki/entities/places");
  const fileNames = await listMarkdownFileNames(directory);
  const index = new Map<string, PlaceIndexEntry>();
  if (!fileNames) return index;

  for (const fileName of fileNames) {
    const relPath = `wiki/entities/places/${fileName}`;
    const page = await readMarkdownPageWithLineOffset(relPath, rootDir);
    const lng = parseCoordinate(page.frontmatter.lng);
    const lat = parseCoordinate(page.frontmatter.lat);
    if (lng === null || lat === null) continue;

    const placeId = frontmatterString(page.frontmatter, "id");
    if (!placeId) {
      // 与足迹无关的地点页缺 id 不应拖垮整条导出；站点引用时会在人物页校验处报错。
      console.warn(`[export] 地点页有坐标但缺少 id，未进地点索引：${relPath}`);
      continue;
    }
    if (index.has(placeId)) {
      throw new Error(`${relPath}: 地点 id "${placeId}" 重复，地点索引必须唯一。`);
    }

    index.set(placeId, {
      place_id: placeId,
      name: frontmatterString(page.frontmatter, "name") || frontmatterString(page.frontmatter, "title"),
      map_label: frontmatterString(page.frontmatter, "map_label"),
      modern_location: frontmatterString(page.frontmatter, "modern_location"),
      lng,
      lat,
      certainty: frontmatterString(page.frontmatter, "certainty"),
    });
  }

  return index;
}

// 诗页编译（spec §2.1 / §3.1）。fail-closed：任何结构偏差直接抛错，带文件路径与行号。
async function compilePoemPages(rootDir: string): Promise<Map<string, CompiledPoem>> {
  const directory = path.join(rootDir, "wiki/entities/poems");
  const fileNames = await listMarkdownFileNames(directory);
  const poems = new Map<string, CompiledPoem>();
  if (!fileNames) return poems;

  for (const fileName of fileNames) {
    const relPath = `wiki/entities/poems/${fileName}`;
    const page = await readMarkdownPageWithLineOffset(relPath, rootDir);
    const { frontmatter, body, sections, bodyLineOffset } = page;
    const lineOf = (bodyLineIndex: number) =>
      bodyLineIndex >= 0 ? bodyLineOffset + bodyLineIndex + 1 : bodyLineOffset + 1;

    if (frontmatter.type !== "poem") {
      throw new Error(`${relPath}: type 必须是 "poem"，实际 ${JSON.stringify(frontmatter.type)}。`);
    }

    const poemId = frontmatterString(frontmatter, "id");
    if (!poemId.startsWith("poem_")) {
      throw new Error(`${relPath}: id 必须以 poem_ 开头，实际 "${poemId}"。`);
    }
    if (!SAFE_ID_PATTERN.test(poemId)) {
      throw new Error(`${relPath}: id 只能包含小写字母/数字/下划线，实际 "${poemId}"。`);
    }

    const title = frontmatterString(frontmatter, "title");
    if (!title) throw new Error(`${relPath}: title 不能为空。`);

    const authorId = frontmatterString(frontmatter, "author_id");
    if (!authorId) throw new Error(`${relPath}: author_id 不能为空。`);

    const authorName = frontmatterString(frontmatter, "author");
    if (!authorName) throw new Error(`${relPath}: author 不能为空（用于导出的 author_name）。`);

    const baseText = frontmatterString(frontmatter, "base_text");
    if (!baseText) throw new Error(`${relPath}: base_text 不能为空（须写明底本与核对状态）。`);

    // 正文之外只允许「## 原文」：注释/译文/赏析小节一律失败（ADR 0001，
    // spec §2.1「正文之外只允许 ## 原文 一个小节」）。
    for (const forbidden of FORBIDDEN_POEM_SECTIONS) {
      if (sections.has(forbidden)) {
        throw new Error(
          `${relPath}:${lineOf(findHeadingBodyLineIndex(body, forbidden))}: ` +
            `出现禁止小节「## ${forbidden}」——诗页只收原文，释义/译文/赏析/注释不得入库。`,
        );
      }
    }

    const extraSections = [...sections.keys()].filter(
      (heading) => heading !== "__intro__" && heading !== "原文",
    );
    if (extraSections.length > 0) {
      const heading = extraSections[0];
      throw new Error(
        `${relPath}:${lineOf(findHeadingBodyLineIndex(body, heading))}: ` +
          `正文之外只允许「## 原文」一个小节，出现多余小节：` +
          extraSections.map((name) => `## ${name}`).join("、") +
          "。",
      );
    }

    if (!sections.has("原文")) {
      throw new Error(`${relPath}: 缺少「## 原文」小节。`);
    }

    // 一行一句，去空行，保留原文标点。
    const lines = (sections.get("原文") ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      throw new Error(
        `${relPath}:${lineOf(findHeadingBodyLineIndex(body, "原文"))}: 「## 原文」正文为空。`,
      );
    }

    if (poems.has(poemId)) {
      throw new Error(`${relPath}: 诗 id "${poemId}" 重复，诗页 id 必须唯一。`);
    }

    const tags = assertTags(relPath, frontmatterStringArray(frontmatter, "tags"), POEM_TAGS, "诗页");
    if (!tags.includes("诗文")) {
      throw new Error(`${relPath}: 诗页的 tags 必须包含「诗文」（ADR 0015）。`);
    }

    poems.set(poemId, {
      poem_id: poemId,
      title,
      author_id: authorId,
      author_name: authorName,
      base_text: baseText,
      lines,
      tags,
    });
  }

  return poems;
}

// 人物足迹编译（spec §2.2 / §3.2）。
// 只编译「含 ## 足迹 小节或含 poem_ids 字段」的人物页，其余跳过（不报错）。
async function compileFootprintPages(
  rootDir: string,
  placeIndex: Map<string, PlaceIndexEntry>,
  poems: Map<string, CompiledPoem>,
): Promise<CompiledFootprint[]> {
  const directory = path.join(rootDir, "wiki/entities/people");
  const fileNames = await listMarkdownFileNames(directory);
  const footprints: CompiledFootprint[] = [];
  if (!fileNames) return footprints;

  const seenPersonIds = new Set<string>();

  for (const fileName of fileNames) {
    const relPath = `wiki/entities/people/${fileName}`;
    const page = await readMarkdownPageWithLineOffset(relPath, rootDir);
    const { frontmatter, body, sections, bodyLineOffset } = page;

    // 是否编译：只认「## 足迹」小节或 poem_ids 字段；其余人物页跳过（不报错）。
    const hasFootprintSection = sections.has("足迹");
    const hasPoemIdsField = Object.prototype.hasOwnProperty.call(frontmatter, "poem_ids");
    if (!hasFootprintSection && !hasPoemIdsField) continue;

    // 进入编译的页面必须声明 type: person（写错/漏写不得静默丢弃）。
    if (frontmatter.type !== "person") {
      throw new Error(
        `${relPath}: 含「## 足迹」/ poem_ids 的页面 type 必须是 "person"，` +
          `实际 ${JSON.stringify(frontmatter.type)}。`,
      );
    }

    const lineOf = (bodyLineIndex: number) =>
      bodyLineIndex >= 0 ? bodyLineOffset + bodyLineIndex + 1 : bodyLineOffset + 1;

    const personId = frontmatterString(frontmatter, "id");
    if (!personId) throw new Error(`${relPath}: 人物页缺少 id。`);
    if (!SAFE_ID_PATTERN.test(personId)) {
      throw new Error(`${relPath}: id 只能包含小写字母/数字/下划线，实际 "${personId}"。`);
    }
    if (seenPersonIds.has(personId)) {
      throw new Error(`${relPath}: 人物 id "${personId}" 重复。`);
    }
    seenPersonIds.add(personId);

    const name = frontmatterString(frontmatter, "name");
    if (!name) throw new Error(`${relPath}: name 不能为空。`);

    const lifespan = frontmatterString(frontmatter, "lifespan");
    if (!lifespan) throw new Error(`${relPath}: lifespan 不能为空（抽屉身份行需要）。`);

    const dynastyLabel = frontmatterString(frontmatter, "dynasty_label");
    if (!dynastyLabel) {
      throw new Error(`${relPath}: dynasty_label 不能为空（抽屉身份行需要）。`);
    }

    const aliases = [...new Set(frontmatterStringArray(frontmatter, "aliases"))];
    const courtesyName = frontmatterString(frontmatter, "courtesy_name");

    // search_keys = name ∪ courtesy_name ∪ aliases，去重保序，首项必须是 name。
    const searchKeys: string[] = [];
    for (const key of [name, courtesyName, ...aliases]) {
      if (key && !searchKeys.includes(key)) searchKeys.push(key);
    }

    const poemIds = [...new Set(frontmatterStringArray(frontmatter, "poem_ids"))];
    for (const poemId of poemIds) {
      const poem = poems.get(poemId);
      if (!poem) {
        throw new Error(
          `${relPath}: poem_ids 引用了未导出的诗 "${poemId}"（检查 entities/poems 是否存在该页）。`,
        );
      }
      if (poem.author_id !== personId) {
        throw new Error(
          `${relPath}: poem_ids 中的 "${poemId}" 作者是 ${poem.author_id}，与本页 ${personId} 不一致。`,
        );
      }
    }

    const stops: CompiledStop[] = [];

    if (hasFootprintSection) {
      const sectionText = sections.get("足迹") ?? "";
      const headingLine = lineOf(findHeadingBodyLineIndex(body, "足迹"));
      const tableLineIndexes = tableBodyLineIndexes(body, "足迹");

      if (tableLineIndexes.length === 0) {
        throw new Error(`${relPath}:${headingLine}: 「## 足迹」下没有表格。`);
      }

      // 列名必须逐字匹配且顺序固定（缺失/多余都失败，并列出实际表头）。
      const headerLine = tableLineIndexes[0];
      const tableLines = sectionText
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.startsWith("|"));
      const actualHeaders = tableLines[0]
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim());
      const headersMatch =
        actualHeaders.length === FOOTPRINT_TABLE_HEADERS.length &&
        FOOTPRINT_TABLE_HEADERS.every((header, index) => actualHeaders[index] === header);

      if (!headersMatch) {
        throw new Error(
          `${relPath}:${lineOf(headerLine)}: 「## 足迹」表头必须逐字为 ` +
            `[${FOOTPRINT_TABLE_HEADERS.join(" | ")}]，实际 [${actualHeaders.join(" | ")}]。`,
        );
      }

      let rows: Array<Record<string, string>>;
      try {
        rows = parseMarkdownTable(sectionText);
      } catch (error) {
        throw new Error(
          `${relPath}:${headingLine}: 「## 足迹」表格解析失败：${(error as Error).message}`,
        );
      }

      let previousYear: number | null = null;

      rows.forEach((row, index) => {
        const rowLine = lineOf(tableLineIndexes[index + 2] ?? tableLineIndexes[tableLineIndexes.length - 1]);

        const rawYear = (row["年份"] ?? "").trim();
        if (!/^-?\d+$/.test(rawYear)) {
          throw new Error(`${relPath}:${rowLine}: 「年份」必须是整数，实际 "${rawYear}"。`);
        }
        const year = Number(rawYear);
        if (!Number.isSafeInteger(year)) {
          throw new Error(`${relPath}:${rowLine}: 「年份」超出安全整数范围："${rawYear}"。`);
        }
        if (previousYear !== null && year <= previousYear) {
          throw new Error(
            `${relPath}:${rowLine}: 站点必须按年份严格升序且不重复，` +
              `${year} 不大于上一站 ${previousYear}。`,
          );
        }
        previousYear = year;

        const yearCertainty = parseFootprintCertainty(
          row["年份可信度"] ?? "",
          relPath,
          rowLine,
          "年份可信度",
        );
        const placeCertainty = parseFootprintCertainty(
          row["地点可信度"] ?? "",
          relPath,
          rowLine,
          "地点可信度",
        );

        const kindRaw = (row["类型"] ?? "").trim();
        if (kindRaw !== "诗文站" && kindRaw !== "骨架站") {
          throw new Error(
            `${relPath}:${rowLine}: 「类型」只能是 诗文站 / 骨架站，实际 "${kindRaw}"。`,
          );
        }

        const poemCell = (row["诗"] ?? "").trim();
        let poemId: string | null = null;
        if (kindRaw === "诗文站") {
          if (!poemCell) {
            throw new Error(`${relPath}:${rowLine}: 诗文站的「诗」列不能为空。`);
          }
          const poem = poems.get(poemCell);
          if (!poem) {
            throw new Error(
              `${relPath}:${rowLine}: 「诗」引用了未导出的诗 "${poemCell}"。`,
            );
          }
          if (poem.author_id !== personId) {
            throw new Error(
              `${relPath}:${rowLine}: 诗 "${poemCell}" 的作者是 ${poem.author_id}，` +
                `与本页 ${personId} 不一致。`,
            );
          }
          if (!poemIds.includes(poemCell)) {
            throw new Error(
              `${relPath}:${rowLine}: 站点引用的诗 "${poemCell}" 未出现在本页 poem_ids 里` +
                `（spec §2.2：poem_ids 必须与诗页 id 逐一对应）。`,
            );
          }
          poemId = poemCell;
        } else if (poemCell !== "—") {
          throw new Error(
            `${relPath}:${rowLine}: 骨架站的「诗」列必须写「—」，实际 "${poemCell}"。`,
          );
        }

        const placeId = (row["place_id"] ?? "").trim();
        if (!placeId) {
          throw new Error(`${relPath}:${rowLine}: 「place_id」不能为空。`);
        }
        const place = placeIndex.get(placeId);
        if (!place) {
          throw new Error(
            `${relPath}:${rowLine}: place_id "${placeId}" 不在地点索引里` +
              `（检查 entities/places 是否存在该页且有 lat/lng）。`,
          );
        }
        if (!inBbox(place.lng, place.lat)) {
          throw new Error(
            `${relPath}:${rowLine}: 地点 ${placeId} 坐标越界 ` +
              `(lng=${place.lng}, lat=${place.lat})，须满足 18≤lat≤54、73≤lng≤135。`,
          );
        }

        const line = (row["一句"] ?? "").trim();
        if (!line) {
          throw new Error(`${relPath}:${rowLine}: 「一句」不能为空。`);
        }

        stops.push({
          order: stops.length + 1,
          year,
          year_certainty: yearCertainty,
          kind: kindRaw === "诗文站" ? "poem" : "narrative",
          poem_id: poemId,
          line,
          place: {
            place_id: place.place_id,
            name: place.name,
            lng: place.lng,
            lat: place.lat,
          },
          place_certainty: placeCertainty,
          // 年份不可考（low）的站只进诗单，不参与连线（ADR 0002）。
          connects: yearCertainty !== "low",
        });
      });
    }

    footprints.push({
      person_id: personId,
      name,
      aliases,
      search_keys: searchKeys,
      lifespan,
      dynasty_label: dynastyLabel,
      has_footprint: stops.length > 0,
      poem_ids: poemIds,
      stops,
      // §3.3 的纯函数按扁平坐标工作；站点 JSON 里坐标只在 place 下（唯一来源）。
      route: buildFootprintRoute(
        stops.map((stop) => ({
          year: stop.year,
          connects: stop.connects,
          lng: stop.place.lng,
          lat: stop.place.lat,
        })),
      ),
    });
  }

  return footprints.sort((a, b) => sortChinese(a.person_id, b.person_id));
}

// 反向回填：站点引用的诗补 writing_year / year_certainty / writing_place /
// place_certainty；没有站点引用的诗不带这四个键（键直接不出现，不写 null）。
// 诗目与系年表 → 诗的系年（SPEC 0005）：诗目表是诗页年份的**唯一权威**。
// 「足迹=不进」的行同样回填**年份**（写作地仍只由足迹站点提供）。
// 表头/列数/单表逐字校验与 verify 侧同一口径：表头写错必须硬失败，
// 否则年份会静默变成 null，诗又回到「全堆末尾」的老症状。

type CatalogStamp = {
  year: number | null;
  year_certainty: FootprintCertainty | null;
  place_id: string | null;
};

async function compilePoemCatalogStamps(
  rootDir: string,
  placeIndex: Map<string, PlaceIndexEntry>,
): Promise<Map<string, CatalogStamp>> {
  const stamps = new Map<string, CatalogStamp>();
  const directory = path.join(rootDir, "wiki/sources");
  const fileNames = await listMarkdownFileNames(directory);
  if (!fileNames) return stamps;

  for (const fileName of fileNames) {
    if (!fileName.endsWith("-诗目与系年.md")) continue;
    const relPath = `wiki/sources/${fileName}`;
    const page = await readMarkdownPageWithLineOffset(relPath, rootDir);
    const { body, sections, bodyLineOffset } = page;
    const section = sections.get("诗目与系年");
    if (!section) continue;

    const headingBodyLine = findHeadingBodyLineIndex(body, "诗目与系年");
    const lineOf = (bodyLineIndex: number) =>
      bodyLineIndex >= 0 ? bodyLineOffset + bodyLineIndex + 1 : bodyLineOffset + 1;

    const tableLineIndexes = tableBodyLineIndexes(body, "诗目与系年");
    if (tableLineIndexes.length === 0) {
      throw new Error(
        `${relPath}:${lineOf(headingBodyLine)}: 「## 诗目与系年」下没有表格。`,
      );
    }

    const tableLines = section
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("|"));
    const separatorCount = tableLines.filter((line) => /^\|[\s:|-]+\|$/.test(line)).length;
    if (separatorCount > 1) {
      throw new Error(
        `${relPath}:${lineOf(tableLineIndexes[0])}: 「## 诗目与系年」只允许一张表，实际 ${separatorCount} 张。`,
      );
    }

    const actualHeaders = tableLines[0]
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    const headersMatch =
      actualHeaders.length === POEM_CATALOG_HEADERS.length &&
      POEM_CATALOG_HEADERS.every((header, index) => actualHeaders[index] === header);
    if (!headersMatch) {
      throw new Error(
        `${relPath}:${lineOf(tableLineIndexes[0])}: 「## 诗目与系年」表头必须逐字为 ` +
          `[${POEM_CATALOG_HEADERS.join(" | ")}]，实际 [${actualHeaders.join(" | ")}]。`,
      );
    }

    let rows: Array<Record<string, string>>;
    try {
      rows = parseMarkdownTable(section);
    } catch (error) {
      throw new Error(
        `${relPath}:${lineOf(tableLineIndexes[0])}: 「## 诗目与系年」表格解析失败：${(error as Error).message}`,
      );
    }

    rows.forEach((row, index) => {
      const rowLine = lineOf(
        tableLineIndexes[index + 2] ?? tableLineIndexes[tableLineIndexes.length - 1],
      );
      const poemId = (row["poem_id"] ?? "").trim();
      if (!poemId || poemId === "—") return; // 骨架站行

      const rawYear = (row["年份"] ?? "").trim();
      const rawCertainty = (row["年份可信度"] ?? "").trim();
      const rawPlaceId = (row["place_id"] ?? "").trim();

      let year: number | null;
      let yearCertainty: FootprintCertainty | null;
      if (rawYear === "—") {
        if (rawCertainty !== "—") {
          throw new Error(
            `${relPath}:${rowLine}: 年份为「—」时「年份可信度」也必须写「—」，实际 "${rawCertainty}"。`,
          );
        }
        year = null;
        yearCertainty = null;
      } else {
        if (!/^-?\d+$/.test(rawYear)) {
          throw new Error(
            `${relPath}:${rowLine}: 诗 "${poemId}" 的年份必须是整数或「—」，实际 "${rawYear}"。`,
          );
        }
        year = Number(rawYear);
        yearCertainty = parseFootprintCertainty(rawCertainty, relPath, rowLine, "年份可信度");
      }

      const placeId = rawPlaceId === "—" || rawPlaceId === "" ? null : rawPlaceId;
      if (placeId && !placeIndex.has(placeId)) {
        throw new Error(
          `${relPath}:${rowLine}: place_id "${placeId}" 不在地点索引里` +
            `（检查 entities/places 是否缺页或缺 id）。`,
        );
      }

      if (stamps.has(poemId)) {
        throw new Error(
          `${relPath}:${rowLine}: 诗 "${poemId}" 重复登记` +
            `（同一张表内重复行或跨表重复），系年必须唯一。`,
        );
      }

      stamps.set(poemId, { year, year_certainty: yearCertainty, place_id: placeId });
    });
  }

  return stamps;
}

function buildPoemOutputs(
  poems: Map<string, CompiledPoem>,
  footprints: CompiledFootprint[],
  placeIndex: Map<string, PlaceIndexEntry>,
  catalogStamps: Map<string, CatalogStamp>,
): Array<Record<string, unknown>> {
  const stopStamps = new Map<
    string,
    {
      year: number;
      year_certainty: FootprintCertainty;
      place_id: string;
      place_certainty: FootprintCertainty;
      person_id: string;
    }
  >();

  for (const footprint of footprints) {
    for (const stop of footprint.stops) {
      if (!stop.poem_id) continue;
      const existing = stopStamps.get(stop.poem_id);
      if (existing) {
        throw new Error(
          `诗 "${stop.poem_id}" 被多个足迹站点引用` +
            `（${existing.person_id} 与 ${footprint.person_id}），写作时地必须唯一。`,
        );
      }
      stopStamps.set(stop.poem_id, {
        year: stop.year,
        year_certainty: stop.year_certainty,
        place_id: stop.place.place_id,
        place_certainty: stop.place_certainty,
        person_id: footprint.person_id,
      });
    }
  }

  // 诗目表与足迹表对同一首诗必须给出一致的年份与写作地，否则各说各话。
  for (const poem of poems.values()) {
    if (!stopStamps.has(poem.poem_id)) continue;
    if (!catalogStamps.has(poem.poem_id)) {
      throw new Error(
        `诗 "${poem.poem_id}"（${poem.title}）已进足迹，但诗目与系年表里没有这一行；` +
          `诗目表是诗页系年的唯一权威，必须逐首登记。`,
      );
    }
  }

  for (const [poemId, catalog] of catalogStamps) {
    const fromStop = stopStamps.get(poemId);
    if (!fromStop) continue;
    if (catalog.year === null) {
      throw new Error(
        `诗 "${poemId}" 已进足迹（${fromStop.year} 年），但诗目表「年份」写的是「—」；` +
          `诗目表是诗页系年的唯一权威，必须给出年份。`,
      );
    }
    const yearConflict = catalog.year !== fromStop.year;
    const placeConflict =
      catalog.place_id !== null && catalog.place_id !== fromStop.place_id;
    if (yearConflict || placeConflict) {
      throw new Error(
        `诗 "${poemId}" 的系年在诗目表与足迹表不一致：` +
          `《${poems.get(poemId)?.title ?? poemId}》诗目表 ${catalog.year ?? "—"} 年 / ${catalog.place_id ?? "—"}，` +
          `足迹表 ${fromStop.year} 年 / ${fromStop.place_id}。`,
      );
    }
  }

  return [...poems.keys()].sort(sortChinese).map((poemId) => {
    const poem = poems.get(poemId)!;
    const fromStop = stopStamps.get(poemId);
    const fromCatalog = catalogStamps.get(poemId);
    // 年份以诗目表为准（SPEC 0005：不成站的诗也要有年份）；缺失时退回足迹表。
    const year = fromCatalog?.year ?? fromStop?.year ?? null;
    const yearCertainty =
      fromCatalog?.year_certainty ?? fromStop?.year_certainty ?? null;

    const output: Record<string, unknown> = {
      poem_id: poem.poem_id,
      title: poem.title,
      author_id: poem.author_id,
      author_name: poem.author_name,
      base_text: poem.base_text,
      lines: poem.lines,
      tags: poem.tags,
    };

    if (year !== null) {
      output.writing_year = year;
      output.year_certainty = yearCertainty;
    }

    // 写作地只由足迹站点提供：诗目表没有「地点可信度」列，非站诗不编造地点可信度。
    if (fromStop) {
      const place = placeIndex.get(fromStop.place_id);
      if (!place) {
        throw new Error(`诗 "${poemId}" 的写作地 ${fromStop.place_id} 不在地点索引里。`);
      }
      output.writing_place = {
        place_id: place.place_id,
        name: place.name,
        modern_location: place.modern_location,
        lng: place.lng,
        lat: place.lat,
      };
      output.place_certainty = fromStop.place_certainty;
    } else if (fromCatalog?.place_id) {
      const place = placeIndex.get(fromCatalog.place_id);
      if (!place) {
        throw new Error(`诗 "${poemId}" 的写作地 ${fromCatalog.place_id} 不在地点索引里。`);
      }
      // 诗目与系年表只有 8 列、没有「地点可信度」，所以非站诗写写作地但不写
      // 地点可信度（schema 里两者都是可选的），不编造一个可信度出来。
      output.writing_place = {
        place_id: place.place_id,
        name: place.name,
        modern_location: place.modern_location,
        lng: place.lng,
        lat: place.lat,
      };
    }


    try {
      return poemOutputSchema.parse(output) as Record<string, unknown>;
    } catch (error) {
      failWithContext(`${poemId}.json`, error);
    }
  });
}

// 编译并写入 staging：文件按 id 排序，JSON 与既有产物同格式（2 空格 + 尾换行）。
async function compileFootprintArtifacts(
  rootDir: string,
  outputDir: string,
): Promise<{ poemCount: number; footprintCount: number; personIds: string[] }> {
  const placeIndex = await buildPlaceIndex(rootDir);
  const poems = await compilePoemPages(rootDir);
  const footprints = await compileFootprintPages(rootDir, placeIndex, poems);
  const catalogStamps = await compilePoemCatalogStamps(rootDir, placeIndex);
  const poemOutputs = buildPoemOutputs(poems, footprints, placeIndex, catalogStamps);

  for (const poem of poemOutputs) {
    await writeFile(
      path.join(outputDir, `${poem.poem_id}.json`),
      `${JSON.stringify(poem, null, 2)}\n`,
      "utf8",
    );
  }

  for (const footprint of footprints) {
    let output: unknown;
    try {
      output = personOutputSchema.parse(footprint);
    } catch (error) {
      failWithContext(`${footprint.person_id}.json`, error);
    }
    await writeFile(
      path.join(outputDir, `${footprint.person_id}.json`),
      `${JSON.stringify(output, null, 2)}\n`,
      "utf8",
    );
  }

  return {
    poemCount: poemOutputs.length,
    footprintCount: footprints.length,
    personIds: footprints.map((entry) => entry.person_id),
  };
}

export async function exportHistory(options: ExportOptions = {}): Promise<ExportResult> {
  const scope: CompileScope = options.scope ?? "all";
  const rootDir = options.wikiRoot ?? DEFAULT_WIKI_ROOT;
  const resolvedOutputDir = options.outputDir ?? path.join(rootDir, "06_Exports/json");
  const fs: PublishFs = { ...DEFAULT_PUBLISH_FS, ...options.publishFs };

  const outputParent = path.dirname(resolvedOutputDir);
  await mkdir(outputParent, { recursive: true });
  const stagingDir = await mkdtemp(path.join(outputParent, "export-stage-"));
  const lockPath = path.join(outputParent, ".export-lock");
  const ownerTag = `${process.pid}\n${new Date().toISOString()}\n${stagingDir}`;

  let lockHeld = false;
  let backupPreserved = false;
  let storyIds: string[] = [];
  let personIds: string[] = [];
  let poemCount = 0;
  let footprintCount = 0;
  let writtenFiles: string[] = [];

  try {
    if (scope === "all" || scope === "stories") {
      const workspace = await discoverWorkspace(rootDir);
      const timelinePage = await readMarkdownPage(
        "wiki/synthesis/curriculum/小星星历史时间线.md",
        rootDir,
      );
      const timelineRows = parseMarkdownTable(timelinePage.body);
      const readingEditions = await loadRegisteredReadingEditions(rootDir);

      const narrationByStoryId = new Map<string, NarrationStatus>();
      for (const config of workspace.stories) {
        const narrationStatus = await compileStory(
          config,
          workspace,
          timelineRows,
          stagingDir,
          rootDir,
          readingEditions,
        );
        narrationByStoryId.set(config.storyId, narrationStatus);
      }

      storyIds = workspace.stories.map((item) => item.storyId);
      await exportTimelineRail(timelineRows, narrationByStoryId, stagingDir);
      await exportPre403Milestones(rootDir, stagingDir);
    }

    if (scope === "all" || scope === "footprints") {
      const footprintArtifacts = await compileFootprintArtifacts(rootDir, stagingDir);
      poemCount = footprintArtifacts.poemCount;
      footprintCount = footprintArtifacts.footprintCount;
      personIds = footprintArtifacts.personIds;
    }

    writtenFiles = (await readdir(stagingDir)).sort();

    // ===== 发布阶段（受并发锁保护）=====
    await acquireExportLock(fs, lockPath, ownerTag);
    lockHeld = true;
    const backupDir = await fs.mkdtemp(path.join(outputParent, "export-backup-"));
    await publishOutputs(
      fs,
      resolvedOutputDir,
      stagingDir,
      backupDir,
      (fileName) => isExportNameInScope(fileName, scope),
    );
    await fs.rm(backupDir, { recursive: true, force: true });
  } catch (error) {
    if (error instanceof ExportRollbackIncompleteError) {
      backupPreserved = true;
    }
    throw error;
  } finally {
    await rm(stagingDir, { recursive: true, force: true });
    if (lockHeld && !backupPreserved) {
      await releaseExportLock(fs, lockPath, ownerTag);
    }
  }

  return {
    scope,
    outputDir: resolvedOutputDir,
    counts: {
      stories: storyIds.length,
      poems: poemCount,
      footprints: footprintCount,
    },
    storyIds,
    personIds,
    writtenFiles,
  };
}

export { ExportRollbackIncompleteError, failWithContext, isGeneratedExportName };
