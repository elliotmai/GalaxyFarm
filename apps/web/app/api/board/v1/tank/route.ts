import { boardJson, groupCaller, UNAVAILABLE } from "@/lib/board-http";
import { boardTank } from "@/lib/board-tank";

/**
 * GET /api/board/v1/tank?unlinked=1
 *
 * The semen tank by bull, each with the record his straws point at, if any
 * (`lib/board-tank.ts`). Hive passes only, from an owner or member, since
 * customers' straws are in the answer.
 */

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const now = new Date();
  const caller = await groupCaller(request, now, "records.read");
  if ("response" in caller) return caller.response;
  const unlinked = new URL(request.url).searchParams.get("unlinked");
  try {
    return boardJson(
      await boardTank(caller.token, { unlinkedOnly: unlinked === "1" || unlinked === "true" }),
    );
  } catch (error) {
    console.error("[board:tank]", error);
    return UNAVAILABLE();
  }
}
