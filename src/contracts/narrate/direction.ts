/**
 * Direction check for the recap: "18% heavier" is wrong when the pack says -18,
 * even though 18 is a number the model may repeat. Pure text rules. A claim we
 * cannot match to the pack fails, so the caller keeps the rule text.
 */
import type { FeaturePackV1 } from './feature-pack';

type Direction = 'up' | 'down';

const UP =
  /^(up|heavier|more|higher|bigger|greater|above|increas(e|es|ed|ing)|r(ise|ises|ose|isen|ising)|climb(s|ed|ing)?|gr(ow|ew|own|owing|owth)|gain(s|ed)?|add(s|ed|ing)?|jump(s|ed)?)$/;
const DOWN =
  /^(down|lighter|less|fewer|lower|smaller|below|decreas(e|es|ed|ing)|f(all|alls|ell|allen|alling)|drop(s|ped|ping)?|dip(s|ped)?|reduc(e|ed|es|ing|tion)|declin(e|es|ed|ing)|slip(s|ped)?|cut|lost|shed)$/;
const NOT = /\b(not|never|no|without)\b|n['’]t\b/;
/** Advice about later is not a claim about what happened. */
const AHEAD = /\b(next|aim|try|plan|should|could|can|will|bring|keep|let['’]s|if|goal|target|tomorrow)\b/;
/** "Last week was 18% heavier" says this week is lighter. */
const PAST_SUBJECT = /\b(last|previous|prior) (week|session|workout|time)(['’]s \w+)? (was|were|had|came|sat|ran)\b/;
const CLAUSE = /[.!?;:,](?=\s|$)|\s[-–—]\s|\b(?:but|while|and|although|though|yet|whereas)\b/;
/** How many words away a direction can sit and still describe a percentage. */
const PERCENT_REACH = 4;

interface Claim {
  key: string;
  direction: Direction;
  negated: boolean;
  compared: boolean;
}

const flip = (d: Direction): Direction => (d === 'up' ? 'down' : 'up');

function wordDirection(word: string | undefined, next?: string): Direction | null {
  if (!word) return null;
  if (word === 'lower' && /^(body|back|half)$/.test(next ?? '')) return null;
  if (UP.test(word)) return 'up';
  return DOWN.test(word) ? 'down' : null;
}

function clauses(text: string): string[] {
  return text.toLowerCase().replace(/−/g, '-').split(CLAUSE).filter((c) => c.trim());
}

function numberClaims(text: string): Claim[] {
  const out: Claim[] = [];
  for (const clause of clauses(text)) {
    const words: string[] = clause.match(/[+-]?\d+(?:\.\d+)?|%|[a-z]+/g) ?? [];
    const inverted = PAST_SUBJECT.test(clause);
    const negated = NOT.test(clause);
    const compared = /\b(than|vs|versus|compared)\b/.test(clause);
    const push = (key: string, d: Direction) => out.push({ key, direction: inverted ? flip(d) : d, negated, compared });
    words.forEach((word, i) => {
      if (!/\d/.test(word)) return;
      const value = String(Math.abs(Number(word)));
      const percent = words[i + 1] === '%' || words[i + 1] === 'percent';
      const key = percent ? `${value}%` : value;
      if (/^[+-]/.test(word) && (percent || word.startsWith('+'))) push(key, word.startsWith('+') ? 'up' : 'down');
      const at = (j: number) => wordDirection(words[j], words[j + 1]);
      const before = at(i - 1) ?? (/^(by|of|a|an|another)$/.test(words[i - 1] ?? '') ? at(i - 2) : null);

      if (words[i - 1] === 'from') {
        const d = at(i - 2);
        if (d) push(`from ${value}`, d);
        // "up from 100 to 97.5" contradicts itself.
        const to = words.indexOf('to', i);
        const end = to > 0 ? Number(words[to + 1]) : NaN;
        if (d && Number.isFinite(end) && end !== Number(value) && (end > Number(value) ? 'up' : 'down') !== d) {
          push('contradiction', d);
        }
        return;
      }
      if (!percent) {
        const unit = /^(kg|kgs|lb|lbs|kilos?|pounds?|points?)$/.test(words[i + 1] ?? '') ? 1 : 0;
        const d = before ?? at(i + 1 + unit);
        if (d) push(key, d);
        return;
      }
      if (words[i - 1] === 'to' || words[i - 1] === 'at') return;
      if (before) return push(key, before);
      for (let step = 1; step <= PERCENT_REACH; step++) {
        const d = (words[i + 2] === 'of' ? null : at(i + 1 + step)) ?? at(i - step);
        if (d) return push(key, d);
      }
    });
  }
  return out;
}

/** "Volume is climbing", "a heavier session": which way, with or without a number. */
function volumeClaims(text: string): Direction[] {
  const out: Direction[] = [];
  for (const clause of clauses(text)) {
    if (AHEAD.test(clause)) continue;
    const words: string[] = clause.match(/[a-z]+/g) ?? [];
    const volume = /\b(volume|tonnage|workload)\b/.test(clause);
    const session = /\b(heavier|lighter) (session|week|workout|day)\b/.test(clause);
    if (!volume && !session) continue;
    const found = words.map((w, i) => wordDirection(w, words[i + 1])).filter((d): d is Direction => d !== null);
    // Two directions in one clause: about more than volume, so say nothing.
    if (new Set(found).size !== 1) continue;
    const turned = NOT.test(clause) !== PAST_SUBJECT.test(clause);
    out.push(turned ? flip(found[0]!) : found[0]!);
  }
  return out;
}

/** The first thing in `texts` that points the wrong way, or null. */
export function findWrongDirection(texts: string[], pack: FeaturePackV1): string | null {
  const known = new Map<string, Set<Direction>>();
  const learn = (key: string, d: Direction) => known.set(key, (known.get(key) ?? new Set()).add(d));
  const volume = new Set<Direction>();
  const packTexts = [...pack.insights.flatMap((i) => [i.title, i.body]), ...pack.suggestions.map((s) => s.reasonText)];
  for (const text of packTexts) {
    const claims = numberClaims(text);
    for (const c of claims) if (!c.negated) learn(c.key, c.direction);
    if (/\bvolume\b/i.test(text)) {
      for (const c of claims) if (c.key.endsWith('%')) volume.add(c.direction);
    }
  }
  const delta = pack.aggregates.volumeDeltaPct;
  if (typeof delta === 'number' && delta !== 0) {
    const d = delta > 0 ? 'up' : 'down';
    learn(`${Math.abs(delta)}%`, d);
    volume.add(d);
  }

  for (const text of texts) {
    for (const c of numberClaims(text)) {
      if (c.key === 'contradiction') return text;
      const fact = known.get(c.key) ?? known.get(`${c.key}%`);
      if (!fact) {
        if (c.key.endsWith('%') || c.compared) return text;
        continue;
      }
      if (c.negated || fact.size > 1 || !fact.has(c.direction)) return text;
    }
    if (volume.size && volumeClaims(text).some((d) => !volume.has(d))) return text;
  }
  return null;
}
