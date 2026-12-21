"use client";

import { useEffect, useMemo, useState } from "react";

import { Button, Modal, useToast } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";
import type { CattleProfile, SaleLot } from "@galaxy-farm/module-cattle";

import { useRecords } from "@/lib/local/use-records";
import type { Mutations } from "@/lib/local/mutations";
import type { CatalogCheck } from "@/lib/sale-catalog-check";
import { lotRegistration, numberForms } from "@/lib/sale-registrations";

/**
 * Where each lot's registration number stands (Eli, 2026-12-21): in the
 * crawled catalog, in our own herd, or new. The new ones are picked up by the
 * crawl box's daily run (`/api/cron/crawl-queue`), so there is nothing to send
 * here; this says what will happen and fills in the pedigree from the catalog
 * where it has one.
 */

const key = (association: string, regNumber: string) => `${association}:${regNumber}`;

export function RegistrationsSheet({
  saleName,
  lots,
  propertyId,
  lotApi,
  onClose,
}: {
  readonly saleName: string;
  readonly lots: readonly SaleLot[];
  readonly propertyId: Ulid;
  readonly lotApi: Mutations<SaleLot>;
  readonly onClose: () => void;
}) {
  const { show } = useToast();
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", { propertyId });
  const [checks, setChecks] = useState<CatalogCheck[] | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const withNumbers = useMemo(
    () => lots.filter((lot) => lotRegistration(lot.registration, lot.breed) !== undefined),
    [lots],
  );

  const herd = useMemo(() => {
    const ours = new Set<string>();
    for (const profile of profiles) {
      for (const registration of profile.registrations) {
        for (const form of numberForms(registration.regNumber.toUpperCase())) {
          ours.add(key(registration.association, form));
        }
      }
    }
    return ours;
  }, [profiles]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (withNumbers.length === 0) return;
      try {
        const response = await fetch("/api/registry/sale-check", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            items: withNumbers.slice(0, 1200).map((lot) => ({
              key: lot.id,
              registration: lot.registration,
              breed: lot.breed,
            })),
          }),
        });
        const body = (await response.json().catch(() => ({}))) as {
          available?: boolean;
          results?: CatalogCheck[];
          error?: string;
        };
        if (cancelled) return;
        if (!response.ok) setError(body.error ?? "The catalog could not be checked.");
        else if (body.available === false) setError("The catalog is not connected here.");
        else setChecks(body.results ?? []);
      } catch {
        if (!cancelled)
          setError("You look to be offline. Checking the catalog needs a connection.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [withNumbers]);

  const byLot = new Map((checks ?? []).map((check) => [check.key, check]));
  const inHerd = (lot: SaleLot) => {
    const reg = lotRegistration(lot.registration, lot.breed);
    return (
      reg !== undefined && numberForms(reg.regNumber).some((n) => herd.has(key(reg.association, n)))
    );
  };
  const found = withNumbers.filter((lot) => byLot.get(lot.id)?.status === "catalog");
  const missing = withNumbers.filter((lot) => byLot.get(lot.id)?.status === "missing");
  const noNumber = lots.length - withNumbers.length;
  const fillable = found.filter(
    (lot) => (byLot.get(lot.id)?.pedigree?.length ?? 0) > 0 && lot.pedigree.length === 0,
  );

  async function fill() {
    setBusy(true);
    let done = 0;
    for (const lot of fillable) {
      const pedigree = byLot.get(lot.id)?.pedigree;
      if (pedigree === undefined) continue;
      const result = await lotApi.update(lot.id, { pedigree: [...pedigree] });
      if (result.ok) done += 1;
    }
    setBusy(false);
    show({ message: `Pedigree filled in for ${done} lots`, tone: "success" });
  }

  return (
    <Modal
      title="Registrations"
      description={saleName}
      placement="side"
      onClose={onClose}
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="flex flex-col gap-density">
        <p className="text-sm text-muted">
          Each lot&rsquo;s registration number is checked against the catalog we crawled and our own
          herd. Animals not in the catalog yet are picked up by the next daily crawl.
        </p>
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {withNumbers.length === 0 ? (
          <p className="text-sm text-ink">
            No lot has a registration number yet. Read the sale page or load the catalog first.
          </p>
        ) : checks === undefined && error === undefined ? (
          <p aria-live="polite" className="text-sm text-muted">
            Checking {withNumbers.length} animals…
          </p>
        ) : checks === undefined ? null : (
          <dl className="grid grid-cols-3 gap-2 text-center">
            <Count label="In the catalog" value={found.length} />
            <Count label="In our herd" value={withNumbers.filter(inHerd).length} />
            <Count label="Not found yet" value={missing.length} tone="warn" />
          </dl>
        )}
        {checks === undefined ? null : (
          <>
            <Button
              variant="primary"
              busy={busy}
              disabled={fillable.length === 0}
              why="Every lot with a catalog pedigree already has one"
              onClick={() => void fill()}
            >
              {`Fill in pedigree for ${fillable.length} lots`}
            </Button>
            {missing.length === 0 ? null : (
              <section aria-label="Not found yet" className="flex flex-col gap-1">
                <h3 className="font-semibold text-ink">Not found yet, going to the crawlers</h3>
                <ul className="divide-y divide-edge rounded border border-edge text-sm">
                  {missing.slice(0, 40).map((lot) => (
                    <li key={lot.id} className="flex min-h-11 items-center justify-between px-3">
                      <span>
                        Lot {lot.lotNumber} · {lot.registration}
                      </span>
                      <span className="text-muted">Queued</span>
                    </li>
                  ))}
                </ul>
                {missing.length > 40 ? (
                  <p className="text-sm text-muted">and {missing.length - 40} more</p>
                ) : null}
              </section>
            )}
            {noNumber === 0 ? null : (
              <p className="text-sm text-muted">
                {noNumber} lots have no usable registration number (or its breed is unclear).
              </p>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

function Count({
  label,
  value,
  tone,
}: {
  readonly label: string;
  readonly value: number;
  readonly tone?: "warn";
}) {
  return (
    <div className={`rounded border border-edge px-1 py-3 ${tone === "warn" ? "bg-raised" : ""}`}>
      <dd className="text-2xl font-semibold text-ink">{value}</dd>
      <dt className="text-xs text-muted">{label}</dt>
    </div>
  );
}
