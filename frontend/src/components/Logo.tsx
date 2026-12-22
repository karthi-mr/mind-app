/** Original MindForge mark: a hub with four branches. `inverse` is for coloured backgrounds. */
import { useId } from "react";

export function Logo({ size = 28, inverse = false }: { size?: number; inverse?: boolean }) {
  const mark = inverse ? "var(--accent-2)" : "#fff";
  const gradient = `mf-logo-${useId().replace(/:/g, "")}`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      {inverse ? (
        <rect width="32" height="32" rx="9" fill="#fff" />
      ) : (
        <>
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" style={{ stopColor: "rgb(var(--brand-500))" }} />
              <stop offset="1" style={{ stopColor: "var(--accent-2)" }} />
            </linearGradient>
          </defs>
          <rect width="32" height="32" rx="9" fill={`url(#${gradient})`} />
        </>
      )}
      <circle cx="16" cy="16" r="4.5" style={{ fill: mark }} />
      <g style={{ stroke: mark }} strokeWidth="2.2" strokeLinecap="round" fill="none">
        <path d="M12 14 7 9" />
        <path d="M20 14l5-5" />
        <path d="M12 18l-5 5" />
        <path d="M20 18l5 5" />
      </g>
      <g style={{ fill: mark }}>
        <circle cx="6.5" cy="8.5" r="2" />
        <circle cx="25.5" cy="8.5" r="2" />
        <circle cx="6.5" cy="23.5" r="2" />
        <circle cx="25.5" cy="23.5" r="2" />
      </g>
    </svg>
  );
}
