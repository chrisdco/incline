/** Waits and answers about the connection, free of React and Expo so they can be tested. */

type FreshToken = (options?: { template?: string; skipCache?: boolean }) => Promise<string | null>;

function after<T>(ms: number, value: T): { promise: Promise<T>; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(value), ms);
  });
  return { promise, stop: () => clearTimeout(timer) };
}

/**
 * Asks the sign-in server for a new token. An answer, even a refusal, means it
 * can be reached; silence for `waitMs` means it can't. Offline the token call
 * itself keeps retrying for minutes, so the wait is ours.
 */
export async function signInServerReachable(getToken: FreshToken, isAnswer: (error: unknown) => boolean, waitMs = 8000): Promise<boolean> {
  const limit = after(waitMs, false);
  const asked = getToken({ skipCache: true }).then(
    () => true,
    (error: unknown) => isAnswer(error),
  );
  const reached = await Promise.race([asked, limit.promise]);
  limit.stop();
  return reached;
}

/**
 * Syncs until the change has left the phone. A sync that was already running
 * may have passed its upload step, so an ok with the change still waiting asks again.
 */
export async function sendChangeNow(
  sync: () => Promise<{ ok: boolean }>,
  stillWaiting: () => Promise<boolean>,
  { waitMs = 12000, pauseMs = 500 }: { waitMs?: number; pauseMs?: number } = {},
): Promise<boolean> {
  let over = false;
  const limit = after(waitMs, null);
  const attempts = async () => {
    while (!over) {
      const result = await sync();
      if (!(await stillWaiting())) return true;
      if (!result.ok) return false;
      await after(pauseMs, null).promise;
    }
    return false;
  };
  const sent = await Promise.race([attempts(), limit.promise]);
  over = true;
  limit.stop();
  return sent ?? !(await stillWaiting());
}
