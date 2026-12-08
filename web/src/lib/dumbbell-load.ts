/** Shared with the app, MCP and Ask: what a dumbbell weight means (src/contracts/coaching). */
import { DUMBBELL_LOAD_LABEL, resolveDumbbellLoad, sanitizeDumbbellLoads, type DumbbellLoad } from "../../../src/contracts/coaching/dumbbell-load";
import { seedIdFromExternal } from "../../../src/contracts/mcp/tools";

export { isDumbbellExercise } from "../../../src/contracts/coaching/dumbbell-load";

/** The pref key the app writes ('catalog:seed:N' / 'catalog:<id>' / 'custom:<uuid>'). */
export function dumbbellPrefKey(refType: string, externalId: string | null, customId: string | null): string | null {
  if (refType === "custom") return customId ? `custom:${customId}` : null;
  if (!externalId) return null;
  const seed = seedIdFromExternal(externalId);
  return `catalog:${seed !== null ? `seed:${seed}` : externalId}`;
}

/** "per dumbbell" / "both dumbbells" for a dumbbell exercise, null for anything else. */
export function dumbbellLabel(
  equipment: string | null | undefined,
  prefKey: string | null,
  prefs: Record<string, unknown>,
): string | null {
  const load: DumbbellLoad | null = resolveDumbbellLoad(
    equipment,
    sanitizeDumbbellLoads(prefs.exerciseDumbbellLoads),
    prefKey,
    prefs.dumbbellLoadDefault,
  );
  return load ? DUMBBELL_LOAD_LABEL[load] : null;
}
