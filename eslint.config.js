// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");
const oxlint = require("eslint-plugin-oxlint");

module.exports = defineConfig([
  expoConfig,
  {
    // The Next.js web app has its own toolchain (web/eslint.config.mjs).
    // .claude/worktrees holds full repo copies from agent sessions.
    ignores: ["dist/*", "web/**/*", ".claude/**"],
  },
  {
    // React Compiler lint rules vs. idiomatic library patterns in this app:
    //  - react-hooks/immutability stays on: write Reanimated shared values
    //    with `.set()` / read with `.get()` on the JS thread, not `.value =`.
    //  - react-hooks/set-state-in-effect flags the standard async fetch-on-mount
    //    data hooks (useAsync/useActiveSession/screen loaders), where setState
    //    runs in async callbacks (not synchronously), so the cascading-render
    //    concern the rule targets does not apply. Downgraded to "warn"; adopting
    //    TanStack Query later would remove these entirely.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  // Everything .oxlintrc.json covers (core, react, React Compiler, import
  // boundaries) runs in oxlint first (`pnpm lint`); this turns those rules off
  // here so each finding is reported once. ESLint keeps what oxlint can't
  // run: the design-token syntax rules below. docs/decisions/LINT.md.
  ...oxlint.buildFromOxlintConfigFile("./.oxlintrc.json"),
  {
    // Design system guard (docs/design/SYSTEM.md): type, radius and spacing
    // come from tokens. Arbitrary values (`text-[13px]`, `p-[7px]`) and the
    // retired `rounded-lg` fail lint; a genuine one-off (micro-marks in a
    // chart) takes an eslint-disable-next-line with a reason.
    files: ["src/app/**/*.tsx", "src/components/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "Literal[value=/(^|\\s|:)(text|rounded(-[a-z]+)?|p[xytblr]?|m[xytblr]?|gap(-[xy])?|leading|tracking)-\\[/]",
          message: "Arbitrary style value: use a design token (docs/design/SYSTEM.md).",
        },
        {
          selector: "TemplateElement[value.raw=/(^|\\s|:)(text|rounded(-[a-z]+)?|p[xytblr]?|m[xytblr]?|gap(-[xy])?|leading|tracking)-\\[/]",
          message: "Arbitrary style value: use a design token (docs/design/SYSTEM.md).",
        },
        {
          selector: "Literal[value=/(^|\\s)rounded-lg(\\s|$)/]",
          message: "rounded-lg is retired: use rounded-md (inset), rounded-xl (controls), rounded-2xl (tiles) or rounded-3xl (cards).",
        },
        {
          // NativeWind reads border-hairline as a hairline *width* on all four
          // sides, so border-t / border-y next to it still draws a box.
          selector: "Literal[value=/(^|\\s)border-hairline(\\s|$)/][value=/(^|\\s)border-[tbxylr](\\s|$)/]",
          message: "border-hairline sets a width on all four sides: colour a one-sided border with border-divider.",
        },
        {
          // NativeWind v4 drops a style *function* when className is also set
          // (#291/#292): press feedback and any layout in it never apply.
          selector: "JSXOpeningElement:has(JSXAttribute[name.name='className']) > JSXAttribute[name.name='style'] > JSXExpressionContainer > ArrowFunctionExpression",
          message: "NativeWind drops a style function next to className. Use <Tappable pressedOpacity> (components/ui/tappable) and put layout in className or on a wrapper View.",
        },
        {
          // Android draws the ripple as the view's background, so the fill and
          // border from className disappear (#321).
          selector: "JSXOpeningElement:has(JSXAttribute[name.name='className'] Literal[value=/(^|\\s)bg-/]) > JSXAttribute[name.name='android_ripple']",
          message: "android_ripple replaces the fill on Android. Use active:opacity-70 or <Tappable> on a filled view.",
        },
        {
          // On Android an undefined inline value still wins over the class.
          selector: "JSXOpeningElement:has(JSXAttribute[name.name='className']) > JSXAttribute[name.name='style'] Property Identifier[name='undefined']",
          message: "An undefined style value beats the class on Android. Leave the key out instead.",
        },
      ],
    },
  },
]);
