import type { PedigreeEntry, RegistryGraph } from "@galaxy-farm/module-cattle";

import { lotRegistration, numberForms, type LotRegistration } from "@/lib/sale-registrations";

/**
 * Is this lot's animal in the crawled catalog? (Eli, 2026-12-21.)
 *
 * One lookup per animal, a handful at a time: the catalog is 1.4 million
 * animals behind a pooler, and a sale is a few hundred.
 */

export type CatalogStatus = "catalog" | "missing" | "unknown";

export interface CatalogCheck {
  readonly key: string;
  readonly status: CatalogStatus;
  readonly registration?: LotRegistration | undefined;
  readonly name?: string | undefined;
  readonly pedigree?: readonly PedigreeEntry[] | undefined;
}

export interface CheckItem {
  readonly key: string;
  readonly registration?: string | undefined;
  readonly breed?: string | undefined;
}

const BATCH = 12;
export const MAX_ITEMS = 1200;

async function one(
  graph: RegistryGraph,
  item: CheckItem,
  withPedigree: boolean,
): Promise<CatalogCheck> {
  const registration = lotRegistration(item.registration, item.breed);
  if (registration === undefined) return { key: item.key, status: "unknown" };
  for (const number of numberForms(registration.regNumber)) {
    try {
      const animal = await graph.get(registration.association, number);
      if (animal === undefined) continue;
      let pedigree: PedigreeEntry[] | undefined;
      if (withPedigree) {
        const rows = await graph.pedigree(registration.association, number, 3);
        pedigree = rows
          .filter((row) => row.generation > 0 && row.name.trim() !== "")
          .map((row) => ({
            relation: row.position,
            ancestor: row.name.slice(0, 160),
            generation: row.generation,
          }))
          .slice(0, 64);
      }
      return {
        key: item.key,
        status: "catalog",
        registration,
        name: animal.name,
        ...(pedigree === undefined || pedigree.length === 0 ? {} : { pedigree }),
      };
    } catch {
      return { key: item.key, status: "unknown", registration };
    }
  }
  return { key: item.key, status: "missing", registration };
}

export async function checkCatalog(
  graph: RegistryGraph,
  items: readonly CheckItem[],
  withPedigree: boolean,
): Promise<CatalogCheck[]> {
  const out: CatalogCheck[] = [];
  const list = items.slice(0, MAX_ITEMS);
  for (let at = 0; at < list.length; at += BATCH) {
    out.push(
      ...(await Promise.all(list.slice(at, at + BATCH).map((i) => one(graph, i, withPedigree)))),
    );
  }
  return out;
}
