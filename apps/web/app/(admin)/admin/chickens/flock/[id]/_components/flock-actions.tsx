"use client";

import {
  ArrowsLeftRight,
  Camera,
  Egg,
  Hash,
  NotePencil,
  Syringe,
} from "@phosphor-icons/react/dist/ssr";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId } from "react";
import type { ChangeEvent, ReactNode } from "react";

import type { Ulid } from "@galaxy-farm/core";
import { ACTION_TILE_CLASS, useToast } from "@galaxy-farm/ui";

import { LEAD_TILE_CLASS, WhatHappened } from "@/app/(admin)/_components/animal-page";
import { logHref } from "@/app/(admin)/admin/log/_components/log-kinds";
import { useAttachPhotos } from "@/lib/photos/use-photos";

/**
 * What happened to a flock, as big buttons (the cow page's grid, look K5).
 *
 * Eggs lead, filled in: collecting them is what happens at a coop every day,
 * and it is the one that belongs to the ＋ Log, opening the Log's eggs form on
 * this flock and closing back here. The rest have no Log kind — the Log's who
 * step only answers for animals, and a flock is not one — so each opens the
 * screen's own form as a side panel on this page: the headcount log's form,
 * the coop, a dated note, a medicine. Photo is the camera, straight away,
 * through the same photo pipeline an animal's photos use.
 *
 * Medicine is the flock's own: health records are written against one animal,
 * and wormer in the water is given to all of them, so it is kept on the flock
 * with the days it holds the eggs (POULTRY-R12).
 */

export type FlockAction = "headcount" | "move" | "note" | "medicine";

export function FlockActions({
  flockId,
  propertyId,
  actorId,
  onAction,
}: {
  readonly flockId: Ulid;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  /** Opens one of the page's own panels. */
  readonly onAction: (action: FlockAction) => void;
}) {
  const pathname = usePathname();

  const panel = (action: FlockAction, label: string, icon: ReactNode) => (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => onAction(action)}
      className={ACTION_TILE_CLASS}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <WhatHappened subject="flock">
      <Link
        href={logHref({ kind: "eggs", flock: flockId, from: pathname })}
        data-lead=""
        className={LEAD_TILE_CLASS}
      >
        <Egg aria-hidden size={24} weight="duotone" />
        Eggs collected
      </Link>
      {panel(
        "headcount",
        "Count changed",
        <Hash aria-hidden size={24} weight="duotone" className="text-action" />,
      )}
      {panel(
        "move",
        "Moved",
        <ArrowsLeftRight aria-hidden size={24} weight="duotone" className="text-action" />,
      )}
      {panel(
        "note",
        "Note",
        <NotePencil aria-hidden size={24} weight="duotone" className="text-action" />,
      )}
      {panel(
        "medicine",
        "Medicine",
        <Syringe aria-hidden size={24} weight="duotone" className="text-action" />,
      )}
      <PhotoTile flockId={flockId} propertyId={propertyId} actorId={actorId} />
    </WhatHappened>
  );
}

function PhotoTile({
  flockId,
  propertyId,
  actorId,
}: {
  readonly flockId: Ulid;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const intake = useAttachPhotos({ propertyId, actorId, ownerEntity: "Flock", ownerId: flockId });
  const id = useId();
  const { show } = useToast();

  // A photo that could not be added says so out loud: a tile that quietly
  // went back to "Photo" reads as a photo taken.
  const { problem, clearProblem } = intake;
  useEffect(() => {
    if (problem === undefined) return;
    show({ message: problem, tone: "danger" });
    // crud-guard: allow-unconfirmed — clears an error message; nothing persisted is touched
    clearProblem();
  }, [problem, clearProblem, show]);

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    // Cleared first, so retaking a photo the phone names `image.jpg` both
    // times still fires a change.
    event.target.value = "";
    if (files.length > 0) void intake.attach(files);
  }

  return (
    <label
      htmlFor={id}
      className={`${ACTION_TILE_CLASS} relative cursor-pointer ${intake.busy ? "opacity-60" : ""}`}
    >
      <input
        id={id}
        type="file"
        accept="image/*"
        // No `capture`: it forces the camera, and a phone then never offers
        // its photo library — a picture already taken could not be added.
        // Without it the phone asks "Take Photo or Choose from Library".
        multiple
        aria-label="Photo"
        aria-busy={intake.busy}
        disabled={intake.busy}
        onChange={pick}
        className="sr-only"
      />
      <Camera aria-hidden size={24} weight="duotone" className="text-action" />
      {intake.busy ? "Adding…" : "Photo"}
    </label>
  );
}
