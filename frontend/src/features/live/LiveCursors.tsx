/** Others' cursors and selected topics on the open sheet, drawn in map coordinates. */
import { useMe } from "@/api/auth";
import type { Box } from "@/layout/types";
import { useDocStore } from "@/store/documentStore";
import { useLiveStore } from "./liveStore";

export function LiveCursors({ boxes, k }: { boxes: Map<string, Box>; k: number }) {
  const peers = useLiveStore((s) => s.peers);
  const sheetId = useDocStore((s) => s.sheetId);
  const { data: me } = useMe();
  const here = Object.values(peers).filter((p) => p.sheetId === sheetId && p.userId !== me?.id);
  if (here.length === 0) return null;
  const s = 1 / k; // keep cursors and labels the same size at any zoom
  return (
    <g className="pointer-events-none" aria-hidden data-testid="live-cursors">
      {here.flatMap((p) =>
        (p.selection ?? []).map((id) => {
          const b = boxes.get(id);
          if (!b) return null;
          const pad = 4 * s;
          return (
            <rect
              key={`${p.clientId}:${id}`}
              x={b.x - pad}
              y={b.y - pad}
              width={b.width + pad * 2}
              height={b.height + pad * 2}
              rx={8 * s}
              fill="none"
              stroke={p.color}
              strokeWidth={2 * s}
              strokeDasharray={p.editing === id ? undefined : `${6 * s} ${4 * s}`}
            />
          );
        }),
      )}
      {here.map((p) =>
        p.cursor ? (
          <g key={p.clientId} transform={`translate(${p.cursor.x} ${p.cursor.y}) scale(${s})`}>
            <path
              d="M0 0 L0 16 L4.5 12 L8 19 L10.5 18 L7 11 L12.5 11 Z"
              fill={p.color}
              stroke="white"
              strokeWidth={1.2}
            />
            <g transform="translate(12 18)">
              <rect width={p.name.length * 6.6 + 12} height={18} rx={4} fill={p.color} />
              <text x={6} y={13} fontSize={11} fontWeight={600} fill="white">
                {p.name}
              </text>
            </g>
          </g>
        ) : null,
      )}
    </g>
  );
}
