import {
  boardJson,
  groupCaller,
  groupWriteResponse,
  jsonBody,
  UNAVAILABLE,
} from "@/lib/board-http";
import { addBoardOurCows } from "@/lib/board-groups";

/**
 * POST /api/board/v1/groups/{id}/cows — put some of the farm's own cows in a
 * group, by tag: `{ tags: [...], dryRun? }`.
 *
 * Hive passes only, from an owner or member (`lib/board-groups.ts`).
 */

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const now = new Date();
  const caller = await groupCaller(request, now, "records.write");
  if ("response" in caller) return caller.response;
  const { id } = await context.params;
  const body = await jsonBody(request);
  if (body === undefined || !Array.isArray(body["tags"])) {
    return boardJson({ error: "bad_request", detail: 'Send { "tags": [...] }.' }, 400);
  }
  try {
    return groupWriteResponse(
      await addBoardOurCows(
        caller.token,
        decodeURIComponent(id),
        { tags: body["tags"] as string[], dryRun: body["dryRun"] === true },
        now,
      ),
    );
  } catch (error) {
    console.error("[board:groups:cows]", error);
    return UNAVAILABLE();
  }
}
