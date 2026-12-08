/**
 * Answer cards (ASK-UI.md T1): what an answer read, drawn by us from tool
 * results, so every number on a card is ours, never the model's. Shared by
 * the app's chat, Ask's idle brief and the web.
 */
export interface TrendCard {
  exercise: string;
  unit: string;
  points: number[];
}

export type AnswerCard =
  | ({ kind: 'trend' } & TrendCard)
  | { kind: 'records'; unit: string; rows: { exercise: string; value: number }[] }
  | { kind: 'muscles'; weeks: number; rows: { muscle: string; average: number }[] }
  | { kind: 'workouts'; unit: string; rows: { id: string; name: string; date: string; minutes: number; sets: number }[] };
