/**
 * Draws the link preview (chat apps, X, LinkedIn) into src/app/opengraph-image.png.
 * Run by hand after changing it: node scripts/og-image.mjs
 * A finished file and not a route: a route put the drawing tool into every page's function.
 */
import { writeFileSync } from "node:fs";
import { createElement as h } from "react";
import { ImageResponse } from "next/og.js";

const row = { display: "flex", alignItems: "center" };
const column = { display: "flex", flexDirection: "column" };
const MARK = [
  "M490 418 L582 489 Q585 492 581 494 L476 528 Q472 529 472 525 L487 421 Q488 416 490 418 Z",
  "M594 541 L595 900 Q596 924 652 952 L652 955 L465 955 L465 952 Q522 924 523 900 L524 622 Q523 603 466 588 L465 584 Z",
];

const picture = h(
  "div",
  { style: { ...column, width: "100%", height: "100%", justifyContent: "space-between", padding: 80, background: "#111113", color: "#f5f5f7" } },
  h(
    "div",
    { style: { ...row, gap: 18 } },
    h("svg", { viewBox: "455 406 207 559", width: 30, height: 80 }, h("g", { fill: "#f5f5f7" }, ...MARK.map((d) => h("path", { key: d, d })))),
    h("span", { style: { fontSize: 44, fontWeight: 600, letterSpacing: -1 } }, "Incline"),
  ),
  h(
    "div",
    { style: column },
    h("span", { style: { fontSize: 132, fontWeight: 600, letterSpacing: -6, lineHeight: 1 } }, "Beat last time."),
    h("span", { style: { marginTop: 28, fontSize: 38, color: "#a1a1aa", maxWidth: 900 } }, "A strength log that explains itself. On your phone, the web and in Claude."),
  ),
  h(
    "div",
    { style: { display: "flex", gap: 14 } },
    ...["80 × 5", "82.5 × 5"].map((t, i) =>
      h("span", { key: t, style: { fontSize: 30, fontWeight: 600, padding: "10px 22px", borderRadius: 999, background: i ? "#2dd4bf" : "#26262b", color: i ? "#0a0a0b" : "#a1a1aa" } }, t),
    ),
  ),
);

const image = new ImageResponse(picture, { width: 1200, height: 630 });
writeFileSync(process.argv[2] ?? new URL("../src/app/opengraph-image.png", import.meta.url), Buffer.from(await image.arrayBuffer()));
