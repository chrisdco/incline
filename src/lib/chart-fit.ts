/** Gap between points so the whole series fits the plot: the chart does not scroll. */
export function fitSpacing(count: number, room: number): number {
  return count > 1 && room > 0 ? room / (count - 1) : 40;
}

/** At most `max` items, evenly spread, always with the first and the last. */
export function spreadPoints<T>(items: T[], max: number): T[] {
  if (items.length <= max) return items;
  return Array.from({ length: max }, (_, i) => items[Math.round((i * (items.length - 1)) / (max - 1))]!);
}
