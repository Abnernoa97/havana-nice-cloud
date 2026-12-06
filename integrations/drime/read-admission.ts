/** One in-memory account-wide admission owner; no SQL, no persistent records.
 * Thumbnail budget is conservative until actual provider limits are known.
 * Originals are not subject to thumbnail pacing, only provider cooldown.
 */
export class DrimeReadAdmission {
  private tokens = 3;
  private last = 0;
  private blockedUntil = 0;
  admit(kind: 'thumbnail'|'media', now = Date.now()): number {
    if (now < this.blockedUntil) return Math.max(1, Math.ceil((this.blockedUntil-now)/1000));
    if (kind === 'media') return 0;
    if (!this.last) this.last = now;
    this.tokens = Math.min(3, this.tokens + Math.max(0, now-this.last) * 0.0015);
    this.last = now;
    if (this.tokens < 1) return Math.max(1, Math.ceil((1-this.tokens)/1.5));
    this.tokens -= 1;
    return 0;
  }
  cooldown(seconds: number, now = Date.now()): void {
    const duration = Math.max(1, Math.min(3600, Number.isFinite(seconds) ? seconds : 60));
    this.blockedUntil = Math.max(this.blockedUntil, now + duration*1000);
  }
}
