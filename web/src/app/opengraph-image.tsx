import { ImageResponse } from "next/og";

/** The link preview for the front door (chat apps, X, LinkedIn). Static, built once. */
export const alt = "Incline: beat last time. A strength log that explains itself.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 80,
          background: "#111113",
          color: "#f5f5f7",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <svg viewBox="455 406 207 559" width={30} height={80}>
            <g fill="#f5f5f7">
              <path d="M490 418 L582 489 Q585 492 581 494 L476 528 Q472 529 472 525 L487 421 Q488 416 490 418 Z" />
              <path d="M594 541 L595 900 Q596 924 652 952 L652 955 L465 955 L465 952 Q522 924 523 900 L524 622 Q523 603 466 588 L465 584 Z" />
            </g>
          </svg>
          <span style={{ fontSize: 44, fontWeight: 600, letterSpacing: -1 }}>Incline</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 132, fontWeight: 600, letterSpacing: -6, lineHeight: 1 }}>Beat last time.</span>
          <span style={{ marginTop: 28, fontSize: 38, color: "#a1a1aa", maxWidth: 900 }}>
            A strength log that explains itself. On your phone, the web and in Claude.
          </span>
        </div>
        <div style={{ display: "flex", gap: 14 }}>
          {["80 × 5", "82.5 × 5"].map((t, i) => (
            <span
              key={t}
              style={{
                fontSize: 30,
                fontWeight: 600,
                padding: "10px 22px",
                borderRadius: 999,
                background: i ? "#2dd4bf" : "#26262b",
                color: i ? "#0a0a0b" : "#a1a1aa",
              }}
            >
              {t}
            </span>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
