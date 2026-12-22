import type { ReadinessLevel } from './types';

export const READINESS_OPTIONS: { level: ReadinessLevel; label: string; hint: string }[] = [
  { level: 'fresh', label: 'Fresh', hint: 'Normal progression' },
  { level: 'ok', label: 'OK', hint: 'Hold the line' },
  { level: 'tired', label: 'Tired', hint: 'Softer loads today' },
];
