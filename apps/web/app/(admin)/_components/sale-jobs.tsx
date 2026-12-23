"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";
import { saleLotSchema, type SaleLot } from "@galaxy-farm/module-cattle";

import { useSyncEngine } from "@/app/_components/sync-provider";
import { useMutations } from "@/lib/local/mutations";
import type { CatalogCheck } from "@/lib/sale-catalog-check";
import { lotRegistration } from "@/lib/sale-registrations";

/**
 * Work on a sale that keeps going when you leave its page (Eli, 2026-12-22).
 *
 * Checking registrations and saving pictures take a while on a big sale, and
 * they used to live inside the open sale screen, so walking away stopped them.
 * They live here instead, above every admin page, and finish with a toast whose
 * button opens the sale on the right panel.
 */

export interface RegistrationJob {
  readonly state: "running" | "done" | "failed";
  readonly checks?: readonly CatalogCheck[];
  readonly error?: string;
}

export interface SaveJob {
  readonly state: "running" | "done";
  readonly done: number;
  readonly total: number;
}

interface SaleJobs {
  readonly registrations: (saleId: string) => RegistrationJob | undefined;
  readonly saving: (saleId: string) => SaveJob | undefined;
  readonly checkRegistrations: (
    sale: { id: string; name: string },
    lots: readonly SaleLot[],
  ) => void;
  readonly saveCopies: (sale: { id: string; name: string }, lots: readonly SaleLot[]) => void;
}

const Context = createContext<SaleJobs | undefined>(undefined);

export function useSaleJobs(): SaleJobs {
  const jobs = useContext(Context);
  if (jobs === undefined) throw new Error("useSaleJobs must be used inside <SaleJobsProvider>");
  return jobs;
}

async function askSave(
  lotId: string,
  link: { url: string; kind: string },
): Promise<{ state: string; key?: string }> {
  try {
    const response = await fetch("/api/storage/save-link", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lotId, url: link.url, kind: link.kind }),
    });
    const body = (await response.json().catch(() => ({}))) as { state?: string; key?: string };
    if (!response.ok) return { state: "failed" };
    return { state: body.state ?? "failed", ...(body.key ? { key: body.key } : {}) };
  } catch {
    return { state: "offline" };
  }
}

export function SaleJobsProvider({
  propertyId,
  actorId,
  children,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly children: ReactNode;
}) {
  const { show } = useToast();
  const router = useRouter();
  const { store } = useSyncEngine();
  const lotApi = useMutations<SaleLot>("saleLots", "saleLots", saleLotSchema, propertyId, actorId);
  const [registrationJobs, setRegistrationJobs] = useState<Record<string, RegistrationJob>>({});
  const [saveJobs, setSaveJobs] = useState<Record<string, SaveJob>>({});
  const running = useRef(new Set<string>());

  const open = useCallback(
    (saleId: string, panel?: "registrations") => () =>
      router.push(
        `/admin/cattle/prospects/${saleId}${panel === undefined ? "" : `#panel=${panel}`}`,
      ),
    [router],
  );

  const checkRegistrations = useCallback<SaleJobs["checkRegistrations"]>(
    (sale, lots) => {
      const id = `registrations:${sale.id}`;
      if (running.current.has(id)) return;
      const items = lots
        .filter((lot) => lotRegistration(lot.registration, lot.breed) !== undefined)
        .slice(0, 1200)
        .map((lot) => ({ key: lot.id, registration: lot.registration, breed: lot.breed }));
      if (items.length === 0) return;
      running.current.add(id);
      setRegistrationJobs((all) => ({ ...all, [sale.id]: { state: "running" } }));
      void (async () => {
        let job: RegistrationJob;
        try {
          const response = await fetch("/api/registry/sale-check", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ items }),
          });
          const body = (await response.json().catch(() => ({}))) as {
            available?: boolean;
            results?: CatalogCheck[];
            error?: string;
          };
          if (!response.ok)
            job = { state: "failed", error: body.error ?? "The catalog could not be checked." };
          else if (body.available === false)
            job = { state: "failed", error: "The catalog is not connected here." };
          else job = { state: "done", checks: body.results ?? [] };
        } catch {
          job = {
            state: "failed",
            error: "You look to be offline. Checking the catalog needs a connection.",
          };
        }
        // crud-guard: allow-unconfirmed — forgets an in-memory job marker, destroys no record
        running.current.delete(id);
        setRegistrationJobs((all) => ({ ...all, [sale.id]: job }));
        if (job.state === "done") {
          const checks = job.checks ?? [];
          const found = checks.filter((c) => c.status === "catalog").length;
          const missing = checks.filter((c) => c.status === "missing").length;
          show({
            message: `${sale.name}: ${found} registrations in the catalog, ${missing} new for the crawlers`,
            tone: "success",
            action: { label: "See them", onAct: open(sale.id, "registrations") },
          });
        } else {
          show({
            message: job.error ?? "The catalog could not be checked.",
            tone: "danger",
            action: { label: "Open sale", onAct: open(sale.id, "registrations") },
          });
        }
      })();
    },
    [open, show],
  );

  const saveCopies = useCallback<SaleJobs["saveCopies"]>(
    (sale, lots) => {
      const id = `saving:${sale.id}`;
      if (running.current.has(id)) return;
      const queue = lots
        .flatMap((lot) =>
          lot.links
            .filter((l) => l.kind !== "page" && l.savedKey === undefined)
            .map((link) => ({ lotId: lot.id, url: link.url, kind: link.kind })),
        )
        .slice(0, 200);
      if (queue.length === 0) return;
      running.current.add(id);
      setSaveJobs((all) => ({
        ...all,
        [sale.id]: { state: "running", done: 0, total: queue.length },
      }));
      void (async () => {
        let gained = 0;
        let waiting = 0;
        let failed = 0;
        let offline = false;
        for (const [index, entry] of queue.entries()) {
          const answer = await askSave(entry.lotId, entry);
          if (answer.state === "saved" && answer.key !== undefined) {
            // The lot as it is now, not as it was when this started: the
            // person may have edited it, or an earlier save changed its links.
            const current = await store
              ?.repository<SaleLot>("saleLots")
              .findById(entry.lotId as Ulid);
            if (current !== undefined) {
              const next = current.links.map((l) =>
                l.url === entry.url ? { ...l, savedKey: answer.key } : l,
              );
              const result = await lotApi.update(current.id, { links: next });
              if (result.ok) gained += 1;
              else failed += 1;
            }
          } else if (answer.state === "waiting") waiting += 1;
          else if (answer.state === "offline") {
            offline = true;
            break;
          } else failed += 1;
          setSaveJobs((all) => ({
            ...all,
            [sale.id]: { state: "running", done: index + 1, total: queue.length },
          }));
        }
        // crud-guard: allow-unconfirmed — forgets an in-memory job marker, destroys no record
        running.current.delete(id);
        setSaveJobs((all) => {
          const { [sale.id]: _gone, ...rest } = all;
          return rest;
        });
        show({
          message: offline
            ? `${sale.name}: you went offline; ${gained} copies saved so far`
            : `${sale.name}: saved ${gained} pictures${waiting === 0 ? "" : `, ${waiting} videos queued for the overnight copy`}${failed === 0 ? "" : `, ${failed} could not be copied`}`,
          tone: offline || (gained === 0 && waiting === 0) ? "danger" : "success",
          action: { label: "Open sale", onAct: open(sale.id) },
        });
      })();
    },
    [lotApi, open, show, store],
  );

  const value = useMemo<SaleJobs>(
    () => ({
      registrations: (saleId) => registrationJobs[saleId],
      saving: (saleId) => saveJobs[saleId],
      checkRegistrations,
      saveCopies,
    }),
    [registrationJobs, saveJobs, checkRegistrations, saveCopies],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
