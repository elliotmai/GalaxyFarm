import { boardJson, groupCaller, UNAVAILABLE } from "@/lib/board-http";
import { boardSires } from "@/lib/board-sires";

/**
 * GET /api/board/v1/sires?cow=<id or name>&breed=<breed>
 *
 * The bulls for one cow, screened the way the breeding desk screens them
 * (`lib/board-sires.ts`): carriers and close kin blocked with the reason,
 * untested bulls flagged, the tanks first. Hive passes only, from an owner or
 * member — the same rule as the breeding groups, since customers' cows and
 * semen are in the answer.
 */

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const now = new Date();
  const caller = await groupCaller(request, now, "records.read");
  if ("response" in caller) return caller.response;
  const params = new URL(request.url).searchParams;
  const cow = (params.get("cow") ?? "").trim();
  if (cow === "") return boardJson({ error: "bad_request", detail: "Name the cow." }, 400);
  if (cow.length > 120)
    return boardJson({ error: "bad_request", detail: "Name is too long." }, 400);
  const breed = params.get("breed")?.trim() || undefined;
  try {
    const result = await boardSires(caller.token, { cow, breed });
    return boardJson(result, result.ok ? 200 : result.error === "no_cow" ? 404 : 409);
  } catch (error) {
    console.error("[board:sires]", error);
    return UNAVAILABLE();
  }
}
