export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  /**
   * Returns true if the action is allowed, false if rate-limited.
   */
  allow(key: string, maxEvents: number, windowMs: number, now = Date.now()): boolean {
    const timestamps = this.buckets.get(key) ?? [];
    const cutoff = now - windowMs;
    const recent = timestamps.filter((t) => t > cutoff);
    if (recent.length >= maxEvents) {
      this.buckets.set(key, recent);
      return false;
    }
    recent.push(now);
    this.buckets.set(key, recent);
    return true;
  }

  clearKey(prefix: string): void {
    for (const key of this.buckets.keys()) {
      if (key.startsWith(prefix)) {
        this.buckets.delete(key);
      }
    }
  }
}
