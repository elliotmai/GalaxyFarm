import { boardJson, groupCaller, UNAVAILABLE } from "@/lib/board-http";
import { boardAnimal } from "@/lib/board-animal";

/**
 * GET /api/board/v1/animal?animal=<id or name>
 *
 * One animal's record with her parents, grandparents and calves, so a chat can
 * answer "who is Andromeda's sire?". Hive passes only, from an owner or member
 * (customers' cattle are in the answer), the same rule as the sires route.
 */

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const caller = await groupCaller(request, new Date(), "records.read");
  if ("response" in caller) return caller.response;
  const animal = (new URL(request.url).searchParams.get("animal") ?? "").trim();
  if (animal === "") return boardJson({ error: "bad_request", detail: "Name the animal." }, 400);
  if (animal.length > 120)
    return boardJson({ error: "bad_request", detail: "Name is too long." }, 400);
  try {
    const result = await boardAnimal(caller.token, { animal });
    return boardJson(result, result.ok ? 200 : result.error === "no_animal" ? 404 : 409);
  } catch (error) {
    console.error("[board:animal]", error);
    return UNAVAILABLE();
  }
}
