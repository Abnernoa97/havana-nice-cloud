/**
 * Single retry delay shared by Google chunk-upload and media-registration
 * retries. Preserve the original linear 500ms, 1000ms, 1500ms, 2000ms
 * sequence, including the chunk loop's final failed attempt delay.
 *
 * No timers or network requests are created here.
 */
export function uploadRetryDelayMs(zeroBasedAttempt: number): number {
  return 500 * (zeroBasedAttempt + 1);
}
