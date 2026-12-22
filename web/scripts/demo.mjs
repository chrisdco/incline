// Run the web app in demo mode (src/lib/demo/flag.ts): no keys, a fake
// signed-in person, in-memory data.
//   node scripts/demo.mjs [full|empty] [port]          dev server (compiles each page on first visit)
//   node scripts/demo.mjs [full|empty] [port] --prod   production build + start (real speed)
import { spawn } from "node:child_process";
import { lstatSync } from "node:fs";
import { fileURLToPath } from "node:url";

const webDir = fileURLToPath(new URL("..", import.meta.url));

const mode = process.argv[2] ?? "full";
const port = process.argv[3] ?? "3130";
// In a git worktree node_modules is a junction into the main checkout, which
// Turbopack refuses (it points outside the project root); webpack copes.
let linked = false;
try {
  linked = lstatSync(new URL("../node_modules", import.meta.url)).isSymbolicLink();
} catch {}
const prod = process.argv.includes("--prod");
// UTC like Vercel: the plan code counts days on the server's clock.
const env = { ...process.env, NEXT_PUBLIC_INCLINE_DEMO: mode, NEXT_TELEMETRY_DISABLED: "1", TZ: "UTC", ...(prod ? { NEXT_PUBLIC_INCLINE_DEMO_BUILD: "1" } : {}) };
const bundler = linked ? ["--webpack"] : [];
const run = (args) => new Promise((resolve) => spawn("npx", args, { cwd: webDir, stdio: "inherit", shell: true, env }).on("exit", (c) => resolve(c ?? 0)));

if (prod) {
  const built = await run(["next", "build", ...bundler]);
  if (built) process.exit(built);
  process.exit(await run(["next", "start", "--port", port]));
} else {
  process.exit(await run(["next", "dev", "--port", port, ...bundler]));
}
