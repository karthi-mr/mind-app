/**
 * Upgrade sheet JSON to the current schemaVersion. Mirrors
 * backend/app/services/sheet_migrations.py; add a step here for every version bump.
 */
import { SCHEMA_VERSION, type SheetContent, type Topic } from "./sheet";

type Json = Record<string, unknown>;

export function defaultTopicFields(): Omit<Topic, "id" | "title"> {
  return {
    parentId: null,
    children: [],
    collapsed: false,
    structureOverride: null,
    style: {},
    notes: null,
    labels: [],
    markers: [],
    image: null,
    hyperlink: null,
    attachments: [],
    equation: null,
    task: null,
    comments: [],
    offset: null,
    isFloating: false,
    position: null,
  };
}

function v0ToV1(content: Json): Json {
  const topics = (content.topics ?? {}) as Record<string, Json>;
  const upgraded: Record<string, Json> = {};
  for (const [id, topic] of Object.entries(topics)) {
    upgraded[id] = { ...defaultTopicFields(), id, title: "", ...topic };
  }
  return {
    structure: { type: "mindmap", variant: "balanced" },
    theme: { id: "aurora-light", overrides: {} },
    relationships: [],
    boundaries: [],
    summaries: [],
    callouts: [],
    pitch: { slides: [] },
    floatingTopicIds: [],
    ...content,
    topics: upgraded,
    schemaVersion: 1,
  };
}

const MIGRATIONS: Record<number, (c: Json) => Json> = { 0: v0ToV1 };

export function migrateSheet(raw: unknown): SheetContent {
  let content = structuredClone(raw) as Json;
  let version = typeof content.schemaVersion === "number" ? content.schemaVersion : 0;
  if (version > SCHEMA_VERSION) {
    throw new Error(`This map uses a newer format (v${version}). Please update MindForge.`);
  }
  while (version < SCHEMA_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) throw new Error(`No migration from schema v${version}`);
    content = step(content);
    version += 1;
  }
  return content as unknown as SheetContent;
}
