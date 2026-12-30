/** The newest task asked for while that flag's run was still going. */
const waiting = new WeakMap<object, () => Promise<void>>();

/**
 * One run at a time per `flag`. Asked again while running, the newest task runs
 * once after it, so the last values always win. Lives outside components
 * because React Compiler can't compile a `try/finally` inside one.
 */
export async function runExclusive(
  flag: { current: boolean },
  task: () => Promise<void>,
): Promise<void> {
  if (flag.current) {
    waiting.set(flag, task);
    return;
  }
  flag.current = true;
  try {
    await task();
  } finally {
    flag.current = false;
    const next = waiting.get(flag);
    waiting.delete(flag);
    if (next) await runExclusive(flag, next);
  }
}
