// Screen catalogue against the keyless demo build (e2e/catalogue.spec.ts):
// every page × desktop/phone × light/dark, page errors fail it, shots go to
// docs/design/screens/web and load timings to test-results/catalogue-timing.jsonl.
// The full run also checks that moving between pages is instant (e2e/instant-nav.spec.ts).
//   node scripts/catalogue.mjs [full|empty] [extra playwright args]
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const webDir = fileURLToPath(new URL("..", import.meta.url));
const [mode = "full", ...rest] = process.argv.slice(2);
const child = spawn("npx", ["playwright", "test", "catalogue", ...(mode === "full" ? ["instant-nav"] : []), "--project=chromium", "--no-deps", ...rest], {
  cwd: webDir,
  stdio: "inherit",
  shell: true,
  env: { ...process.env, E2E_DEMO: mode, CATALOGUE: "1" },
});
child.on("exit", (code) => process.exit(code ?? 0));
