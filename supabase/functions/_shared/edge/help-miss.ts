import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

/** Help misses (supabase/ai-help-miss.sql): words only, no user id. Never throws. */
export async function recordHelpMisses(db: SupabaseClient, surface: 'ask' | 'mcp', words: readonly string[]): Promise<void> {
  if (!words.length) return;
  try {
    const { error } = await db.from('ai_help_miss').insert(words.map((w) => ({ surface, words: w })));
    if (error) console.error('help miss failed', error.message);
  } catch (err) {
    console.error('help miss failed', err instanceof Error ? err.message : err);
  }
}
