/**
 * The sync simulator's long run (src/sync/__tests__/sync-sim.test.ts).
 *   pnpm sim:sync                         60 seconds of new histories
 *   SYNC_SIM_SECONDS=600 pnpm sim:sync    longer
 *   SYNC_SIM_FROM=50000 pnpm sim:sync     other histories
 *   SYNC_SIM_SEED=42 pnpm sim:sync        one history again
 */
import { spawnSync } from 'node:child_process';

const env = { ...process.env };
if (!env.SYNC_SIM_SEED && !env.SYNC_SIM_SECONDS) env.SYNC_SIM_SECONDS = '60';
const args = ['vitest', 'run', '--config', 'vitest.config.mts', '--reporter=verbose', 'src/sync/__tests__/sync-sim.test.ts'];
process.exit(spawnSync('npx', args, { stdio: 'inherit', env }).status ?? 1);
