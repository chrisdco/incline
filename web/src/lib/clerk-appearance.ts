/**
 * Clerk widgets (sign-in, user menu) dressed in Incline's tokens
 * (docs/design/SYSTEM.md §2: neutral surfaces, accent only on the one
 * primary action). Hex per scheme because Clerk derives its shades from
 * real colours; keep in sync with globals.css.
 */
type Scheme = "light" | "dark";

const TOKENS = {
  light: {
    surface: "#FFFFFF",
    input: "#F0F0F2",
    border: "#D9D9DE",
    foreground: "#111113",
    muted: "#6B6B73",
    accent: "#0D9488",
    onAccent: "#FFFFFF",
  },
  dark: {
    surface: "#1A1A1D",
    input: "#232327",
    border: "#34343A",
    foreground: "#F5F5F7",
    muted: "#A1A1AA",
    accent: "#2DD4BF",
    onAccent: "#0A0A0B",
  },
} as const;

export function clerkAppearance(scheme: Scheme) {
  const t = TOKENS[scheme];
  return {
    layout: { logoPlacement: "none" as const, socialButtonsVariant: "blockButton" as const },
    variables: {
      colorPrimary: t.accent,
      colorPrimaryForeground: t.onAccent,
      colorBackground: t.surface,
      colorForeground: t.foreground,
      colorMutedForeground: t.muted,
      colorInput: t.input,
      colorInputForeground: t.foreground,
      colorBorder: t.border,
      colorNeutral: t.foreground,
      colorShadow: "transparent",
      borderRadius: "0.75rem",
      fontFamily: "var(--font-geist-sans), system-ui, sans-serif",
      fontSize: "0.875rem",
    },
    elements: {
      // The page carries the heading; the card is just the form.
      cardBox: "w-full rounded-2xl border border-hairline shadow-none",
      card: "shadow-none",
      header: { display: "none" },
      formButtonPrimary: "font-semibold shadow-none",
      socialButtonsBlockButton: "shadow-none",
    },
  };
}
