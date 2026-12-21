/** Drawing for each marker id (see markerDefs.ts). */
import type { ReactElement } from "react";
import { COLORS, PRIORITY_COLORS } from "./markerDefs";

// ---- glyphs -------------------------------------------------------------------------------

function starPath(cx: number, cy: number, outer: number, inner: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
}

function pieWedge(pct: number): string {
  const a = (pct / 100) * Math.PI * 2;
  const x = 10 + 7 * Math.sin(a);
  const y = 10 - 7 * Math.cos(a);
  return `M10,10 L10,3 A7,7 0 ${pct > 50 ? 1 : 0} 1 ${x.toFixed(2)},${y.toFixed(2)} Z`;
}

const WHITE = "#ffffff";
const INK = "#3b3320";

function badge(color: string, inner: ReactElement): ReactElement {
  return (
    <>
      <circle cx={10} cy={10} r={9} fill={color} />
      {inner}
    </>
  );
}

const ARROW_PATHS: Record<string, string> = {
  up: "M10,5 L14.5,10 H11.5 V15 H8.5 V10 H5.5 Z",
  down: "M10,15 L14.5,10 H11.5 V5 H8.5 V10 H5.5 Z",
  left: "M5,10 L10,5.5 V8.5 H15 V11.5 H10 V14.5 Z",
  right: "M15,10 L10,5.5 V8.5 H5 V11.5 H10 V14.5 Z",
  "up-right": "M14.5,5.5 V11.5 L12.4,9.4 L7.3,14.5 L5.5,12.7 L10.6,7.6 L8.5,5.5 Z",
  "down-right": "M14.5,14.5 H8.5 L10.6,12.4 L5.5,7.3 L7.3,5.5 L12.4,10.6 L14.5,8.5 Z",
  both: "M4.5,10 L8,6.5 V8.6 H12 V6.5 L15.5,10 L12,13.5 V11.4 H8 V13.5 Z",
};

function arrowGlyph(name: string): ReactElement {
  if (name === "refresh") {
    return badge(
      "#3e63dd",
      <>
        <path d="M14,8.5 A4.5,4.5 0 1 0 14.3,11.8" fill="none" stroke={WHITE} strokeWidth={1.8} />
        <path d="M15.3,5.2 V9.3 H11.2 Z" fill={WHITE} />
      </>,
    );
  }
  return badge("#3e63dd", <path d={ARROW_PATHS[name] ?? ""} fill={WHITE} />);
}

function smileyGlyph(name: string): ReactElement {
  const face = name === "angry" ? "#f76b15" : "#f5c518";
  const eyes =
    name === "love" ? (
      <>
        <path
          d="M5.6,7.6 a1.2,1.2 0 0 1 2.2,0 a1.2,1.2 0 0 1 2.2,0 L7.8,10 Z"
          fill="#e5484d"
          transform="translate(-0.6,0)"
        />
        <path
          d="M10.6,7.6 a1.2,1.2 0 0 1 2.2,0 a1.2,1.2 0 0 1 2.2,0 L12.8,10 Z"
          fill="#e5484d"
          transform="translate(-0.4,0)"
        />
      </>
    ) : name === "laugh" ? (
      <path
        d="M5.8,8.4 l1.4,-1 l1.4,1 M11.4,8.4 l1.4,-1 l1.4,1"
        stroke={INK}
        strokeWidth={1.2}
        fill="none"
      />
    ) : (
      <>
        <circle cx={7.2} cy={8} r={1.1} fill={INK} />
        <circle cx={12.8} cy={8} r={1.1} fill={INK} />
      </>
    );
  const mouths: Record<string, ReactElement> = {
    happy: <path d="M6.5,11.8 Q10,15 13.5,11.8" stroke={INK} strokeWidth={1.3} fill="none" />,
    laugh: <path d="M6,11 H14 Q10,17 6,11 Z" fill={INK} />,
    neutral: <path d="M7,12.8 H13" stroke={INK} strokeWidth={1.3} />,
    sad: <path d="M6.8,14 Q10,11 13.2,14" stroke={INK} strokeWidth={1.3} fill="none" />,
    angry: (
      <path
        d="M6.8,14 Q10,11.6 13.2,14 M5.8,6 L8.6,7.2 M14.2,6 L11.4,7.2"
        stroke={INK}
        strokeWidth={1.3}
        fill="none"
      />
    ),
    surprised: <circle cx={10} cy={13} r={1.8} fill={INK} />,
    love: <path d="M6.5,11.8 Q10,15 13.5,11.8" stroke={INK} strokeWidth={1.3} fill="none" />,
  };
  return (
    <>
      <circle cx={10} cy={10} r={9} fill={face} />
      {eyes}
      {mouths[name]}
    </>
  );
}

function symbolGlyph(name: string): ReactElement | null {
  switch (name) {
    case "check":
      return badge(
        "#30a46c",
        <path d="M5.5,10.3 L8.6,13.2 L14.5,7" stroke={WHITE} strokeWidth={2} fill="none" />,
      );
    case "cross":
      return badge(
        "#e5484d",
        <path d="M6.6,6.6 L13.4,13.4 M13.4,6.6 L6.6,13.4" stroke={WHITE} strokeWidth={2} />,
      );
    case "question":
      return badge(
        "#3e63dd",
        <>
          <path
            d="M7.4,7.6 A2.7,2.7 0 1 1 11,10.1 Q10,10.6 10,12"
            stroke={WHITE}
            strokeWidth={1.8}
            fill="none"
          />
          <circle cx={10} cy={14.6} r={1.1} fill={WHITE} />
        </>,
      );
    case "exclamation":
      return badge(
        "#e5a00d",
        <>
          <path d="M10,5 V11.6" stroke={WHITE} strokeWidth={2.2} />
          <circle cx={10} cy={14.6} r={1.2} fill={WHITE} />
        </>,
      );
    case "idea":
      return (
        <>
          <path
            d="M10,2.5 A5.5,5.5 0 0 1 13.2,12.4 V14 H6.8 V12.4 A5.5,5.5 0 0 1 10,2.5 Z"
            fill="#f5c518"
          />
          <rect x={7.2} y={15} width={5.6} height={1.6} rx={0.6} fill="#8b8d98" />
          <rect x={8} y={17.3} width={4} height={1.4} rx={0.6} fill="#8b8d98" />
        </>
      );
    case "heart":
      return (
        <path
          d="M10,17 L3.4,10.4 A3.8,3.8 0 0 1 10,5.2 A3.8,3.8 0 0 1 16.6,10.4 Z"
          fill="#e5484d"
        />
      );
    case "bolt":
      return <path d="M11.5,1.8 L4.5,11 H9.3 L8.2,18.2 L15.5,8.6 H10.6 Z" fill="#f5a524" />;
    case "clock":
      return (
        <>
          <circle cx={10} cy={10} r={8.2} fill={WHITE} stroke="#3e63dd" strokeWidth={1.6} />
          <path d="M10,5.5 V10 L13.2,12" stroke="#3e63dd" strokeWidth={1.6} fill="none" />
        </>
      );
    case "pin":
      return (
        <>
          <path
            d="M10,18.5 C6,13 4.5,10.6 4.5,8 A5.5,5.5 0 0 1 15.5,8 C15.5,10.6 14,13 10,18.5 Z"
            fill="#e5484d"
          />
          <circle cx={10} cy={8} r={2.1} fill={WHITE} />
        </>
      );
    case "info":
      return badge(
        "#12a594",
        <>
          <circle cx={10} cy={5.8} r={1.2} fill={WHITE} />
          <path d="M10,8.6 V14.8" stroke={WHITE} strokeWidth={2.2} />
        </>,
      );
    default:
      return null;
  }
}

function glyph(id: string): ReactElement | null {
  const dash = id.indexOf("-");
  const group = id.slice(0, dash);
  const name = id.slice(dash + 1);
  switch (group) {
    case "priority": {
      const n = Number(name);
      return badge(
        PRIORITY_COLORS[n - 1] ?? "#8b8d98",
        <text
          x={10}
          y={14}
          textAnchor="middle"
          fontSize={11.5}
          fontWeight={700}
          fill={WHITE}
          fontFamily="Inter, system-ui, sans-serif"
        >
          {name}
        </text>,
      );
    }
    case "progress": {
      const pct = Number(name);
      return (
        <>
          <circle
            cx={10}
            cy={10}
            r={8.6}
            fill={pct >= 100 ? "#30a46c" : WHITE}
            stroke={pct >= 100 ? "#30a46c" : "#3e63dd"}
            strokeWidth={1.6}
          />
          {pct >= 100 ? (
            <path d="M5.8,10.3 L8.7,13 L14.2,7.2" stroke={WHITE} strokeWidth={2} fill="none" />
          ) : pct > 0 ? (
            <path d={pieWedge(pct)} fill="#3e63dd" />
          ) : null}
        </>
      );
    }
    case "flag":
      return (
        <>
          <path d="M5,2.5 V18" stroke="#6b6e78" strokeWidth={1.6} strokeLinecap="round" />
          <path d="M5.8,3.2 H16 L13.2,7.2 L16,11.2 H5.8 Z" fill={COLORS[name]} />
        </>
      );
    case "star":
      return <path d={starPath(10, 10.6, 8.8, 3.8)} fill={COLORS[name]} />;
    case "person":
      return badge(
        COLORS[name] ?? "#8b8d98",
        <>
          <circle cx={10} cy={7.6} r={2.9} fill={WHITE} />
          <path d="M4.8,16.2 A5.2,4.6 0 0 1 15.2,16.2 Z" fill={WHITE} />
        </>,
      );
    case "arrow":
      return arrowGlyph(name);
    case "smiley":
      return smileyGlyph(name);
    case "symbol":
      return symbolGlyph(name);
    default:
      return null;
  }
}

interface GlyphProps {
  id: string;
  size: number;
  x?: number;
  y?: number;
}

/** A marker as a nested <svg>: works inside the canvas SVG and in plain HTML. */
export function MarkerGlyph({ id, size, x, y }: GlyphProps) {
  const body = glyph(id);
  return (
    <svg
      x={x}
      y={y}
      width={size}
      height={size}
      viewBox="0 0 20 20"
      aria-hidden="true"
      focusable="false"
    >
      {body ?? <rect x={2} y={2} width={16} height={16} rx={4} fill="#8b8d98" />}
    </svg>
  );
}
