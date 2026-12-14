/**
 * A brake on guessing: the kiosk pairing code and the password sign-in.
 *
 * A pairing code is six characters, and a password is whatever somebody chose,
 * so both can be guessed by a script that keeps asking. This counts failures
 * per key (the caller's address, plus the email for a password) in a sliding
 * window, and refuses once there have been too many.
 *
 * Held in memory, so it is per server instance rather than global. That is
 * deliberate: it needs no table and no migration, and it still turns a script
 * that could try thousands of codes a minute into one that gets a handful
 * per instance per quarter hour. It never locks an email out from everywhere,
 * which would let anybody lock the owner out of their own farm by typing their
 * address wrong on purpose.
 */

export interface AttemptLimit {
  /** Failures allowed in the window before the key is refused. */
  readonly max: number;
  readonly windowMs: number;
}

export const PAIRING_LIMIT: AttemptLimit = { max: 8, windowMs: 15 * 60_000 };
export const SIGN_IN_LIMIT: AttemptLimit = { max: 10, windowMs: 15 * 60_000 };

const failures = new Map<string, number[]>();
/** Bounds the map, so a flood of distinct keys cannot grow it without end. */
const MAX_KEYS = 5_000;

function recent(key: string, limit: AttemptLimit, now: number): number[] {
  const kept = (failures.get(key) ?? []).filter((at) => now - at < limit.windowMs);
  // crud-guard: allow-unconfirmed — an in-memory failure count, not a record
  if (kept.length === 0) failures.delete(key);
  else failures.set(key, kept);
  return kept;
}

/** True when this key has failed too often lately to be allowed another try. */
export function isLimited(key: string, limit: AttemptLimit, now = Date.now()): boolean {
  return recent(key, limit, now).length >= limit.max;
}

/** Count one failed try against the key. */
export function countFailure(key: string, limit: AttemptLimit, now = Date.now()): void {
  const kept = recent(key, limit, now);
  if (kept.length === 0 && failures.size >= MAX_KEYS) {
    // Drop the oldest key rather than refuse to count: Maps keep insertion order.
    const oldest = failures.keys().next().value;
    // crud-guard: allow-unconfirmed — an in-memory failure count, not a record
    if (oldest !== undefined) failures.delete(oldest);
  }
  failures.set(key, [...kept, now]);
}

/** A success wipes the slate for that key. */
export function clearFailures(key: string): void {
  // crud-guard: allow-unconfirmed — an in-memory failure count, not a record
  failures.delete(key);
}

/** Forget everything. Tests only. */
export function resetAttemptLimits(): void {
  // crud-guard: allow-unconfirmed — an in-memory failure count, not a record
  failures.clear();
}

/**
 * The caller's address from the request headers, as Netlify passes it. Falls
 * back to one shared key, which still caps a single attacker the same way.
 */
export function callerKey(headers: { get(name: string): string | null }): string {
  const direct = headers.get("x-nf-client-connection-ip");
  if (direct !== null && direct !== "") return direct.trim();
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded !== null && forwarded !== "") return forwarded.split(",")[0]!.trim();
  return "unknown";
}
