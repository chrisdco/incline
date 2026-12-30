/**
 * One-click connect (contracts/mcp/oauth.ts): only a Clerk token issued for
 * this server is accepted, and clients can discover where to sign in.
 */
import { describe, expect, it } from 'vitest';

import { checkOauthClaims, isSessionToken, oauthClientLabel, protectedResourceMetadata, wwwAuthenticate } from '@/contracts/mcp/oauth';

const resource = 'https://x.supabase.co/functions/v1/incline-mcp';
const issuer = 'https://clerk.example.com';
const nowSec = 1_800_000_000;
const good = { iss: issuer, aud: [resource], exp: nowSec + 60, iat: nowSec - 5, sub: 'user_1', client_id: 'client_abc' };
const check = (p: Record<string, unknown>) => checkOauthClaims(p, { issuer, resource, nowSec });

describe('checkOauthClaims', () => {
  it('accepts a token for this server', () => {
    expect(check(good)).toEqual({ ok: true, value: { userId: 'user_1', clientId: 'client_abc', issuedAt: nowSec - 5 } });
    expect(check({ ...good, aud: `${resource}/mcp`, client_id: undefined, azp: 'c2' })).toMatchObject({ ok: true, value: { clientId: 'c2' } });
  });
  it('rejects a session token or one for another app (no matching aud)', () => {
    expect(check({ ...good, aud: 'authenticated' })).toEqual({ ok: false, reason: 'audience' });
    expect(check({ ...good, aud: undefined })).toEqual({ ok: false, reason: 'audience' });
  });
  it('rejects another issuer, expiry, no subject, no client', () => {
    expect(check({ ...good, iss: 'https://evil.example' })).toMatchObject({ reason: 'issuer' });
    expect(check({ ...good, exp: nowSec })).toMatchObject({ reason: 'expired' });
    expect(check({ ...good, sub: '' })).toMatchObject({ reason: 'subject' });
    expect(check({ ...good, client_id: undefined })).toMatchObject({ reason: 'client' });
  });
});

describe('discovery', () => {
  it('metadata names Clerk as the authorization server', () => {
    expect(protectedResourceMetadata(`${resource}/`, `${issuer}/`)).toMatchObject({ resource, authorization_servers: [issuer], bearer_methods_supported: ['header'] });
  });
  it('401 header points at the metadata', () => {
    expect(wwwAuthenticate('https://m', 'invalid_token')).toBe('Bearer realm="incline", resource_metadata="https://m", error="invalid_token"');
    expect(wwwAuthenticate(null)).toBe('Bearer realm="incline"');
  });
  it('labels clients', () => {
    expect(oauthClientLabel('https://claude.ai/oauth/client.json')).toBe('Claude');
    expect(oauthClientLabel('https://cursor.com/mcp.json')).toBe('cursor.com');
    expect(oauthClientLabel('x', 'My App')).toBe('My App');
  });
});

describe('isSessionToken', () => {
  const ours = ['authenticated'];
  it('takes the app and web sign-in, with our audience or none', () => {
    expect(isSessionToken({ sub: 'u1', aud: 'authenticated', role: 'authenticated' }, ours)).toBe(true);
    expect(isSessionToken({ sub: 'u1', sid: 's1', azp: 'https://x' }, ours)).toBe(true);
  });
  it('is not a token made for a connected app or another service', () => {
    expect(isSessionToken({ sub: 'u1', client_id: 'c1' }, ours)).toBe(false);
    expect(isSessionToken({ sub: 'u1', aud: 'authenticated', scope: 'openid' }, ours)).toBe(false);
    expect(isSessionToken({ sub: 'u1', aud: ['https://other'] }, ours)).toBe(false);
    expect(isSessionToken({ aud: 'authenticated' }, ours)).toBe(false);
  });
});
