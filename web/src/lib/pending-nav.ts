"use client";

import { useSyncExternalStore } from "react";

/**
 * The page that was clicked but hasn't arrived yet, so the sidebar can move
 * its highlight and the main area can show that page's outline on the click
 * itself instead of when the server answers.
 */
let current: string | null = null;
const listeners = new Set<() => void>();

function set(next: string | null) {
  current = next;
  for (const l of listeners) l();
}

/** Returns its own undo; a newer click is left alone. */
export function reportPending(href: string): () => void {
  set(href);
  return () => {
    if (current === href) set(null);
  };
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function usePendingHref(): string | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}
