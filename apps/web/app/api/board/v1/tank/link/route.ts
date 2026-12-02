import {
  boardJson,
  groupCaller,
  groupWriteResponse,
  jsonBody,
  UNAVAILABLE,
} from "@/lib/board-http";
import { linkBoardTank } from "@/lib/board-tank";

/**
 * POST /api/board/v1/tank/link — point every straw line of one bull at his
 * record: `{ sire, id }` for a record on file, or `{ sire, association,
 * regNumber }` to bring him and his pedigree across from the catalog first.
 * Takes `dryRun`, `key`, `at` and `mergeSuggested` (`lib/board-tank.ts`).
 *
 * Hive passes only, from an owner or member.
 */

export const dynamic = "force-dynamic";

const text = (value: unknown) => (typeof value === "string" ? value : undefined);

export async function POST(request: Request) {
  const now = new Date();
  const caller = await groupCaller(request, now, "records.write");
  if ("response" in caller) return caller.response;
  const body = await jsonBody(request);
  if (body === undefined || typeof body["sire"] !== "string") {
    return boardJson({ error: "bad_request", detail: 'Send { "sire": "...", ... }.' }, 400);
  }
  try {
    return groupWriteResponse(
      await linkBoardTank(
        caller.token,
        {
          sire: body["sire"],
          id: text(body["id"]),
          association: text(body["association"]),
          regNumber: text(body["regNumber"]),
          mergeSuggested: body["mergeSuggested"] === true,
          key: text(body["key"]),
          at: typeof body["at"] === "number" ? body["at"] : undefined,
          dryRun: body["dryRun"] === true,
        },
        now,
      ),
    );
  } catch (error) {
    console.error("[board:tank:link]", error);
    return UNAVAILABLE();
  }
}
