/**
 * Record product events and feedback locally (contracts/telemetry/events.ts).
 * Never throws and never blocks the caller: a failed write is dropped with a
 * console note. Upload happens with sync (uploadAppEvents).
 */
import { Platform } from 'react-native';
import * as Application from 'expo-application';
import type { SupabaseClient } from '@supabase/supabase-js';

import {
  cleanProps,
  EVENT_RETENTION_DAYS,
  FEEDBACK_MAX,
  type EventName,
  type EventProps,
  type FeedbackKind,
} from '@/contracts/telemetry/events';
import { openDatabase } from '@/db/client';
import { mutate } from '@/db/write';
import { captureError } from '@/lib/error-sink';
import { newUuid } from '@/lib/uuid';
import { useSettings } from '@/store/settings-store';

let currentScreen: string | null = null;
/** The route the user is on, set by the root layout; attached to events. */
export function setTelemetryScreen(screen: string | null): void {
  currentScreen = screen ? screen.slice(0, 120) : null;
}

/** Record one product event, if usage events are on. Fire and forget. */
export function recordEvent<N extends EventName>(name: N, props: EventProps[N]): void {
  if (!useSettings.getState().usageEventsEnabled) return;
  const row = { uuid: newUuid(), name, props: JSON.stringify(cleanProps(name, props)), screen: currentScreen, at: Date.now() };
  void mutate(['app_events'], (tx) =>
    tx.runAsync('INSERT INTO app_events (uuid, name, props, screen, at) VALUES (?, ?, ?, ?, ?)', row.uuid, row.name, row.props, row.screen, row.at),
  ).catch((err) => console.warn('[events] record failed', err));
}

/**
 * Save feedback locally first (so it's never lost offline); it uploads with
 * the next sync. Always recorded, whatever the usage-events setting says:
 * the person chose to send it.
 */
export async function sendFeedback(kind: FeedbackKind, message: string): Promise<void> {
  const text = message.trim().slice(0, FEEDBACK_MAX);
  if (!text) throw new Error('empty');
  await mutate(['app_events'], (tx) =>
    tx.runAsync(
      'INSERT INTO app_events (uuid, name, props, screen, at) VALUES (?, ?, ?, ?, ?)',
      newUuid(),
      'feedback',
      JSON.stringify({ kind, message: text }),
      currentScreen,
      Date.now(),
    ),
  );
  recordEvent('feedback_sent', { kind });
}

interface Row {
  id: number;
  uuid: string;
  name: string;
  props: string;
  screen: string | null;
  at: number;
}

const BATCH = 200;

/**
 * Upload unsent events and feedback (insert-own tables, ignore duplicates so
 * a retry after a lost response is harmless), then drop old local rows.
 */
export async function uploadAppEvents(client: SupabaseClient, userId: string): Promise<void> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<Row>('SELECT id, uuid, name, props, screen, at FROM app_events WHERE sent_at IS NULL ORDER BY id LIMIT ?', BATCH);
  if (rows.length) {
    const meta = { app_version: Application.nativeApplicationVersion ?? null, platform: Platform.OS };
    const feedback = rows.filter((r) => r.name === 'feedback');
    const events = rows.filter((r) => r.name !== 'feedback');
    const sent: number[] = [];
    if (feedback.length) {
      const { error } = await client.from('feedback').upsert(
        feedback.map((r) => {
          const p = JSON.parse(r.props) as { kind: FeedbackKind; message: string };
          return { id: r.uuid, user_id: userId, kind: p.kind, message: p.message, screen: r.screen, created_at: new Date(r.at).toISOString(), ...meta };
        }),
        { onConflict: 'id', ignoreDuplicates: true },
      );
      if (error) captureError(error, { where: 'events.feedback' });
      else sent.push(...feedback.map((r) => r.id));
    }
    if (events.length) {
      const { error } = await client.from('app_events').upsert(
        events.map((r) => ({ id: r.uuid, user_id: userId, name: r.name, props: JSON.parse(r.props), screen: r.screen, at: new Date(r.at).toISOString(), ...meta })),
        { onConflict: 'id', ignoreDuplicates: true },
      );
      if (error) captureError(error, { where: 'events.upload' });
      else sent.push(...events.map((r) => r.id));
    }
    if (sent.length) {
      const now = Date.now();
      await mutate(['app_events'], (tx) => tx.runAsync(`UPDATE app_events SET sent_at = ? WHERE id IN (${sent.map(() => '?').join(',')})`, now, ...sent));
    }
  }
  const cutoff = Date.now() - EVENT_RETENTION_DAYS.device * 86_400_000;
  await mutate(['app_events'], (tx) => tx.runAsync('DELETE FROM app_events WHERE at < ? AND sent_at IS NOT NULL', cutoff));
}
