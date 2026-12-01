import { retryOnDroppedConnection } from "@galaxy-farm/infra-db";

import type { ApiToken } from "@/lib/api-token-store";
import { groupAccess } from "@/lib/board-groups";
import { authorizeBoardRequest } from "@/lib/board-store";

/**
 * The board API's HTTP edges (spec §4.3 "Connected apps"), shared by its two
 * route handlers so both refuse in exactly the same words.
 *
 * Server-to-server only: the caller is another app's function, never a
 * browser, so there is no CORS and no cookie — a bearer token or nothing.
 */

const JSON_HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };

export function boardJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

export const UNAUTHORIZED = () => boardJson({ error: "unauthorized" }, 401);
export const NOT_FOUND = () => boardJson({ error: "not_found" }, 404);
export const UNAVAILABLE = () => boardJson({ error: "unavailable" }, 503);

/**
 * The token, or the response to send instead.
 *
 * A database that cannot be reached is a 503, not a 401: telling a caller
 * its perfectly good token is bad would have it alarm somebody for nothing.
 */
export async function boardCaller(
  request: Request,
  now: Date,
): Promise<{ readonly token: ApiToken } | { readonly response: Response }> {
  try {
    const token = await retryOnDroppedConnection(() =>
      authorizeBoardRequest(request.headers.get("authorization"), now),
    );
    return token === undefined ? { response: UNAUTHORIZED() } : { token };
  } catch (error) {
    console.error("[board:auth]", error);
    return { response: UNAVAILABLE() };
  }
}

export const FORBIDDEN = () =>
  boardJson(
    {
      error: "forbidden",
      detail: "Only an owner or member of the farm, signed in through Hive, may do that.",
    },
    403,
  );

/**
 * The caller of a breeding-group route (`lib/board-groups.ts`): a person
 * signed in to Hive whose role here grants `capability`, or the response to
 * send instead.
 */
export async function groupCaller(
  request: Request,
  now: Date,
  capability: "records.read" | "records.write" | "breeding.log",
): Promise<{ readonly token: ApiToken } | { readonly response: Response }> {
  const caller = await boardCaller(request, now);
  if ("response" in caller) return caller;
  return groupAccess(caller.token, capability, now) ? caller : { response: FORBIDDEN() };
}

/** The JSON body as an object, or undefined when it is not one. */
export async function jsonBody(request: Request): Promise<Record<string, unknown> | undefined> {
  try {
    const body = (await request.json()) as unknown;
    return body !== null && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

/** A breeding-group write's outcome as HTTP. */
export function groupWriteResponse(
  outcome: { readonly ok: true } | { readonly ok: false; readonly error: string },
): Response {
  return outcome.ok
    ? boardJson(outcome)
    : boardJson({ error: "refused", detail: outcome.error }, 409);
}
