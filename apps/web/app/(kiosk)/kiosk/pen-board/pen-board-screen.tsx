"use client";

import { useMemo, useState, useTransition } from "react";

import { Button, Card, Modal, PageBody, SafetyBadge, useToast } from "@galaxy-farm/ui";
import {
  effectiveSafetyLevel,
  isOnFarm,
  occupantsOf,
  type Animal,
  type Ulid,
  type Zone,
  type ZoneAssignment,
  type ZoneType,
} from "@galaxy-farm/core";

import { penAssignments } from "@galaxy-farm/module-pets";

import { KioskHeader } from "@/app/(kiosk)/kiosk/_components/kiosk-header";
import { moveKioskAnimal } from "@/app/(kiosk)/kiosk/_actions";
import { useSyncEngine } from "@/app/_components/sync-provider";
import { useAnimalLabel } from "@/lib/local/use-animal-label";
import { useRecords } from "@/lib/local/use-records";

/** What the board calls a pen. Pastures and stalls count; areas, buildings and coops do not (Eli, 2026-12-10). */
const PEN_TYPES: readonly ZoneType[] = ["pen", "pasture", "stall"];

/**
 * The Pen Board (spec §4.4) — the property map's data without the map.
 *
 * Every pen, who is in it, and the effective safety level `max(zone
 * baseline, highest occupant)` derives to — the same `effectiveSafetyLevel`
 * the spatial editor uses, so a bull moved into a green pen turns it red here
 * exactly when it does everywhere else. Tapping an animal is the whitelisted
 * `animals.move` action; nothing here reaches the property map itself, which
 * is a Phase 1 screen with an editor a barn touchscreen has no business
 * running.
 */
export function PenBoardScreen({ propertyId }: { readonly propertyId: Ulid }) {
  const { store, syncNow } = useSyncEngine();
  const { show } = useToast();
  const [pending, startTransition] = useTransition();
  const [moving, setMoving] = useState<Animal | undefined>();

  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: zones, loading: zonesLoading } = useRecords<Zone>("zones", query);
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: assignments } = useRecords<ZoneAssignment>("zoneAssignments", query);

  const label = useAnimalLabel(propertyId);
  const animalsById = useMemo(() => new Map(animals.map((a) => [a.id, a])), [animals]);
  const now = useMemo(() => new Date(), []);

  const activeZones = useMemo(
    () =>
      zones
        .filter((z) => z.active && PEN_TYPES.includes(z.type))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [zones],
  );

  // Pens hold stock, not pets (§5.8). A dog with a placement behind him — from
  // a mis-drag on the map, or an older build — is not somebody the board
  // offers to move, and not somebody whose level a pen inherits.
  const placements = useMemo(() => penAssignments(assignments, animals), [assignments, animals]);

  function occupantsFor(zone: Zone): Animal[] {
    return occupantsOf(placements, zone.id, now)
      .map((id) => animalsById.get(id))
      .filter((a): a is Animal => a !== undefined && isOnFarm(a));
  }

  function move(zoneId: Ulid) {
    if (moving === undefined) return;
    const animalId = moving.id;
    setMoving(undefined);

    startTransition(async () => {
      const result = await moveKioskAnimal({ animalId, zoneId });
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      // A server action writes straight to Postgres (spec §4.3) — it never
      // touches this device's outbox, so the local store has no idea anything
      // changed until the next scheduled pull. Forcing one now is what makes
      // the tap feel like it did something, rather than a card that only
      // catches up to itself a minute later.
      await syncNow();
      show({ message: `${label(moving)} moved.`, tone: "success" });
    });
  }

  // Pens holding stock come first, so nobody scrolls past empty ones to find a cow.
  const pens = activeZones
    .map((zone) => ({ zone, occupants: occupantsFor(zone) }))
    .sort((a, b) => Number(b.occupants.length > 0) - Number(a.occupants.length > 0));

  return (
    <PageBody>
      <KioskHeader
        back={false}
        title="Pen Board"
        fact="Tap an animal, then tap where it is going."
      />

      {zonesLoading || store === undefined ? (
        <p className="text-muted">Loading…</p>
      ) : (
        <div className="gf-kiosk-zone-grid grid grid-cols-1 gap-density md:grid-cols-2 lg:grid-cols-3">
          {pens.map(({ zone, occupants }) => {
            const level = effectiveSafetyLevel(
              zone.baselineSafetyLevel,
              occupants.map((a) => a.safetyLevel),
            );
            const raisedBy = occupants.find(
              (a) => a.safetyLevel === level && level !== zone.baselineSafetyLevel,
            );

            return (
              <Card key={zone.id} weight="record" className="gf-kiosk-zone flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h2>{zone.name}</h2>
                  <SafetyBadge
                    level={level}
                    // The number and its color say "fine"; the words are for the pens that are not.
                    showLabel={level >= 3}
                    {...(raisedBy?.name === undefined ? {} : { raisedBy: raisedBy.name })}
                  />
                </div>
                <p className="text-density tabular-nums text-muted">
                  {occupants.length === 0 ? "Empty" : `${occupants.length} head`}
                </p>
                {occupants.length === 0 ? null : (
                  <ul className="flex flex-col gap-1">
                    {occupants.map((animal) => (
                      <li key={animal.id}>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => setMoving(animal)}
                          className="min-h-target w-full rounded-density border border-edge px-3 text-left text-density text-ink hover:border-action"
                        >
                          {label(animal)}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {moving === undefined ? null : (
        <Modal title={`Move ${label(moving)}`} onClose={() => setMoving(undefined)}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {pens
              .filter(({ occupants }) => !occupants.includes(moving))
              .map(({ zone }) => (
                <Button key={zone.id} disabled={pending} onClick={() => move(zone.id)}>
                  {zone.name}
                </Button>
              ))}
          </div>
        </Modal>
      )}
    </PageBody>
  );
}
