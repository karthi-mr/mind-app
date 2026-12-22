/**
 * Sheet content model. Mirrors backend/app/schemas/sheet.py: keep the two in sync.
 * The backend rejects unknown fields, so a field added here must be added there too.
 */

export const SCHEMA_VERSION = 1;

export type StructureType =
  "mindmap" | "logic" | "org" | "tree" | "brace" | "timeline" | "fishbone" | "matrix" | "treeTable";

export type TopicShape =
  "rect" | "rounded" | "ellipse" | "capsule" | "diamond" | "underline" | "none";
export type LineStyle = "curved" | "straight" | "elbow" | "tapered";
export type DashStyle = "solid" | "dashed" | "dotted";

export interface Structure {
  type: StructureType;
  variant?: string | null;
}

/** Map-level choices layered over the theme; all optional. */
export interface ThemeOverrides {
  /** auto follows the app's light/dark mode. */
  mode?: "auto" | "light" | "dark";
  rainbow?: boolean;
  background?: string;
  pattern?: "dots" | "grid" | "lines" | "cross" | "none";
  compact?: boolean;
  siblingGap?: number;
  levelGap?: number;
}

export interface ThemeRef {
  id: string;
  overrides: ThemeOverrides;
}

export interface Point {
  x: number;
  y: number;
}

/** Sparse: only set fields are stored. */
export interface TopicStyle {
  shape?: TopicShape;
  fill?: string;
  borderColor?: string;
  borderWidth?: number;
  borderDash?: DashStyle;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  italic?: boolean;
  color?: string;
  textAlign?: "left" | "center" | "right";
  padding?: number;
  lineStyle?: LineStyle;
  lineColor?: string;
  lineWidth?: number;
  /** Manual wrap width in px; unset means auto-wrap at the theme's max width. */
  width?: number;
}

export interface NoteContent {
  html: string;
  text: string;
}

export interface TopicImage {
  src: string;
  width: number;
  height: number;
  attachmentId?: string | null;
  placement: "top" | "bottom" | "left" | "right";
}

export interface Hyperlink {
  kind: "url" | "topic" | "sheet" | "map";
  target: string;
}

export interface Repeat {
  every: number;
  unit: "day" | "week" | "month" | "year";
}

export interface TaskInfo {
  start?: string | null;
  due?: string | null;
  assignee?: string | null;
  progress?: number | null;
  done: boolean;
  /** A recurring task: ticking it done moves it to its next date instead. */
  repeat?: Repeat | null;
  /** Topics on this sheet whose tasks must finish first; ids that are gone are ignored. */
  after?: string[];
}

export type FieldKind = "text" | "number" | "date" | "choice" | "checkbox";
export type FieldValue = string | number | boolean;

/** A custom field of a sheet: a column every topic can have a value for. */
export interface FieldDef {
  id: string;
  name: string;
  kind: FieldKind;
  /** The choices of a "choice" field. */
  options: string[];
  /** A currency sign or a unit such as "h", for numbers. */
  unit: string;
  /** Numbers: a topic shows its own value plus everything under it. */
  total: boolean;
  /** Show the value on the topic in the map. */
  show: boolean;
}

export interface Comment {
  id: string;
  text: string;
  createdAt: string;
  /** On shared maps: who wrote it. */
  authorId?: string | null;
  authorName?: string | null;
  /** Ids of the people it @mentions. */
  mentions?: string[];
  /** A reply: the id of the comment that starts its thread. */
  replyTo?: string | null;
  /** On a thread's first comment: the thread is resolved. */
  resolved?: boolean;
}

export interface Topic {
  id: string;
  title: string;
  parentId: string | null;
  children: string[];
  collapsed: boolean;
  structureOverride: Structure | null;
  style: TopicStyle;
  notes: NoteContent | null;
  labels: string[];
  markers: string[];
  image: TopicImage | null;
  hyperlink: Hyperlink | null;
  attachments: string[];
  equation: string | null;
  task: TaskInfo | null;
  comments: Comment[];
  /** Custom field values by field id. Absent on topics saved before fields existed. */
  fields?: Record<string, FieldValue>;
  offset: Point | null;
  isFloating: boolean;
  position: Point | null;
}

export interface RelationshipStyle {
  color?: string;
  width?: number;
  dash?: DashStyle;
  arrowStart?: boolean;
  arrowEnd?: boolean;
}

export interface Relationship {
  id: string;
  from: string;
  to: string;
  label: string;
  controlPoints: Point[];
  style: RelationshipStyle;
}

export interface BoundaryStyle {
  fill?: string;
  borderColor?: string;
  borderDash?: DashStyle;
  shape?: "rounded" | "rect" | "wave";
}

export interface Boundary {
  id: string;
  parentId: string;
  range: [number, number];
  title: string;
  style: BoundaryStyle;
}

export interface Summary {
  id: string;
  parentId: string;
  range: [number, number];
  topicId: string;
}

export interface Callout {
  id: string;
  topicId: string;
  calloutTopicId: string;
}

export interface PitchSlide {
  id: string;
  topicId: string;
  hidden: boolean;
}

export interface BrainstormIdea {
  id: string;
  text: string;
  groupId: string | null;
}

export interface BrainstormGroup {
  id: string;
  title: string;
}

/** Ideas on the brainstorm board, before they are turned into branches. */
export interface Brainstorm {
  ideas: BrainstormIdea[];
  groups: BrainstormGroup[];
}

export interface SheetContent {
  schemaVersion: typeof SCHEMA_VERSION;
  rootTopicId: string;
  structure: Structure;
  theme: ThemeRef;
  topics: Record<string, Topic>;
  relationships: Relationship[];
  boundaries: Boundary[];
  summaries: Summary[];
  callouts: Callout[];
  pitch: { slides: PitchSlide[] };
  floatingTopicIds: string[];
  /** Absent on sheets saved before the board existed. */
  brainstorm?: Brainstorm;
  /** Custom field definitions. Absent on sheets saved before fields existed. */
  fields?: FieldDef[];
}

/** API envelope for one sheet (snake_case like the rest of the REST API). */
export interface SheetResponse {
  id: string;
  map_id: string;
  title: string;
  position: number;
  updated_at: string;
  revision: number;
  content: SheetContent;
}

export interface SheetSummary {
  id: string;
  map_id: string;
  title: string;
  position: number;
  updated_at: string;
}
