import { boardJson, groupCaller, UNAVAILABLE } from "@/lib/board-http";
import { boardTankMatches } from "@/lib/board-tank";

/**
 * GET /api/board/v1/tank/matches?sire=<straw name>
 *
 * Who each unlinked bull in the tank could be: ancestors on file and catalog
 * animals, by registration number then name, only in a breed we have, each
 * with how sure it is (`lib/board-tank.ts`). Hive passes only.
 */

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const now = new Date();
  const caller = await groupCaller(request, now, "records.read");
  if ("response" in caller) return caller.response;
  const sire = new URL(request.url).searchParams.get("sire")?.trim() || undefined;
  if ((sire?.length ?? 0) > 160)
    return boardJson({ error: "bad_request", detail: "Name is too long." }, 400);
  try {
    return boardJson(await boardTankMatches(caller.token, { sire }));
  } catch (error) {
    console.error("[board:tank:matches]", error);
    return UNAVAILABLE();
  }
}
