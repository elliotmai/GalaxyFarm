import { fromDollars } from "@galaxy-farm/core";
import type { SaleLot } from "@galaxy-farm/module-cattle";

import { mergeLinks, type LotInput } from "@/lib/sale-import";
import type { PageLot, PageSale } from "@/lib/sale-page";

/**
 * What to do with a sale page's lots once they are read: the new ones become
 * lots, the ones already here only get what they were missing. Your ratings,
 * notes and a price you typed are never overwritten.
 */

export type PagePatch = Partial<
  Pick<
    SaleLot,
    | "breed"
    | "sex"
    | "birthDate"
    | "registration"
    | "sire"
    | "dam"
    | "bredStatus"
    | "bredTo"
    | "description"
    | "catalogNotes"
    | "links"
    | "result"
    | "soldPrice"
  >
>;

export interface PagePlan {
  readonly fresh: Omit<LotInput, "saleId">[];
  readonly updates: { readonly lot: SaleLot; readonly patch: PagePatch }[];
}

export function lotFromPage(page: PageLot): Omit<LotInput, "saleId"> {
  return {
    lotNumber: page.lotNumber,
    name: page.name,
    ...(page.breed === undefined ? {} : { breed: page.breed }),
    sex: page.sex ?? "other",
    ...(page.birthDate === undefined ? {} : { birthDate: new Date(`${page.birthDate}T12:00:00`) }),
    ...(page.registration === undefined ? {} : { registration: page.registration }),
    ...(page.sire === undefined ? {} : { sire: page.sire }),
    ...(page.dam === undefined ? {} : { dam: page.dam }),
    ...(page.bredStatus === undefined ? {} : { bredStatus: page.bredStatus }),
    ...(page.bredTo === undefined ? {} : { bredTo: page.bredTo }),
    ...(page.description === undefined ? {} : { description: page.description }),
    ...(page.catalogNotes === undefined ? {} : { catalogNotes: page.catalogNotes }),
    pedigree: [],
    links: page.links,
    verdict: "unseen",
    ...(page.result === undefined || page.soldPrice === undefined
      ? {}
      : { result: page.result, soldPrice: fromDollars(page.soldPrice / 100) }),
    bought: false,
  };
}

export function planPageLots(existing: readonly SaleLot[], page: readonly PageLot[]): PagePlan {
  const have = new Map(existing.map((lot) => [lot.lotNumber.toLowerCase(), lot]));
  const fresh: Omit<LotInput, "saleId">[] = [];
  const updates: { lot: SaleLot; patch: PagePatch }[] = [];
  for (const incoming of page) {
    const lot = have.get(incoming.lotNumber.toLowerCase());
    if (lot === undefined) {
      fresh.push(lotFromPage(incoming));
      continue;
    }
    const patch: { -readonly [K in keyof PagePatch]: PagePatch[K] } = {};
    if (lot.sex === "other" && incoming.sex !== undefined && incoming.sex !== "other")
      patch.sex = incoming.sex;
    if (lot.registration === undefined && incoming.registration !== undefined)
      patch.registration = incoming.registration;
    if (lot.sire === undefined && incoming.sire !== undefined) patch.sire = incoming.sire;
    if (lot.dam === undefined && incoming.dam !== undefined) patch.dam = incoming.dam;
    if (lot.breed === undefined && incoming.breed !== undefined) patch.breed = incoming.breed;
    if (lot.bredTo === undefined && incoming.bredTo !== undefined) patch.bredTo = incoming.bredTo;
    if (lot.description === undefined && incoming.description !== undefined)
      patch.description = incoming.description;
    const links = mergeLinks(lot.links, incoming.links);
    if (links.length !== lot.links.length) patch.links = links;
    if (
      lot.result === undefined &&
      incoming.result !== undefined &&
      incoming.soldPrice !== undefined
    ) {
      patch.result = incoming.result;
      patch.soldPrice = fromDollars(incoming.soldPrice / 100);
    }
    if (Object.keys(patch).length > 0) updates.push({ lot, patch });
  }
  return { fresh, updates };
}

export async function readSalePage(
  url: string,
): Promise<{ ok: true; sale: PageSale } | { ok: false; error: string }> {
  try {
    const response = await fetch("/api/import/sale-page", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const body = (await response.json().catch(() => ({}))) as { sale?: PageSale; error?: string };
    if (!response.ok || body.sale === undefined) {
      return { ok: false, error: body.error ?? "That sale could not be read." };
    }
    return { ok: true, sale: body.sale };
  } catch {
    return { ok: false, error: "You look to be offline. Reading a sale needs a connection." };
  }
}
