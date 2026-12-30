import { describe, expect, it } from 'vitest';

import config from '../../../web/next.config';

describe('the website protects its pages', () => {
  it('every page is sent with the headers', async () => {
    const rules = await config.headers!();
    const all = rules.find((r) => r.source === '/:path*')!.headers;
    const value = (key: string) => all.find((h) => h.key === key)?.value;
    expect(value('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    expect(value('X-Frame-Options')).toBe('DENY');
    expect(value('X-Content-Type-Options')).toBe('nosniff');
    expect(value('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(value('Permissions-Policy')).toContain('camera=()');
  });
});
