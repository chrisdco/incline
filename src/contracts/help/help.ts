/**
 * App help (get_help for Ask and Claude via MCP) and the screen registry that
 * screen-aware Ask and "Open" buttons use.
 *
 * Usage-light by design: help text never sits in a system prompt. The model
 * calls get_help only for "how do I…" questions and gets the top 3 short
 * answers. Anything not covered here is answered with "I don't know", never
 * guessed. Every answer names a screen id from SCREENS, so the app can offer
 * a real "Open" button instead of the model inventing a route.
 *
 * Facts come from the Settings search registry and the routes themselves;
 * update an entry when its screen moves (the help test checks screen ids).
 */

export interface HelpScreen {
  /** Human name, as the screen's title shows it. */
  name: string;
  /** expo-router href for the app. */
  href: string;
  /** usePathname() form, for knowing where the user is ('/chat/' = prefix). */
  path: string;
  /** Web app path, when the web app has the same screen. */
  web?: string;
}

export const SCREENS = {
  home: { name: 'Home', href: '/(app)/(tabs)', path: '/' },
  workouts: { name: 'Workouts', href: '/(app)/(tabs)/workouts', path: '/workouts', web: '/workouts' },
  progress: { name: 'Progress', href: '/(app)/(tabs)/progress', path: '/progress', web: '/progress' },
  profile: { name: 'Profile', href: '/(app)/(tabs)/profile', path: '/profile' },
  ask: { name: 'Ask', href: '/(app)/(tabs)/ask', path: '/ask', web: '/ask' },
  settings: { name: 'Settings', href: '/(app)/settings', path: '/settings', web: '/settings' },
  import: { name: 'Import', href: '/(app)/import', path: '/import', web: '/import' },
  export: { name: 'Download your data', href: '/(app)/export', path: '/export', web: '/export' },
  notifications: { name: 'Notifications', href: '/(app)/notifications', path: '/notifications' },
  health: { name: 'Health', href: '/(app)/health', path: '/health' },
  appearance: { name: 'Appearance', href: '/(app)/appearance', path: '/appearance' },
  ai_settings: { name: 'AI coaching', href: '/(app)/ai-settings', path: '/ai-settings' },
  ai_data_use: { name: 'AI data use', href: '/(app)/ai-data-use', path: '/ai-data-use' },
  ai_memory: { name: 'What Incline knows', href: '/(app)/ai-memory', path: '/ai-memory' },
  connect_ai: { name: 'Connect Claude and others', href: '/(app)/connect-ai', path: '/connect-ai', web: '/connected-ai' },
  records: { name: 'Records', href: '/(app)/records', path: '/records' },
  exercises: { name: 'Exercises', href: '/(app)/exercises', path: '/exercises', web: '/exercises' },
  measurements: { name: 'Measurements', href: '/(app)/measurements', path: '/measurements', web: '/measurements' },
  progress_photos: { name: 'Progress photos', href: '/(app)/progress-photos', path: '/progress-photos' },
  calculators: { name: 'Calculators', href: '/(app)/calculators', path: '/calculators' },
  calendar: { name: 'Calendar', href: '/(app)/calendar', path: '/calendar' },
  friends: { name: 'Friends', href: '/(app)/people', path: '/people', web: '/people' },
  privacy: { name: 'Profile privacy', href: '/(app)/privacy', path: '/privacy' },
  edit_profile: { name: 'Edit profile', href: '/(app)/edit-profile', path: '/edit-profile' },
  messages: { name: 'Messages', href: '/(app)/messages', path: '/messages', web: '/messages' },
  changelog: { name: "What's new", href: '/(app)/changelog', path: '/changelog' },
  plan_builder: { name: 'Build a plan with AI', href: '/(app)/plan-builder', path: '/plan-builder' },
  // Screens with an id in the path: known for screen awareness, never an "Open" target.
  routine: { name: 'a routine', href: '', path: '/template/' },
  program: { name: 'a program', href: '', path: '/program/' },
  workout: { name: 'a workout in progress', href: '', path: '/workout/' },
  plateau: { name: 'a plateau', href: '', path: '/progression/' },
  chat: { name: 'an Ask chat', href: '', path: '/chat/' },
} as const satisfies Record<string, HelpScreen>;

export type ScreenId = keyof typeof SCREENS;

export function isScreenId(v: unknown): v is ScreenId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(SCREENS, v);
}

/** The screen for a usePathname() value; null for screens not in the registry. */
export function screenForPath(pathname: string): ScreenId | null {
  const p = pathname.replace(/\/+$/, '') || '/';
  let best: ScreenId | null = null;
  for (const id of Object.keys(SCREENS) as ScreenId[]) {
    const s = SCREENS[id].path;
    if (s.length > 1 && s.endsWith('/') ? p.startsWith(s) : p === s) {
      if (!best || s.length > SCREENS[best].path.length) best = id;
    }
  }
  return best;
}

export interface HelpEntry {
  id: string;
  /** The question, as a user would ask it. */
  q: string;
  /** One or two short sentences. Where to tap, not a tutorial. */
  a: string;
  /** Where the answer happens: the "Open" button. */
  screen?: ScreenId;
  /** The web screen doesn't have this (web Settings has only some rows): no web link. */
  appOnly?: true;
  keywords: readonly string[];
}

export const HELP: readonly HelpEntry[] = [
  { id: 'import', q: 'Import my history from Strong or Hevy', a: 'Settings → Your data → Import from Strong / Hevy, then pick the CSV you exported from that app. Also on the web app.', screen: 'import', keywords: ['import', 'strong', 'hevy', 'csv', 'migrate', 'move', 'transfer', 'history'] },
  { id: 'export', q: 'Download or export my data', a: 'Settings → Your data → Download your data. Also on the web app.', screen: 'export', keywords: ['export', 'download', 'csv', 'json', 'data', 'copy'] },
  { id: 'backup', appOnly: true, q: 'Back up or restore my workouts', a: 'Settings → Backup → Backup & restore.', screen: 'settings', keywords: ['backup', 'restore', 'sync', 'cloud', 'new phone', 'lost'] },
  { id: 'units', q: 'Switch between kg and lb', a: 'Settings → Basics → Units.', screen: 'settings', keywords: ['kg', 'lb', 'lbs', 'pounds', 'kilograms', 'units', 'metric', 'imperial'] },
  { id: 'rest', appOnly: true, q: 'Change the rest timer', a: 'Settings → Rest timer: default rest, auto-start, and alerts.', screen: 'settings', keywords: ['rest', 'timer', 'countdown', 'break', 'alert', 'sound'] },
  { id: 'dark', q: 'Turn on dark mode or change the accent color', a: 'Settings → Appearance for light or dark and the accent color.', screen: 'appearance', keywords: ['dark', 'light', 'theme', 'accent', 'color', 'colour', 'night'] },
  { id: 'goal', appOnly: true, q: 'Set my weekly workout goal', a: 'Settings → Basics → Weekly workout goal. Week start day is right below it.', screen: 'settings', keywords: ['weekly', 'goal', 'target', 'sessions', 'week', 'start', 'monday', 'sunday'] },
  { id: 'dumbbell', appOnly: true, q: 'Log dumbbell weight per hand or as a pair', a: 'Settings → During a workout → Dumbbell weight.', screen: 'settings', keywords: ['dumbbell', 'per hand', 'pair', 'total', 'db'] },
  { id: 'reminders', q: 'Get workout reminders or turn notifications off', a: 'Notifications screen (Settings → Notifications): reminders, Sunday digest, monthly recap, streak and abandoned-session alerts.', screen: 'notifications', keywords: ['reminder', 'remind', 'notification', 'alerts', 'push', 'digest', 'streak', 'mute'] },
  { id: 'health', q: 'Connect Health Connect for sleep and recovery', a: 'Health screen (Settings → Health): manage permissions, and choose whether Ask can use it.', screen: 'health', keywords: ['health', 'connect', 'sleep', 'hrv', 'heart', 'steps', 'recovery', 'readiness', 'samsung', 'fit'] },
  { id: 'log-meals', q: 'Log a meal, calories or protein', a: 'Tell Claude what you ate, once Claude is connected to Incline. The meal shows on the Health screen, and “Save meals” there copies it to Health Connect for apps like Samsung Health.', screen: 'health', keywords: ['meal', 'food', 'eat', 'ate', 'lunch', 'calories', 'protein', 'macros', 'nutrition', 'diet', 'samsung'] },
  { id: 'connect-claude', q: 'Use Incline from Claude or ChatGPT', a: 'AI coaching → Connect Claude and others gives the connector link and lists every change an assistant made, with undo.', screen: 'connect_ai', keywords: ['claude', 'chatgpt', 'mcp', 'connector', 'connect', 'assistant', 'integration'] },
  { id: 'ai-data', q: 'What data does Ask send to the AI', a: 'AI data use shows what each chat sent. Ask only sends what a question needs.', screen: 'ai_data_use', keywords: ['privacy', 'data', 'sent', 'ai', 'share', 'model'] },
  { id: 'memory', q: 'See or delete what Ask remembers about me', a: 'What Incline knows (AI coaching settings) lists saved facts; remove any of them there.', screen: 'ai_memory', keywords: ['memory', 'remember', 'forget', 'facts', 'knows'] },
  { id: 'ai-key', q: 'Use my own AI key or pick a model', a: 'AI coaching settings: choose a provider and add your own key there.', screen: 'ai_settings', keywords: ['api', 'key', 'byok', 'model', 'provider', 'limit', 'quota', 'openrouter'] },
  { id: 'start', q: 'Start a workout', a: "Home → Start workout for today's routine, or Quick start for an empty one.", screen: 'home', keywords: ['start', 'begin', 'workout', 'quick', 'empty', 'session', 'log'] },
  { id: 'routine', q: 'Create or edit a routine', a: 'Workouts tab → New, next to My routines. Hold a routine to edit, duplicate or delete it.', screen: 'workouts', keywords: ['routine', 'template', 'create', 'new', 'edit', 'make'] },
  { id: 'plan', q: 'Build a training plan with AI', a: 'Workouts tab → Build a plan with AI.', screen: 'plan_builder', keywords: ['plan', 'program', 'build', 'ai', 'generate', 'split'] },
  { id: 'replace', q: 'Swap an exercise during a workout', a: "In the workout, open the exercise's menu → Replace exercise.", screen: 'home', keywords: ['replace', 'swap', 'substitute', 'change', 'exercise', 'machine', 'busy'] },
  { id: 'set-types', q: 'Warm-up, drop and failure sets', a: 'Warm-up, drop and to-failure sets are logged but never count toward PRs; only working sets do.', keywords: ['warmup', 'warm', 'drop', 'failure', 'set', 'type', 'pr'] },
  { id: 'records', q: 'See my personal records', a: 'Progress → Records (or the Records icon on Profile): your best lift on every exercise.', screen: 'records', keywords: ['record', 'pr', 'best', 'max', '1rm'] },
  { id: 'plateau', q: 'How plateau fixes work', a: 'When a lift stalls Incline suggests a fix; Settings → Coaching → Plateau fixes sets whether it asks first.', screen: 'settings', keywords: ['plateau', 'stall', 'stuck', 'progression', 'deload', 'autonomy'] },
  { id: 'body', q: 'Track bodyweight and measurements', a: 'Progress → Body (or the Measures icon on Profile).', screen: 'measurements', keywords: ['bodyweight', 'weight', 'measurement', 'waist', 'body', 'fat'] },
  { id: 'photos', q: 'Take progress photos', a: 'Progress → Photos (or the Photos icon on Profile).', screen: 'progress_photos', keywords: ['photo', 'progress', 'picture', 'selfie'] },
  { id: 'calculators', q: 'Work out a 1RM or plates to load', a: 'The Calculators icon on Profile (1RM and plates).', screen: 'calculators', keywords: ['1rm', 'calculator', 'plates', 'plate', 'barbell', 'max'] },
  { id: 'username', q: 'Set or change my username', a: 'Profile → Edit profile → Username, then Claim. Needs a connection; 3–20 letters, numbers, _ or .; you can change it twice every 14 days.', screen: 'edit_profile', keywords: ['username', 'handle', '@', 'name', 'bio', 'banner'] },
  { id: 'friends', q: 'Find friends, follow people or answer a follow request', a: 'Profile → Friends. Turn it on, then search by name or @username, or share your own username. Requests wait there and in your Inbox. Also on the web app.', screen: 'friends', keywords: ['friend', 'friends', 'follow', 'follower', 'followers', 'request', 'requests', 'username', 'invite'] },
  { id: 'friends-block', q: 'Block, report or remove a follower', a: "Open their profile from Profile → Friends, then ⋯. They aren't told. Blocked people are listed under Profile → Privacy.", screen: 'friends', keywords: ['block', 'unblock', 'report', 'remove', 'follower', 'harass', 'spam'] },
  { id: 'profile-privacy', q: 'Who can see my profile and workouts', a: 'Profile → Privacy. Accounts start private; body weight, measurements and photos start as Only me. Others can find you only after you turn on Friends, and see workouts only once you let them follow you.', screen: 'privacy', keywords: ['privacy', 'private', 'public', 'who', 'see', 'visible', 'followers', 'hide'] },
  { id: 'whats-new', q: "What's new in the app", a: "Settings → About → What's new.", screen: 'changelog', keywords: ['new', 'changelog', 'update', 'release', 'version'] },
  { id: 'delete', appOnly: true, q: 'Delete my account or clear history', a: 'Settings → Your data → Clear workout history, or Settings → Account → Delete account.', screen: 'settings', keywords: ['delete', 'account', 'clear', 'erase', 'reset', 'wipe', 'remove'] },
  { id: 'contact', q: 'Report a problem, share an idea or contact Incline', a: "Settings → Messages → write what happened. Or use Report a problem on a workout's menu, an exercise or a plan. Replies arrive there and in your inbox.", screen: 'messages', keywords: ['contact', 'support', 'feedback', 'bug', 'report', 'problem', 'broken', 'message', 'idea', 'human'] },
  { id: 'coach', q: 'Let someone coach me, change what my coach sees, or stop coaching', a: 'A coach asks you first: the invite arrives in your Inbox. Choose what they see and accept. Change it or stop any time in Settings → Coaching. Body weight, photos, notes and Ask chats are never shared.', screen: 'settings', keywords: ['coach', 'coaching', 'trainer', 'friend', 'share', 'sharing', 'invite', 'see', 'stop'] },
  { id: 'ask-photo', q: 'Send a photo to Ask', a: 'Tap the photo button in the Ask box. It works with models that can see images.', screen: 'ask', keywords: ['photo', 'image', 'picture', 'camera', 'ask', 'vision'] },
];

const STOP = new Set(['turn', 'off', 'on', 'get', 'set', 'use', 'change', 'up', 'over', 'how', 'do', 'i', 'can', 'the', 'a', 'an', 'my', 'to', 'in', 'on', 'of', 'is', 'it', 'and', 'or', 'where', 'what', 'with', 'for', 'me', 'you', 'incline', 'app']);

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((t) => t.length > 1 && !STOP.has(t));
}

/** Best entries for a question, at most `max`; empty when nothing really matches. */
export function searchHelp(query: string, max = 3, entries: readonly HelpEntry[] = HELP): HelpEntry[] {
  const qs = tokens(query);
  if (!qs.length) return [];
  const scored = entries.map((e) => {
    const words = new Set([...tokens(e.q), ...e.keywords.flatMap(tokens)]);
    let score = 0;
    for (const t of qs) {
      if (words.has(t)) score += 2;
      else if (t.length >= 4 && [...words].some((w) => w.startsWith(t) || t.startsWith(w))) score += 1;
    }
    return { e, score };
  });
  // Only answers close to the best one: a weak extra costs tokens and can mislead.
  const top = Math.max(0, ...scored.map((s) => s.score));
  const floor = Math.max(2, Math.ceil(top * 0.6));
  return scored
    .filter((s) => s.score >= floor)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((s) => s.e);
}

function webOf(id: ScreenId): { web?: string } {
  const s: HelpScreen = SCREENS[id];
  return s.web ? { web: s.web } : {};
}

/** get_help output (MCP and Ask). `screen` is an id the app turns into an Open button. */
export function shapeHelp(query: string) {
  const hits = searchHelp(query);
  return {
    query,
    answers: hits.map((h) => ({
      q: h.q,
      a: h.a,
      ...(h.screen ? { screen: h.screen, ...(h.appOnly ? {} : webOf(h.screen)) } : {}),
    })),
    ...(hits.length ? {} : { note: "No help entry matches. Say you don't know rather than guessing where it is." }),
  };
}

/**
 * The "Open" target for a get_help result: its best answer's screen, when the
 * app can open it. Derived on the client from the tool result, so the button
 * costs no extra model step and can only ever point at a registered screen.
 */
export function helpScreenOf(name: string, result: unknown): ScreenId | null {
  if (name !== 'get_help' || !result || typeof result !== 'object') return null;
  const answers = (result as { answers?: unknown }).answers;
  const first = Array.isArray(answers) ? (answers[0] as { screen?: unknown } | undefined)?.screen : undefined;
  return isScreenId(first) && SCREENS[first].href ? first : null;
}

/**
 * Help misses (owner dashboard): the words of a help question nothing
 * answered, so the next entries come from real questions. Stop words out, at
 * most 6 words and 60 characters, no other text from the chat.
 */
export function helpMissWords(question: string): string | null {
  const words = tokens(question).slice(0, 6).join(' ').slice(0, 60).trim();
  return words || null;
}

type WireLike = { role: string; content?: unknown; tool_calls?: unknown[]; tool_call_id?: string };

/**
 * get_help misses among the newest tool results in an Ask request (the ones
 * after the last assistant turn), so a miss counts once even though later
 * steps resend it. Results arrive fenced (`<tool_data>…</tool_data>`).
 */
export function helpMissesIn(messages: readonly WireLike[]): string[] {
  let last = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.role === 'assistant') {
      last = i;
      break;
    }
  }
  if (last < 0) return [];
  const helpIds = new Set<string>();
  for (const c of messages[last]!.tool_calls ?? []) {
    const call = c as { id?: unknown; function?: { name?: unknown } } | null;
    if (call?.function?.name === 'get_help' && typeof call.id === 'string') helpIds.add(call.id);
  }
  if (!helpIds.size) return [];
  const out: string[] = [];
  for (const m of messages.slice(last + 1)) {
    if (m.role !== 'tool' || !m.tool_call_id || !helpIds.has(m.tool_call_id) || typeof m.content !== 'string') continue;
    try {
      const r = JSON.parse(m.content.replace(/^<tool_data>/, '').replace(/<\/tool_data>$/, '')) as { query?: unknown; answers?: unknown };
      if (Array.isArray(r.answers) && r.answers.length === 0 && typeof r.query === 'string') {
        const w = helpMissWords(r.query);
        if (w) out.push(w);
      }
    } catch {
      // Not ours, or truncated: skip.
    }
  }
  return out.slice(0, 2);
}
