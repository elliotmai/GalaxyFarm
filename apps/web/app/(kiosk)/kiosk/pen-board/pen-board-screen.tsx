"use client";

import { useEffect, useMemo, useState, useTransition } from "react";

import {
  AnimalFace,
  Button,
  Card,
  Modal,
  PageBody,
  SafetyBadge,
  faceOf,
  useToast,
} from "@galaxy-farm/ui";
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

import {
  KioskFetching,
  KioskHeader,
  KioskQuiet,
} from "@/app/(kiosk)/kiosk/_components/kiosk-header";
import { KEPT_NOTE, keptShows, useKeptTaps } from "@/app/(kiosk)/kiosk/_components/kept-taps";
import { useSyncEngine } from "@/app/_components/sync-provider";
import { useAnimalLabel } from "@/lib/local/use-animal-label";
import { useRecords } from "@/lib/local/use-records";
import { RecordsWait } from "@/app/_components/records-wait";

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
 *
 * A move shows at once (audit E2). The action writes straight to Postgres and
 * this device only hears of it on the next pull, so the tapped animal is drawn
 * in her new pen from a render-local note until the store says the same. The
 * toast offers Undo, and a move the farm refuses puts her back and says why.
 */
export function PenBoardScreen({ propertyId }: { readonly propertyId: Ulid }) {
  const { store, syncNow, caughtUp } = useSyncEngine();
  const { show } = useToast();
  const [pending, startTransition] = useTransition();
  const [moving, setMoving] = useState<Animal | undefined>();
  /** Where each tapped animal is drawn until the store agrees. */
  const [moved, setMoved] = useState<ReadonlyMap<Ulid, Ulid>>(new Map());
  const { kept, send } = useKeptTaps();
  /**
   * Where each animal is drawn: a move still waiting to send (no signal), then
   * anything tapped since. A screen that restarts keeps the first.
   */
  const drawn = useMemo(() => {
    const next = new Map<Ulid, Ulid>();
    for (const [id, to] of keptShows(kept, "move")) {
      if (typeof to === "string") next.set(id as Ulid, to as Ulid);
    }
    for (const [id, to] of moved) next.set(id, to);
    return next;
  }, [kept, moved]);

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

  /** Who the store says is in each pen. */
  const stored = useMemo(
    () =>
      activeZones.map((zone) => ({
        zone,
        occupants: occupantsOf(placements, zone.id, now)
          .map((id) => animalsById.get(id))
          .filter((a): a is Animal => a !== undefined && isOnFarm(a)),
      })),
    [activeZones, placements, animalsById, now],
  );

  /*
   * Drop a note once the store agrees with it. Not while a move is in flight:
   * an Undo tapped before the first pull lands would otherwise let that pull
   * draw her in the pen she just left.
   */
  useEffect(() => {
    if (pending) return;
    setMoved((current) => {
      if (current.size === 0) return current;
      const next = new Map(current);
      for (const { zone, occupants } of stored) {
        for (const animal of occupants) {
          // crud-guard: allow-unconfirmed — drops a render-local note, nothing persisted
          if (next.get(animal.id) === zone.id) next.delete(animal.id);
        }
      }
      return next.size === current.size ? current : next;
    });
  }, [stored, pending]);

  // Pens holding stock come first, so nobody scrolls past empty ones to find a cow.
  const pens = stored
    .map(({ zone, occupants }) => ({
      zone,
      occupants: [
        ...occupants.filter((animal) => (drawn.get(animal.id) ?? zone.id) === zone.id),
        ...[...drawn]
          .filter(([id, to]) => to === zone.id && !occupants.some((animal) => animal.id === id))
          .map(([id]) => animalsById.get(id))
          .filter((animal): animal is Animal => animal !== undefined),
      ],
    }))
    .sort((a, b) => Number(b.occupants.length > 0) - Number(a.occupants.length > 0));

  function move(animal: Animal, to: Zone, undoing = false) {
    const from = pens.find(({ occupants }) => occupants.includes(animal))?.zone;
    setMoving(undefined);
    setMoved((current) => new Map(current).set(animal.id, to.id));
    show({
      message: `${label(animal)} moved to ${to.name}.`,
      tone: "success",
      ...(from === undefined || undoing
        ? {}
        : { action: { label: "Undo", onAct: () => move(animal, from, true) } }),
    });

    startTransition(async () => {
      const result = await send(
        "move",
        { animalId: animal.id, zoneId: to.id },
        { [animal.id]: to.id },
      );
      if (!result.ok) {
        // Put her back where the store has her, and say why. Not if she has
        // been tapped somewhere else since: that move is still on its way.
        setMoved((current) => {
          if (current.get(animal.id) !== to.id) return current;
          const next = new Map(current);
          // crud-guard: allow-unconfirmed — drops a render-local note, nothing persisted
          next.delete(animal.id);
          return next;
        });
        show({ message: `${label(animal)} was not moved. ${result.error}`, tone: "danger" });
        return;
      }
      // Kept with no signal: said under the move's own toast, which keeps its Undo.
      if ("kept" in result) {
        // The kept tap draws her from here, so a refusal later puts her back.
        setMoved((current) => {
          if (current.get(animal.id) !== to.id) return current;
          const next = new Map(current);
          // crud-guard: allow-unconfirmed — hands the drawing to the kept tap
          next.delete(animal.id);
          return next;
        });
        show({ message: KEPT_NOTE });
        return;
      }
      // The action wrote to Postgres, not to this device's store (spec §4.3):
      // pull now so the store catches up with what is already drawn.
      await syncNow();
    });
  }

  return (
    <PageBody>
      <KioskHeader
        back={false}
        title="Pen Board"
        fact="Tap an animal, then tap where it is going."
      />

      {zonesLoading || store === undefined ? (
        <RecordsWait />
      ) : pens.length === 0 && caughtUp === false ? (
        <KioskFetching what="the pens" />
      ) : pens.length === 0 ? (
        <KioskQuiet>
          No pens yet. Pens, pastures and stalls are drawn on the owner&apos;s map.
        </KioskQuiet>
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
                          onClick={() => setMoving(animal)}
                          className="flex min-h-target w-full items-center gap-3 rounded-density border border-edge px-2 py-1 text-left text-density text-ink hover:border-action"
                        >
                          <AnimalFace {...faceOf(animal, label(animal))} size="sm" />
                          <span className="min-w-0">{label(animal)}</span>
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
                <Button key={zone.id} onClick={() => move(moving, zone)}>
                  {zone.name}
                </Button>
              ))}
          </div>
        </Modal>
      )}
    </PageBody>
  );
}
