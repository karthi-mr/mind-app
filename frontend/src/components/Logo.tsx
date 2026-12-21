/** Original MindForge mark: a hub with four branches. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-brand-500" />
      <circle cx="16" cy="16" r="4.5" fill="#fff" />
      <g stroke="#fff" strokeWidth="2.2" strokeLinecap="round" fill="none">
        <path d="M12 14 7 9" />
        <path d="M20 14l5-5" />
        <path d="M12 18l-5 5" />
        <path d="M20 18l5 5" />
      </g>
      <g fill="#fff">
        <circle cx="6.5" cy="8.5" r="2" />
        <circle cx="25.5" cy="8.5" r="2" />
        <circle cx="6.5" cy="23.5" r="2" />
        <circle cx="25.5" cy="23.5" r="2" />
      </g>
    </svg>
  );
}
