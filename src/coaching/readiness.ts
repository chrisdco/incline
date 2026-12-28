import type { ReadinessLevel } from './types';

export const READINESS_OPTIONS: { level: ReadinessLevel; label: string; hint: string }[] = [
  { level: 'fresh', label: 'Fresh', hint: 'Your usual targets' },
  { level: 'ok', label: 'OK', hint: 'Your usual targets' },
  { level: 'tired', label: 'Tired', hint: 'Lighter targets today' },
];
