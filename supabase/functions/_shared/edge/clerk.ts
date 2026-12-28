/**
 * Clerk's Backend API, with the CLERK_SECRET_KEY function secret. Null when
 * the secret is missing or Clerk can't be reached; callers decide what that
 * means. Never log the response: it holds emails.
 */
export async function clerkApi(path: string, init: { method?: 'GET' | 'POST'; body?: unknown } = {}): Promise<{ status: number; body: unknown } | null> {
  const secret = Deno.env.get('CLERK_SECRET_KEY');
  if (!secret) return null;
  try {
    const res = await fetch(`https://api.clerk.com/v1${path}`, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(8_000),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    return null;
  }
}
