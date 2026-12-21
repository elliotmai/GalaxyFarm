import { NextResponse } from "next/server";

import { currentActor } from "@/lib/auth";
import { parseCciPage, parseScoLots, scoTitle, siteOf } from "@/lib/sale-page";

/**
 * /api/import/sale-page: read a sale from its auction page (Eli, 2026-12-21).
 *
 * Server-side because neither site sends a CORS header. Reads only: it returns
 * what it understood and the screen shows it for approval before anything is
 * saved. The link is checked against the two known sites first, which is what
 * keeps this from being an open proxy.
 */

export const dynamic = "force-dynamic";

const TIMEOUT_MS = 25_000;
const AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";

async function get(url: string, accept: string, extra: Record<string, string> = {}) {
  return fetch(url, {
    headers: { "user-agent": AGENT, accept, ...extra },
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
}

export async function POST(request: Request) {
  const actor = await currentActor();
  if (actor === undefined) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { url?: unknown };
  const site = typeof body.url === "string" ? siteOf(body.url) : undefined;
  if (site === undefined) {
    return NextResponse.json(
      { error: "Paste a lots link from cci.auction or sconlinesales.com." },
      { status: 400 },
    );
  }

  try {
    if (site.site === "cci") {
      const response = await get(site.url, "text/html");
      if (!response.ok) {
        return NextResponse.json(
          { error: `cci.auction answered ${response.status}.` },
          { status: 502 },
        );
      }
      const sale = parseCciPage(await response.text(), site.url);
      if (sale === undefined || sale.lots.length === 0) {
        return NextResponse.json(
          { error: "No lots were found on that page. Is it the lots link?" },
          { status: 422 },
        );
      }
      return NextResponse.json({ sale });
    }

    const [page, lots] = await Promise.all([
      get(site.url, "text/html"),
      get(`https://www.sconlinesales.com/Lots/Index/${site.id}`, "application/json", {
        "x-requested-with": "XMLHttpRequest",
      }),
    ]);
    if (!lots.ok) {
      return NextResponse.json(
        { error: `sconlinesales.com answered ${lots.status}.` },
        { status: 502 },
      );
    }
    const title = page.ok ? scoTitle(await page.text()) : undefined;
    const sale = parseScoLots(await lots.json().catch(() => undefined), title, site.url);
    if (sale === undefined || sale.lots.length === 0) {
      return NextResponse.json({ error: "No lots were found for that sale." }, { status: 422 });
    }
    return NextResponse.json({ sale });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error && error.name === "TimeoutError"
            ? "The sale site took too long to answer. Try again."
            : "The sale site could not be reached.",
      },
      { status: 502 },
    );
  }
}
