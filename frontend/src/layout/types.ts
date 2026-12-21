import type { IndicatorKind } from "@/store/contentOps";
import type { LineStyle, Topic } from "@/types/sheet";

export interface Size {
  width: number;
  height: number;
}

/** Axis-aligned box, (x, y) is the top-left corner in world coordinates. */
export interface Box extends Size {
  x: number;
  y: number;
}

/** Where each piece of a topic's content sits, relative to the topic box's top-left. */
export interface ContentLayout {
  /** The text block (its lines start at text.y). */
  text: Box;
  markers: (Box & { id: string })[];
  indicators: (Box & { kind: IndicatorKind })[];
  labels: (Box & { text: string })[];
  image: Box | null;
  equation: (Box & { html: string; error: string | null }) | null;
}

export interface TopicMeasure extends Size {
  lines: string[];
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
  padX: number;
  padY: number;
  content: ContentLayout;
}

export type MeasureFn = (topic: Topic, depth: number) => TopicMeasure;

/** Which way a topic's children grow from it. */
export type Direction = "right" | "left" | "down" | "up";

/** The axis a topic's siblings are lined up along. */
export type Axis = "x" | "y";

/** branch: parent→child line; spine/grid: structure decorations (timeline axis, table lines). */
export type ConnectorKind = "branch" | "spine" | "grid" | "summary" | "callout";

export interface Connector {
  /** Usually the child topic id; decorations use a prefixed id (e.g. "grid:t_root"). */
  id: string;
  from: string;
  to: string;
  path: string;
  depth: number;
  kind: ConnectorKind;
  /** A closed shape to fill rather than a line to stroke (tapered branches). */
  filled?: boolean;
}

export interface LayoutOptions {
  /** Vertical gap between sibling subtrees. */
  siblingGap: number;
  /** Horizontal gap between a topic and its children. */
  levelGap: number;
  /** Gap between the central topic and main topics. */
  rootGap: number;
  /** A topic's own branch line style (for the lines to its children), if it sets one. */
  lineStyleOf?: (id: string) => LineStyle | undefined;
  /** The theme's line style, used by mind maps (other structures have their own look). */
  defaultLineStyle?: LineStyle;
}

export const DEFAULT_LAYOUT_OPTIONS: LayoutOptions = { siblingGap: 14, levelGap: 36, rootGap: 64 };

export interface BoundaryGeom {
  id: string;
  box: Box;
  /** Height of the title strip at the top (0 when there is no title). */
  titleHeight: number;
}

export interface RelationshipGeom {
  id: string;
  start: { x: number; y: number };
  end: { x: number; y: number };
  c1: { x: number; y: number };
  c2: { x: number; y: number };
  /** Centres of the two topics: control points are stored relative to these. */
  anchors: [{ x: number; y: number }, { x: number; y: number }];
  mid: { x: number; y: number };
  path: string;
}

export interface LayoutResult {
  boxes: Map<string, Box>;
  measures: Map<string, TopicMeasure>;
  depths: Map<string, number>;
  directions: Map<string, Direction>;
  siblingAxes: Map<string, Axis>;
  connectors: Connector[];
  boundaries: BoundaryGeom[];
  relationships: RelationshipGeom[];
  bounds: Box;
}
