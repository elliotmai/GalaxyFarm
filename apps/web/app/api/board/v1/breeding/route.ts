import {
  boardJson,
  groupCaller,
  groupWriteResponse,
  jsonBody,
  UNAVAILABLE,
} from "@/lib/board-http";
import { logBoardBreeding } from "@/lib/board-groups";

/**
 * POST /api/board/v1/breeding — log heats or breedings for cows in the group
 * being worked now, by tag, as the breeder's link does:
 *
 *   { kind: "heat" | "bred", tags: [...], when?: ISO, standing?, note?, dryRun? }
 *
 * Hive passes only, from an owner or member (`lib/board-groups.ts`).
 */

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const now = new Date();
  const caller = await groupCaller(request, now, "breeding.log");
  if ("response" in caller) return caller.response;
  const body = await jsonBody(request);
  if (body === undefined || !Array.isArray(body["tags"])) {
    return boardJson(
      { error: "bad_request", detail: 'Send { "kind": "heat", "tags": [...] }.' },
      400,
    );
  }
  try {
    return groupWriteResponse(
      await logBoardBreeding(
        caller.token,
        {
          kind:
            body["kind"] === "bred"
              ? "bred"
              : body["kind"] === "heat"
                ? "heat"
                : (String(body["kind"]) as "heat"),
          tags: body["tags"] as string[],
          when: typeof body["when"] === "string" ? body["when"] : undefined,
          standing: typeof body["standing"] === "boolean" ? body["standing"] : undefined,
          note: typeof body["note"] === "string" ? body["note"] : undefined,
          dryRun: body["dryRun"] === true,
        },
        now,
      ),
    );
  } catch (error) {
    console.error("[board:breeding]", error);
    return UNAVAILABLE();
  }
}
