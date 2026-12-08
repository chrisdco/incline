/**
 * Why `getExpoPushTokenAsync` failed. A build without FCM credentials (no
 * google-services.json) fails with a Firebase error on every try, so it is
 * "unsupported", not "offline"; anything else is retried on foreground.
 */
export function tokenErrorStatus(message: string): 'unsupported' | 'pending' {
  return /firebase|fcm|fis_auth|google play services|no_experience_id|project ?id/i.test(message) ? 'unsupported' : 'pending';
}
