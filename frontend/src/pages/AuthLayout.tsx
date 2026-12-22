import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-brand-gradient p-12 text-white lg:flex dark:bg-brand-gradient-dark">
        <div className="flex items-center gap-3 text-xl font-extrabold tracking-tight">
          <Logo size={40} inverse />
          MindForge
        </div>
        <HeroMap />
        <div>
          <p className="text-4xl font-extrabold leading-tight tracking-tight">
            Think big.
            <br />
            Map it out.
          </p>
          <p className="mt-3 max-w-sm text-base text-white/90">
            Mind maps, outlines, tasks and plans, on your own server, shared with the people you
            choose.
          </p>
        </div>
        <span
          className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/10"
          aria-hidden
        />
        <span
          className="absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-white/10"
          aria-hidden
        />
      </aside>
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="card w-full max-w-md rounded-3xl p-8 shadow-lift sm:p-10">
          <div className="mb-8 flex flex-col items-center gap-3 text-center">
            <span className="lg:hidden">
              <Logo size={48} />
            </span>
            <h1 className="text-3xl font-extrabold tracking-tight">
              <span className="text-brand-gradient">{title}</span>
            </h1>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

/** A small decorative mind map in white on the gradient panel. */
function HeroMap() {
  const branches = [
    { x: 70, y: 60, w: 110, label: "Goals" },
    { x: 330, y: 40, w: 120, label: "Research" },
    { x: 40, y: 230, w: 120, label: "Launch" },
    { x: 340, y: 240, w: 100, label: "Tasks" },
  ];
  return (
    <svg viewBox="0 0 500 300" className="relative w-full max-w-lg" aria-hidden>
      <g stroke="rgb(255 255 255 / 0.55)" strokeWidth="3" fill="none" strokeLinecap="round">
        {branches.map((b) => (
          <path
            key={b.label}
            d={`M250,150 C${(250 + b.x + b.w / 2) / 2},150 ${(250 + b.x + b.w / 2) / 2},${b.y + 18} ${b.x + b.w / 2},${b.y + 18}`}
          />
        ))}
      </g>
      {branches.map((b) => (
        <g key={b.label}>
          <rect
            x={b.x}
            y={b.y}
            width={b.w}
            height={36}
            rx={18}
            fill="rgb(255 255 255 / 0.18)"
            stroke="rgb(255 255 255 / 0.6)"
            strokeWidth="1.5"
          />
          <text
            x={b.x + b.w / 2}
            y={b.y + 23}
            textAnchor="middle"
            fontSize="15"
            fontWeight="700"
            fill="#fff"
          >
            {b.label}
          </text>
        </g>
      ))}
      <rect x={175} y={124} width={150} height={52} rx={26} fill="#fff" />
      <text
        x={250}
        y={156}
        textAnchor="middle"
        fontSize="18"
        fontWeight="800"
        style={{ fill: "var(--accent-2)" }}
      >
        Big idea
      </text>
    </svg>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
    >
      {message}
    </p>
  );
}
