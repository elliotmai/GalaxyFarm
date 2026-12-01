import {
  boardJson,
  groupCaller,
  groupWriteResponse,
  jsonBody,
  UNAVAILABLE,
} from "@/lib/board-http";
import { boardGroups, createBoardGroup } from "@/lib/board-groups";

/**
 * GET  /api/board/v1/groups — the open breeding groups, who is in each, and
 *      the farm's customers to pick an owner from.
 * POST /api/board/v1/groups — start a new group:
 *      `{ name, startsOn: "YYYY-MM-DD", notes?, key?, at?, dryRun? }`.
 *
 * Hive passes only, from an owner or member (`lib/board-groups.ts`).
 */

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const now = new Date();
  const caller = await groupCaller(request, now, "records.read");
  if ("response" in caller) return caller.response;
  try {
    return boardJson(await boardGroups(caller.token, now));
  } catch (error) {
    console.error("[board:groups]", error);
    return UNAVAILABLE();
  }
}

export async function POST(request: Request) {
  const now = new Date();
  const caller = await groupCaller(request, now, "records.write");
  if ("response" in caller) return caller.response;
  const body = await jsonBody(request);
  if (body === undefined)
    return boardJson({ error: "bad_request", detail: "Send a JSON object." }, 400);
  try {
    return groupWriteResponse(
      await createBoardGroup(
        caller.token,
        {
          name: String(body["name"] ?? ""),
          startsOn: String(body["startsOn"] ?? ""),
          notes: typeof body["notes"] === "string" ? body["notes"] : undefined,
          key: typeof body["key"] === "string" ? body["key"] : undefined,
          at: typeof body["at"] === "number" ? body["at"] : undefined,
          dryRun: body["dryRun"] === true,
        },
        now,
      ),
    );
  } catch (error) {
    console.error("[board:groups:create]", error);
    return UNAVAILABLE();
  }
}
