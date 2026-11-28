import { revalidatePath } from "next/cache";

import { boardCaller, boardJson, UNAVAILABLE } from "@/lib/board-http";
import { boardEggs, logBoardEggs } from "@/lib/board-store";

/**
 * The egg count for a connected app (spec §4.3 "Connected apps", §4.4):
 * Egg Quick-Entry without leaving the app that ticked the egg round, so Hive's
 * fridge board can count the basket in a popup of its own instead of opening
 * `/kiosk/eggs` in a frame.
 *
 *   GET  /api/board/v1/eggs                     → { date, flocks, today, max }
 *   POST /api/board/v1/eggs  { count, flockId? } → { ok: true, ...the same }
 *
 * The write is the kiosk's own (`recordEggLog` through `applyPushAndMark`),
 * attributed to the token as a tick is.
 */

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const now = new Date();
  const caller = await boardCaller(request, now);
  if ("response" in caller) return caller.response;

  try {
    return boardJson(await boardEggs(caller.token, now));
  } catch (error) {
    console.error("[board:eggs]", error);
    return UNAVAILABLE();
  }
}

export async function POST(request: Request) {
  const now = new Date();
  const caller = await boardCaller(request, now);
  if ("response" in caller) return caller.response;

  let body: Record<string, unknown> | null;
  try {
    body = (await request.json()) as Record<string, unknown> | null;
  } catch {
    body = null;
  }
  const count = body?.["count"];
  const flockId = body?.["flockId"];
  if (
    typeof count !== "number" ||
    !Number.isInteger(count) ||
    count < 1 ||
    (flockId !== undefined &&
      (typeof flockId !== "string" || flockId === "" || flockId.length > 200))
  ) {
    return boardJson(
      {
        error: "bad_request",
        detail: 'Send { "count": <whole number, 1 or more>, "flockId"?: "<id>" }.',
      },
      400,
    );
  }

  let outcome: Awaited<ReturnType<typeof logBoardEggs>>;
  try {
    outcome = await logBoardEggs(
      caller.token,
      { count, ...(typeof flockId === "string" ? { flockId } : {}) },
      now,
    );
  } catch (error) {
    console.error("[board:eggs:log]", error);
    return UNAVAILABLE();
  }
  if (outcome.kind === "refused") {
    return boardJson({ error: "refused", detail: outcome.reason }, 409);
  }

  // The pages the kiosk's own egg log refreshes. After the write, and never
  // allowed to turn a saved count into an error.
  try {
    revalidatePath("/kiosk/eggs");
  } catch (error) {
    console.error("[board:revalidate]", error);
  }
  return boardJson({ ok: true, ...outcome.eggs });
}
