import {
  boardJson,
  groupCaller,
  groupWriteResponse,
  jsonBody,
  NOT_FOUND,
  UNAVAILABLE,
} from "@/lib/board-http";
import { changeBoardChore } from "@/lib/board-chores";

/**
 * POST /api/board/v1/chore-list/{id} — change or delete one chore, by the id
 * `GET /api/board/v1/chore-list` gives: `{ title?, detail?, repeat?, days?,
 * dueOn?, timeOfDay?, weather?, zone?, assignee?, active?, remove?, dryRun? }`.
 * A field left out stays; `null` clears detail, timeOfDay, weather, zone and
 * assignee. `remove: true` deletes it.
 *
 * Hive passes only, from an owner or member (`lib/board-chores.ts`).
 */

export const dynamic = "force-dynamic";

/** A string, `null` (clear it), or left out. */
const field = (body: Record<string, unknown>, name: string) => {
  const value = body[name];
  return value === null ? null : typeof value === "string" ? value : undefined;
};

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const now = new Date();
  const caller = await groupCaller(request, now, "records.write");
  if ("response" in caller) return caller.response;
  const { id } = await context.params;
  const body = await jsonBody(request);
  if (body === undefined)
    return boardJson({ error: "bad_request", detail: "Send a JSON object." }, 400);
  try {
    const outcome = await changeBoardChore(
      caller.token,
      id,
      {
        title: typeof body["title"] === "string" ? body["title"] : undefined,
        detail: field(body, "detail"),
        repeat: typeof body["repeat"] === "string" ? body["repeat"] : undefined,
        days: body["days"],
        dueOn: typeof body["dueOn"] === "string" ? body["dueOn"] : undefined,
        timeOfDay: field(body, "timeOfDay"),
        weather: field(body, "weather"),
        zone: field(body, "zone"),
        assignee: field(body, "assignee"),
        active: typeof body["active"] === "boolean" ? body["active"] : undefined,
        remove: body["remove"] === true,
        dryRun: body["dryRun"] === true,
      },
      now,
    );
    if (!outcome.ok && "notFound" in outcome) return NOT_FOUND();
    return groupWriteResponse(outcome);
  } catch (error) {
    console.error("[board:chore-list:change]", error);
    return UNAVAILABLE();
  }
}
