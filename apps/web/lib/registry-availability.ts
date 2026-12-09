/**
 * What the catalog lookup answers when it is not connected on this server.
 *
 * Not an error. The catalog is an optional extra (lib/registry.ts), so a server
 * without it answers 200 with `available: false` rather than 503: a 503 is
 * logged by the browser as a failed request on every search, and nothing has
 * failed. Client-safe on purpose, so the routes and both screens share it.
 *
 * A reply with no `available` field is a connected catalog, so older answers
 * and test doubles keep working.
 */

export const REGISTRY_NOT_SET_UP = "Registry lookup isn't set up here.";

/** Read the answer: true unless the server said the catalog is not connected. */
export function registryAvailable(answer: { readonly available?: boolean }): boolean {
  return answer.available !== false;
}
