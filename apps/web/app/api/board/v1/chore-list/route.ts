import {
  boardJson,
  groupCaller,
  groupWriteResponse,
  jsonBody,
  UNAVAILABLE,
} from "@/lib/board-http";
import { boardChoreList, createBoardChore } from "@/lib/board-chores";

/**
 * GET  /api/board/v1/chore-list — the repeating chores, the one-off chores
 *      still to do (or due from today on), and the people and places a chore
 *      can be given.
 * POST /api/board/v1/chore-list — add a chore:
 *      `{ title, detail?, repeat?: "daily" | "weekly" | "monthly", days?,
 *         dueOn?: "YYYY-MM-DD", timeOfDay?, weather?, zone?, assignee?,
 *         key?, at?, dryRun? }`. No `repeat` is a one-off chore.
 *
 * Hive passes only, from an owner or member (`lib/board-chores.ts`).
 */

export const dynamic = "force-dynamic";

const str = (value: unknown) => (typeof value === "string" ? value : undefined);

export async function GET(request: Request) {
  const now = new Date();
  const caller = await groupCaller(request, now, "records.read");
  if ("response" in caller) return caller.response;
  try {
    return boardJson(await boardChoreList(caller.token, now));
  } catch (error) {
    console.error("[board:chore-list]", error);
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
      await createBoardChore(
        caller.token,
        {
          title: String(body["title"] ?? ""),
          detail: str(body["detail"]),
          repeat: str(body["repeat"]),
          days: body["days"],
          dueOn: str(body["dueOn"]),
          timeOfDay: str(body["timeOfDay"]),
          weather: str(body["weather"]),
          zone: str(body["zone"]),
          assignee: str(body["assignee"]),
          key: str(body["key"]),
          at: typeof body["at"] === "number" ? body["at"] : undefined,
          dryRun: body["dryRun"] === true,
        },
        now,
      ),
    );
  } catch (error) {
    console.error("[board:chore-list:create]", error);
    return UNAVAILABLE();
  }
}
