import type { Actor } from "@galaxy-farm/core";

/**
 * `auth()` hands the session back as JSON, so the visit window's two dates
 * arrive as strings. Compared with a `Date` they answer false both ways, which
 * shut every sitter out of a visit that was still running.
 */
export function reviveActor(actor: Actor): Actor {
  const window = actor.accessWindow;
  if (window === undefined) return actor;
  return { ...actor, accessWindow: { from: new Date(window.from), to: new Date(window.to) } };
}
