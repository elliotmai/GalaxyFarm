"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";

import { createPortal } from "react-dom";

import { Button, Modal, useToast } from "@galaxy-farm/ui";
import {
  isOnProperty,
  moveRefusal,
  zoneAssignmentSchema,
  type Animal,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";
import type { CalvingRecord, CattleProfile } from "@galaxy-farm/module-cattle";

import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import { moveAnimalToZone, namedOr } from "@/lib/move-animal";

import type { Places } from "./use-places";

/** How far the pointer must travel before a press on the handle is a drag, not a tap. */
const SLOP = 6;

interface Drag {
  readonly animal: Animal;
  readonly x: number;
  readonly y: number;
  readonly started: boolean;
  readonly startX: number;
  readonly startY: number;
}

/**
 * Drag an animal from a place's list onto another place on the plan.
 *
 * The same move the map makes (lib/move-animal.ts): the old placement closes,
 * a new one opens, a cow takes her unweaned calves, and a drop on an area, the
 * garden, the chute or a coop that is not for her is refused with the reason.
 * Resting ground asks first. Nothing writes until the pointer is let go over a
 * place, and letting go anywhere else puts everything back. The list rows keep
 * their own ways to move an animal (her page, the Log), so this is never the
 * only way.
 */
export function useDragMove(propertyId: Ulid, actorId: Ulid, places: Places) {
  const { show } = useToast();
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", query);
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", query);
  const placements = useMutations<ZoneAssignment>(
    "zoneAssignments",
    "zoneAssignments",
    zoneAssignmentSchema,
    propertyId,
    actorId,
  );
  const indoorZoneIds = useMemo(
    () => new Set(places.zones.filter((zone) => zone.indoor).map((zone) => zone.id)),
    [places.zones],
  );

  const [drag, setDrag] = useState<Drag | undefined>();
  const [over, setOver] = useState<{ zone: Zone; box: DOMRect } | undefined>();
  const [challenge, setChallenge] = useState<{ animal: Animal; zone: Zone } | undefined>();

  const perform = useCallback(
    async (animal: Animal, zone: Zone) => {
      const result = await moveAnimalToZone(
        {
          propertyId,
          animals: places.animals,
          profiles,
          calvings,
          assignments: places.placements,
          indoorZoneIds,
          label: places.label,
          placements,
        },
        animal,
        zone,
      );
      show(result);
    },
    [calvings, indoorZoneIds, places, placements, profiles, propertyId, show],
  );

  const drop = useCallback(
    (animal: Animal, zone: Zone) => {
      const refusal = moveRefusal(animal, zone);
      if (refusal !== undefined) {
        show({ message: refusal, tone: "danger" });
        return;
      }
      if (zone.resting) {
        setChallenge({ animal, zone });
        return;
      }
      void perform(animal, zone);
    },
    [perform, show],
  );

  const placeAt = useCallback(
    (x: number, y: number) => {
      for (const element of document.elementsFromPoint(x, y)) {
        const id = element.closest("[data-zone]")?.getAttribute("data-zone");
        const zone =
          id === null || id === undefined ? undefined : places.zones.find((z) => z.id === id);
        if (zone !== undefined && isOnProperty(zone)) {
          const path = element.closest("[data-zone]");
          return path === null ? undefined : { zone, box: path.getBoundingClientRect() };
        }
      }
      return undefined;
    },
    [places.zones],
  );

  // The latest drag, readable by the release handler without writing from inside a state update.
  const current = useRef<Drag | undefined>(undefined);
  current.current = drag;
  const dragging = drag !== undefined;
  useEffect(() => {
    if (!dragging) return;
    const move = (event: globalThis.PointerEvent) => {
      setDrag((now) => {
        if (now === undefined) return now;
        const far = Math.hypot(event.clientX - now.startX, event.clientY - now.startY) > SLOP;
        return { ...now, x: event.clientX, y: event.clientY, started: now.started || far };
      });
      setOver(placeAt(event.clientX, event.clientY));
    };
    const end = (event: globalThis.PointerEvent) => {
      const now = current.current;
      current.current = undefined;
      setDrag(undefined);
      setOver(undefined);
      if (now?.started !== true) return;
      const target = placeAt(event.clientX, event.clientY);
      if (target !== undefined) drop(now.animal, target.zone);
    };
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setDrag(undefined);
      setOver(undefined);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    window.addEventListener("keydown", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("keydown", cancel);
    };
  }, [dragging, drop, placeAt]);

  const grab = useCallback(
    (event: PointerEvent, animalId: string) => {
      const animal = places.animalById.get(animalId as Ulid);
      if (animal === undefined) return;
      event.preventDefault();
      setDrag({
        animal,
        x: event.clientX,
        y: event.clientY,
        startX: event.clientX,
        startY: event.clientY,
        started: false,
      });
    },
    [places.animalById],
  );

  const layer: ReactNode = (
    <>
      {drag?.started !== true
        ? null
        : createPortal(
            <>
              {over === undefined ? null : (
                <div
                  aria-hidden
                  className="pointer-events-none fixed z-50 rounded-sm border-2 border-action bg-action/15 transition-all duration-150 motion-reduce:transition-none"
                  style={{
                    left: over.box.left,
                    top: over.box.top,
                    width: over.box.width,
                    height: over.box.height,
                  }}
                />
              )}
              <div
                role="status"
                className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-[130%] rounded-density bg-action px-3 py-1.5 text-sm font-semibold text-action-ink shadow-lg"
                style={{ left: drag.x, top: drag.y }}
              >
                {namedOr(places.label, drag.animal, "She")}
                {over === undefined ? "" : ` to ${over.zone.name}`}
              </div>
            </>,
            document.body,
          )}
      {challenge === undefined ? null : (
        <Modal
          title={`Move ${namedOr(places.label, challenge.animal, "her")} onto ${challenge.zone.name}?`}
          onClose={() => setChallenge(undefined)}
        >
          <p className="text-density text-ink">
            {challenge.zone.name} is resting. It is being kept empty on purpose to let the grass
            come back. Moving stock onto it now undoes that.
          </p>
          <div className="mt-density flex gap-2">
            <Button variant="ghost" onClick={() => setChallenge(undefined)}>
              Leave her where she is
            </Button>
            <Button
              onClick={() => {
                const { animal, zone } = challenge;
                setChallenge(undefined);
                void perform(animal, zone);
              }}
            >
              Move her anyway
            </Button>
          </div>
        </Modal>
      )}
    </>
  );

  return { grab, layer, dragging: drag?.started === true };
}
