import {
  boardJson,
  groupCaller,
  groupWriteResponse,
  jsonBody,
  UNAVAILABLE,
} from "@/lib/board-http";
import { addBoardOwner } from "@/lib/board-groups";

/**
 * POST /api/board/v1/groups/{id}/owners — an owner and the cattle they are
 * bringing to a group:
 *
 *   { ownerId? | ownerName, phone?, droppedOffOn?, pickUpOn?, tags?, head?,
 *     tagColor?, service?, ownerPullsCidrs?, breedingOn?, site?, notes?,
 *     key?, at?, dryRun? }
 *
 * `breedingOn` and `site` go with the service "on_site": the day the farm
 * goes to breed at their place, and where.
 *
 * Hive passes only, from an owner or member (`lib/board-groups.ts`).
 */

export const dynamic = "force-dynamic";

// A blank is nothing sent: `breedingOn: ""` on an ordinary booking is no day to refuse.
const str = (value: unknown) =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const now = new Date();
  const caller = await groupCaller(request, now, "records.write");
  if ("response" in caller) return caller.response;
  const { id } = await context.params;
  const body = await jsonBody(request);
  if (body === undefined)
    return boardJson({ error: "bad_request", detail: "Send a JSON object." }, 400);
  try {
    return groupWriteResponse(
      await addBoardOwner(
        caller.token,
        decodeURIComponent(id),
        {
          ownerId: str(body["ownerId"]),
          ownerName: str(body["ownerName"]),
          phone: str(body["phone"]),
          droppedOffOn: str(body["droppedOffOn"]),
          pickUpOn: str(body["pickUpOn"]),
          tags: Array.isArray(body["tags"]) ? (body["tags"] as string[]) : undefined,
          head: typeof body["head"] === "number" ? body["head"] : undefined,
          tagColor: str(body["tagColor"]),
          service: str(body["service"]),
          ownerPullsCidrs:
            typeof body["ownerPullsCidrs"] === "boolean" ? body["ownerPullsCidrs"] : undefined,
          breedingOn: str(body["breedingOn"]),
          site: str(body["site"]),
          notes: str(body["notes"]),
          key: str(body["key"]),
          at: typeof body["at"] === "number" ? body["at"] : undefined,
          dryRun: body["dryRun"] === true,
        },
        now,
      ),
    );
  } catch (error) {
    console.error("[board:groups:owner]", error);
    return UNAVAILABLE();
  }
}
