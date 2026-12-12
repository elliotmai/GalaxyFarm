/**
 * What a tapped tick shows until the synced store agrees (decision 99).
 *
 * A tap is drawn at once, ahead of the write and the sync that follows it.
 * Once the store says the same, or the screen no longer draws that tick, the
 * override is dropped, so the stored record, and a change made on another
 * screen, is the authority again. The chore board keeps the same rule.
 */
export function unsettled(
  overrides: ReadonlyMap<string, boolean>,
  stored: ReadonlyMap<string, boolean>,
): ReadonlyMap<string, boolean> {
  const next = new Map(
    [...overrides].filter(([id, shown]) => stored.has(id) && stored.get(id) !== shown),
  );
  return next.size === overrides.size ? overrides : next;
}
