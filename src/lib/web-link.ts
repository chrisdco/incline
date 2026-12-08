/**
 * The Incline web app (Vercel project incline-web). Override per build with
 * EXPO_PUBLIC_WEB_URL when a custom domain lands; pages the app links to
 * (privacy, account deletion) must stay public in web/src/proxy.ts.
 */
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL?.trim() || 'https://incline-web.vercel.app').replace(/\/$/, '');

export const PRIVACY_URL = `${WEB_URL}/privacy`;
