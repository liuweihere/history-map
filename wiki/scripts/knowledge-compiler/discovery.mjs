// Frontmatter-based auto-discovery for the Knowledge Compiler.
// Replaces hardcoded PERSON/FACTION/PLACE_FILE_BY_ID and STORY_CONFIGS registries.

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parseFrontmatter } from "./markdown.mjs";

const STORY_ID_PATTERN = /^story_\d{3}_[a-z0-9_]+$/;

async function listMarkdownRelPaths(rootDir, relDir) {
  const absDir = path.join(rootDir, relDir);
  let entries;
  try {
    entries = await readdir(absDir, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === "ENOENT") return [];
    throw error;
  }
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => `${relDir}/${entry.name}`)
    .sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
}

async function indexById(rootDir, relDir, kind, { requireId = true } = {}) {
  const relPaths = await listMarkdownRelPaths(rootDir, relDir);
  const byId = new Map();
  for (const relPath of relPaths) {
    const raw = await readFile(path.join(rootDir, relPath), "utf8");
    let frontmatter;
    try {
      ({ frontmatter } = parseFrontmatter(raw));
    } catch (error) {
      if (!requireId) continue;
      throw error;
    }
    const id = typeof frontmatter.id === "string" ? frontmatter.id.trim() : "";
    if (!id) {
      if (!requireId) continue;
      throw new Error(`Discovery failed (${kind}): ${relPath} missing frontmatter id.`);
    }
    const prev = byId.get(id);
    if (prev) {
      throw new Error(
        `Discovery failed (${kind}): duplicate id "${id}" in ${prev.relPath} and ${relPath}.`,
      );
    }
    byId.set(id, { relPath, frontmatter });
  }
  return byId;
}

async function indexByEventLink(rootDir, relDir, kind) {
  const relPaths = await listMarkdownRelPaths(rootDir, relDir);
  const byEvent = new Map();
  for (const relPath of relPaths) {
    const raw = await readFile(path.join(rootDir, relPath), "utf8");
    const { frontmatter } = parseFrontmatter(raw);
    const eventId = typeof frontmatter.event === "string" ? frontmatter.event.trim() : "";
    if (!eventId) {
      throw new Error(`Discovery failed (${kind}): ${relPath} missing frontmatter event link.`);
    }
    const prev = byEvent.get(eventId);
    if (prev) {
      throw new Error(
        `Discovery failed (${kind}): duplicate page for event "${eventId}" in ${prev.relPath} and ${relPath}.`,
      );
    }
    byEvent.set(eventId, { relPath, frontmatter });
  }
  return byEvent;
}

/**
 * Scan `rootDir/wiki` and build a verified workspace index for entities, sources, and story bundles.
 */
export async function discoverWorkspace(rootDir) {
  const [people, factions, places, sources, events, childStories, parentNotes, mapLayers] =
    await Promise.all([
      indexById(rootDir, "wiki/entities/people", "person", { requireId: false }),
      indexById(rootDir, "wiki/entities/factions", "faction", { requireId: false }),
      indexById(rootDir, "wiki/entities/places", "place", { requireId: false }),
      indexById(rootDir, "wiki/sources", "source", { requireId: false }),
      indexById(rootDir, "wiki/entities/events", "event", { requireId: true }),
      indexByEventLink(rootDir, "wiki/synthesis/child-stories", "child_story"),
      indexByEventLink(rootDir, "wiki/synthesis/parent-notes", "parent_note"),
      indexByEventLink(rootDir, "wiki/entities/map-layers", "map_layer"),
    ]);

  const toPathMap = (indexed) => {
    const map = {};
    for (const [id, entry] of indexed) map[id] = entry.relPath;
    return map;
  };

  const seenStoryIds = new Map();
  const stories = [];

  for (const [eventId, eventEntry] of events) {
    const storyId = typeof eventEntry.frontmatter.story_id === "string"
      ? eventEntry.frontmatter.story_id.trim()
      : "";
    if (!storyId) {
      throw new Error(
        `Discovery failed (story_id): ${eventEntry.relPath} (${eventId}) missing frontmatter story_id.`,
      );
    }
    if (!STORY_ID_PATTERN.test(storyId)) {
      throw new Error(
        `Discovery failed (story_id): ${eventEntry.relPath} invalid story_id "${storyId}" (expected story_NNN_slug).`,
      );
    }
    const prevStory = seenStoryIds.get(storyId);
    if (prevStory) {
      throw new Error(
        `Discovery failed (story_id): duplicate story_id "${storyId}" in ${prevStory} and ${eventEntry.relPath}.`,
      );
    }
    seenStoryIds.set(storyId, eventEntry.relPath);

    const childStory = childStories.get(eventId);
    const parentNote = parentNotes.get(eventId);
    const mapLayer = mapLayers.get(eventId);
    if (!childStory) {
      throw new Error(`Discovery failed (${storyId}): missing child_story page for event "${eventId}".`);
    }
    if (!parentNote) {
      throw new Error(`Discovery failed (${storyId}): missing parent_note page for event "${eventId}".`);
    }
    if (!mapLayer) {
      throw new Error(`Discovery failed (${storyId}): missing map_layer page for event "${eventId}".`);
    }

    const refIds = new Set();
    for (const entry of [eventEntry, childStory, parentNote, mapLayer]) {
      const refs = Array.isArray(entry.frontmatter.source_refs) ? entry.frontmatter.source_refs : [];
      for (const ref of refs) {
        if (typeof ref === "string" && ref.startsWith("source_")) {
          refIds.add(ref);
        }
      }
    }

    const sourcePageFiles = [];
    for (const sourceId of [...refIds].sort()) {
      const sourceEntry = sources.get(sourceId);
      if (sourceEntry) {
        sourcePageFiles.push(sourceEntry.relPath);
      }
    }

    stories.push({
      storyId,
      eventId,
      eventFile: eventEntry.relPath,
      childStoryFile: childStory.relPath,
      parentNoteFile: parentNote.relPath,
      mapLayerFile: mapLayer.relPath,
      sourcePageFiles,
      outputEventFile: `${eventId}.json`,
      outputStoryFile: `${storyId.replace(/_/g, "-")}.json`,
    });
  }

  for (const [eventId, entry] of childStories) {
    if (!events.has(eventId)) {
      throw new Error(`Discovery failed (orphan child_story): ${entry.relPath} references missing event "${eventId}".`);
    }
  }
  for (const [eventId, entry] of parentNotes) {
    if (!events.has(eventId)) {
      throw new Error(`Discovery failed (orphan parent_note): ${entry.relPath} references missing event "${eventId}".`);
    }
  }
  for (const [eventId, entry] of mapLayers) {
    if (!events.has(eventId)) {
      throw new Error(`Discovery failed (orphan map_layer): ${entry.relPath} references missing event "${eventId}".`);
    }
  }

  stories.sort((a, b) => a.storyId.localeCompare(b.storyId));

  return {
    personFileById: toPathMap(people),
    factionFileById: toPathMap(factions),
    placeFileById: toPathMap(places),
    sourceFileById: toPathMap(sources),
    stories,
  };
}
