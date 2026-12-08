import Image from "next/image";

import { cn } from "@/lib/cn";

/*
 * Device frames for the landing page. Geometry from Magic UI's Android and
 * Safari mockups (MIT, magicui.design), reworked so the screen can hold
 * either a real screenshot (`src`) or live HTML (`children`) that follows
 * light and dark mode. Pure SVG + CSS: no runtime dependency.
 */

const A_W = 378;
const A_H = 830;
const pct = (n: number, of: number) => `${(n / of) * 100}%`;

/** A Pixel-style phone. Width comes from className; height follows the aspect ratio. */
export function AndroidFrame({
  src,
  alt = "",
  children,
  className,
  priority,
}: {
  src?: string;
  alt?: string;
  children?: React.ReactNode;
  className?: string;
  priority?: boolean;
}) {
  return (
    <div className={cn("relative", className)} style={{ aspectRatio: `${A_W}/${A_H}` }}>
      <div
        className="absolute overflow-hidden bg-surface-1"
        style={{
          left: pct(9, A_W),
          top: pct(14, A_H),
          width: pct(360, A_W),
          height: pct(800, A_H),
          borderRadius: "9% / 4.2%",
        }}
      >
        {src ? (
          <Image src={src} alt={alt} fill sizes="(min-width: 1024px) 320px, 70vw" className="object-cover object-top" priority={priority} />
        ) : (
          children
        )}
      </div>
      {/* Bezel drawn over the screen edge, with the side buttons and the punch-hole camera. */}
      <svg viewBox={`0 0 ${A_W + 2} ${A_H}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <mask id="android-screen">
            <rect width={A_W + 2} height={A_H} fill="white" />
            <rect x="9" y="14" width="360" height="800" rx="33" ry="33" fill="black" />
          </mask>
        </defs>
        <path d="M376 153H378a2 2 0 0 1 2 2v94a2 2 0 0 1-2 2h-2Z" className="fill-zinc-300 dark:fill-zinc-700" />
        <path d="M376 301H378a2 2 0 0 1 2 2v48a2 2 0 0 1-2 2h-2Z" className="fill-zinc-300 dark:fill-zinc-700" />
        <g mask="url(#android-screen)">
          <path
            d="M0 42C0 18.8 18.8 0 42 0H336C359.2 0 378 18.8 378 42V788C378 811.2 359.2 830 336 830H42C18.8 830 0 811.2 0 788V42Z"
            className="fill-zinc-300 dark:fill-zinc-700"
          />
          <path
            d="M2 43C2 22 19 5 40 5H338C359 5 376 22 376 43V787C376 808 359 825 338 825H40C19 825 2 808 2 787V43Z"
            className="fill-zinc-900 dark:fill-black"
          />
        </g>
        <circle cx="189" cy="30" r="6" className="fill-zinc-900 dark:fill-black" />
      </svg>
    </div>
  );
}

/** A desktop browser window: a thin bar with three dots and an address pill. */
export function BrowserFrame({
  url = "Incline on the web",
  children,
  className,
  onClick,
}: {
  url?: string;
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <div onClick={onClick} className={cn("overflow-hidden rounded-xl border border-hairline bg-surface-1 shadow-[0_30px_80px_-40px_rgb(0_0_0/0.35)]", className)}>
      <div className="relative flex items-center gap-1.5 border-b border-hairline bg-surface-2 px-3 py-2.5" aria-hidden="true">
        <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
        <span className="absolute left-1/2 hidden w-56 -translate-x-1/2 rounded-md bg-surface-1 py-0.5 text-center text-[11px] text-muted sm:block">
          {url}
        </span>
      </div>
      {children}
    </div>
  );
}
