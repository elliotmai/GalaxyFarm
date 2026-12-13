"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";

import { Button, buttonClass, Callout, Modal, PhotoCapture, useToast } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";
import { tankLocation, type BreedingGroup, type GroupDropOff } from "@galaxy-farm/module-cattle";

import { BullPicker } from "@/app/(admin)/admin/cattle/_shared/bull-picker";
import { usePhotoRemoval } from "@/app/_components/photo-panel";
import type { BreederStraw } from "@/lib/breeder-store";
import { usePhotos, type DevicePhoto } from "@/lib/photos/use-photos";

import { formatDay, ownerCowLabel } from "./format";
import { bullRows, ourHerd, OURS, OUR_SHEET_PHOTO_ENTITY, SHEET_PHOTO_ENTITY } from "./sheet";
import type { GroupApi } from "./use-group";

/**
 * His breeding sheet, on the owner's card (AI-R17, spec decision 96).
 *
 * The old hand fills a paper sheet for each owner and the office loads its
 * photo: group, owner, "Add sheet photo". The photo opens at the card's full
 * width, because it is read, not looked at, and the cows bred this round sit
 * right under it, each waiting for the bull the sheet names (AI-R3). The bull
 * picker's panel dims and covers the card, so the photo goes into the panel
 * with it: the bull is read and entered in one place, on a phone too.
 *
 * The farm's own cows go through the round too and have no drop-off, so
 * with no `drop` this is the sheet he keeps for them, hung off the group.
 *
 * Nothing reads the photo for her. What the sheet says is typed in by a
 * person, and the photo stays beside the record as the proof of it.
 */
export function SheetBlock({
  api,
  group,
  drop,
  ownerName,
  heading: Heading = "h4",
}: {
  readonly api: GroupApi;
  readonly group: BreedingGroup;
  /** An owner's drop-off. Absent for the farm's own cows in the group. */
  readonly drop?: GroupDropOff | undefined;
  /** Whose sheet it is, as the card says it: the owner's name, or "Our cows". */
  readonly ownerName: string;
  /** The block's heading level: h4 under an owner's card (h3), h3 straight under a section. */
  readonly heading?: "h3" | "h4";
}) {
  const { show } = useToast();
  const viewerId = useId();
  const library = usePhotos({
    propertyId: api.propertyId,
    actorId: api.actorId,
    ownerEntity: drop === undefined ? OUR_SHEET_PHOTO_ENTITY : SHEET_PHOTO_ENTITY,
    ownerId: drop?.id ?? group.id,
  });
  const removal = usePhotoRemoval(library.mutations);
  // The photo being read at full width, and the breeding whose bull is being entered.
  const [reading, setReading] = useState<string | undefined>(undefined);
  const [naming, setNaming] = useState<Ulid | undefined>(undefined);
  const [sire, setSire] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  // Where focus goes when the photo being read closes: back to its thumbnail,
  // or to the block when the photo itself is gone.
  const block = useRef<HTMLElement>(null);
  const thumbs = useRef(new Map<string, HTMLButtonElement>());

  function closeReading() {
    if (reading !== undefined) thumbs.current.get(reading)?.focus();
    setReading(undefined);
  }

  const rows = bullRows({
    group,
    drop: drop ?? ourHerd(group),
    animals: api.animals,
    breedings: api.breedings,
    straws: api.straws,
  });
  const missing = rows.filter((row) => row.bull === undefined).length;
  const open = library.photos.find((photo) => photo.attachment.id === reading);
  const openAt = open === undefined ? -1 : library.photos.indexOf(open);
  const namingRow = rows.find((row) => row.breeding.id === naming);
  // The photos that can be shown now: one still loading has nothing to read.
  const readable = library.photos.filter((photo) => photo.src !== undefined);
  const label = (cow: (typeof rows)[number]["cow"]) =>
    ownerCowLabel(cow, api.contacts, { headed: true });

  function startNaming(row: (typeof rows)[number]) {
    setSire(
      row.breeding.semenInventoryId === undefined
        ? (row.breeding.sireName ?? "")
        : `straw:${row.breeding.semenInventoryId}`,
    );
    setNaming(row.breeding.id);
  }

  async function saveBull(choice: { strawId?: string; sireName?: string }) {
    if (namingRow === undefined) return;
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const result = await api.nameBull(namingRow.breeding.id, {
        strawId: choice.strawId as Ulid | undefined,
        sireName: choice.sireName,
      });
      if (!result.ok) {
        show({ message: `Could not save the bull for ${label(namingRow.cow)}`, tone: "danger" });
        return;
      }
      show({
        message: `${label(namingRow.cow)}: ${result.bull === undefined ? "no bull on her breeding" : `bred to ${result.bull}`}${result.tank === undefined ? "" : `, ${result.tank}`}`,
        tone: result.tankFailed ? "warning" : "success",
      });
      setNaming(undefined);
    } catch {
      show({
        message: `Could not save the bull for ${label(namingRow.cow)}. Check the signal and try again.`,
        tone: "danger",
      });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  // Her owner's straws and ours with some left, and the one already on her
  // breeding even if it was the last of that cane.
  const tank: BreederStraw[] =
    namingRow === undefined
      ? []
      : api.straws
          .filter(
            (straw) => straw.strawsOnHand > 0 || straw.id === namingRow.breeding.semenInventoryId,
          )
          .map((straw) => ({
            id: straw.id,
            sireName: straw.sireName,
            strawsOnHand: straw.strawsOnHand,
            where: tankLocation(straw),
            ...(straw.ownerContactId === undefined ? {} : { ownerId: straw.ownerContactId }),
          }));
  // A customer's cow keeps her planned bull on her drop-off, one of ours on the group.
  const planned =
    namingRow === undefined
      ? undefined
      : drop === undefined
        ? group.cows?.find((plan) => plan.animalId === namingRow.cow.id)
        : api.plannedFor(namingRow.cow.id);

  return (
    <section
      ref={block}
      // Takes focus from a deleted photo, so the keyboard carries on from here.
      tabIndex={-1}
      aria-label={`${ownerName}: breeding sheet`}
      className="flex flex-col gap-3 border-t border-rule pt-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading className="text-sm font-semibold text-ink">Breeding sheet</Heading>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/cattle/group/sheet?group=${group.id}&owner=${drop?.id ?? OURS}`}
            className={buttonClass("ghost")}
          >
            Print a blank sheet
          </Link>
          <PhotoCapture
            onPick={(files) => void library.attach(files)}
            busy={library.busy}
            label="Add sheet photo"
          />
        </div>
      </div>

      {library.problem === undefined ? null : (
        <Callout
          tone="danger"
          title="That one could not be added"
          actions={
            <Button variant="ghost" onClick={library.clearProblem}>
              Dismiss
            </Button>
          }
        >
          {library.problem}
        </Callout>
      )}

      {library.photos.length === 0 ? (
        <p className="text-sm text-muted">
          {library.loading ? "Looking…" : "No photo of the filled sheet yet."}
        </p>
      ) : (
        <ul className="flex list-none flex-wrap gap-2 p-0" aria-label="Sheet photos">
          {library.photos.map((photo, index) => {
            const on = photo.attachment.id === reading;
            const name = `Sheet photo ${index + 1} of ${library.photos.length}`;
            return (
              <li key={photo.attachment.id} className="flex flex-col items-center gap-1">
                <button
                  type="button"
                  ref={(node) => {
                    // crud-guard: allow-unconfirmed — forgets a button's ref, nothing saved.
                    if (node === null) thumbs.current.delete(photo.attachment.id);
                    else thumbs.current.set(photo.attachment.id, node);
                  }}
                  aria-expanded={on}
                  aria-controls={viewerId}
                  // One name, open or shut: `aria-expanded` says which.
                  aria-label={`Read ${name.toLowerCase()}`}
                  onClick={() => setReading(on ? undefined : photo.attachment.id)}
                  className={`flex h-24 w-20 items-center justify-center overflow-hidden rounded-density border-2 bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action ${
                    on ? "border-action" : "border-rule"
                  }`}
                >
                  {photo.src === undefined ? (
                    <span className="px-1 text-center text-xs text-muted">
                      {photo.pending ? "Waiting for signal" : "Loading…"}
                    </span>
                  ) : (
                    // A plain <img>: a private object behind a short-lived signed
                    // URL, or bytes still on this device (see PhotoGrid).
                    <img src={photo.src} alt="" className="h-full w-full object-cover" />
                  )}
                </button>
                {photo.pending ? (
                  <span className={`text-xs ${photo.stuck ? "text-danger" : "text-muted"}`}>
                    {photo.stuck ? "Not sent" : "On this device"}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <div id={viewerId}>
        {open === undefined ? null : (
          <figure className="m-0 flex flex-col gap-1">
            {open.src === undefined ? (
              <p className="rounded-density border border-rule bg-canvas p-density text-sm text-muted">
                {open.pending
                  ? "This photo is on the device it was taken with and has not been sent yet."
                  : "Loading the photo…"}
              </p>
            ) : (
              <img
                src={open.src}
                alt={`Filled breeding sheet, ${ownerName}, photo ${openAt + 1} of ${library.photos.length}`}
                className="h-auto w-full rounded-density border border-rule"
              />
            )}
            <figcaption className="flex flex-wrap items-center gap-x-4 text-sm">
              <span className="text-muted">Added {formatDay(open.attachment.createdAt)}</span>
              {open.src === undefined ? null : (
                <a
                  href={open.src}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-target items-center font-semibold text-action underline underline-offset-2"
                >
                  Open full size
                </a>
              )}
              <button
                type="button"
                onClick={closeReading}
                className="min-h-target text-action underline underline-offset-4"
              >
                Close
              </button>
              <button
                type="button"
                disabled={removal.busyId === open.attachment.id}
                onClick={() =>
                  // crud-guard: allow-unconfirmed — usePhotoRemoval asks first, naming the photo, and offers Undo.
                  void removal.remove(open).then((gone) => {
                    if (!gone) return;
                    setReading(undefined);
                    block.current?.focus();
                  })
                }
                className="ml-auto min-h-target text-danger underline underline-offset-4 disabled:opacity-50"
              >
                Delete photo
              </button>
            </figcaption>
          </figure>
        )}
      </div>

      {rows.length === 0 ? null : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted">
            <span className="font-semibold tabular-nums text-ink">{rows.length} bred</span>
            {missing === 0
              ? ", each with her bull."
              : `, ${missing} with no bull yet. Enter each bull as the sheet has it.`}
          </p>
          <ul className="flex list-none flex-col divide-y divide-rule rounded-density border border-rule bg-canvas p-0">
            {rows.map((row) => (
              <li
                key={row.breeding.id}
                className="flex flex-wrap items-center justify-between gap-x-3 px-3 py-1"
              >
                <span className="flex min-w-0 flex-col py-1">
                  <span className="font-semibold tabular-nums text-ink">{label(row.cow)}</span>
                  <span className="text-sm text-muted">
                    Bred {formatDay(row.breeding.date)}
                    {row.bull === undefined ? ", no bull written down" : ` to ${row.bull}`}
                  </span>
                </span>
                <Button
                  variant={row.bull === undefined ? "secondary" : "ghost"}
                  aria-label={`${row.bull === undefined ? "Enter" : "Change"} the bull for ${label(row.cow)}`}
                  onClick={() => startNaming(row)}
                >
                  {row.bull === undefined ? "Enter the bull" : "Change"}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {namingRow === undefined ? null : (
        <Modal
          title={`Bull for ${label(namingRow.cow)}`}
          description={`Bred ${formatDay(namingRow.breeding.date)}. Pick the straw that was used, or type the bull as the sheet has him.`}
          placement="side"
          onClose={() => setNaming(undefined)}
        >
          {/* The photo holds its place and only the bulls scroll under it. */}
          <div className="flex min-h-0 flex-1 flex-col gap-2">
            <SheetPeek
              photos={readable}
              order={library.photos.map((candidate) => candidate.attachment.id)}
              startId={open?.attachment.id}
              ownerName={ownerName}
            />
            <div className="-mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto px-1 py-1">
              <BullPicker
                key={namingRow.breeding.id}
                mode="name"
                typed
                cow={{
                  id: namingRow.cow.id,
                  label: label(namingRow.cow),
                  ownerId: drop?.ownerId,
                  ownerName: drop === undefined ? undefined : ownerName,
                  strawId: planned?.semenInventoryId,
                  sire: planned?.sireName,
                }}
                tank={tank}
                value={sire}
                onChange={setSire}
                pending={busy}
                onSubmit={(choice) => void saveBull(choice)}
                onCancel={() => setNaming(undefined)}
              />
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

/**
 * The sheet's photo inside the bull panel. It keeps to a box so the bulls stay
 * on screen under it; "Zoom in" makes the handwriting readable and the box
 * scrolls to move around the page. With more than one photo, "Next photo"
 * goes round them.
 */
function SheetPeek({
  photos,
  order,
  startId,
  ownerName,
}: {
  readonly photos: readonly DevicePhoto[];
  /** Every photo on the card, shown or not: the panel numbers them as the card does. */
  readonly order: readonly string[];
  /** The photo open on the card, when one is: the panel starts on it. */
  readonly startId: string | undefined;
  readonly ownerName: string;
}) {
  // Held by id: a photo arriving or leaving while the panel is open must not
  // swap the one being read for its neighbor.
  const [id, setId] = useState(startId);
  const [zoomed, setZoomed] = useState(false);
  const count = photos.length;
  const found = photos.findIndex((candidate) => candidate.attachment.id === id);
  const index = found < 0 ? 0 : found;
  const photo = photos[index];
  // The first one shown is held too, when none was asked for or the one asked
  // for cannot be shown: an older photo that loads later would take its place.
  if (photo !== undefined && photo.attachment.id !== id) setId(photo.attachment.id);
  if (photo?.src === undefined) return null;
  // "3 of 3" on the card is "3 of 3" here, with one of them still loading.
  const at = order.indexOf(photo.attachment.id);
  const number = at < 0 ? index + 1 : at + 1;
  const total = Math.max(order.length, count);

  const link = "min-h-target text-action underline underline-offset-4";
  return (
    <figure className="m-0 flex shrink-0 flex-col gap-1">
      <div
        role="group"
        // Focusable, so the arrow keys move around a zoomed page.
        tabIndex={0}
        aria-label="Sheet photo. Scroll to move around it."
        className="max-h-[28vh] overflow-auto rounded-density border border-rule bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action sm:max-h-[38vh]"
      >
        <img
          src={photo.src}
          alt={`Filled breeding sheet, ${ownerName}, photo ${number} of ${total}`}
          className={zoomed ? "h-auto w-[250%] max-w-none" : "h-auto w-full"}
        />
      </div>
      <figcaption className="flex flex-wrap items-center gap-x-4 text-sm">
        <span className="tabular-nums text-muted">
          Photo {number} of {total}
        </span>
        <button type="button" onClick={() => setZoomed(!zoomed)} className={link}>
          {zoomed ? "Fit to width" : "Zoom in"}
        </button>
        {count < 2 ? null : (
          <button
            type="button"
            onClick={() => setId(photos[(index + 1) % count]?.attachment.id)}
            className={link}
          >
            Next photo
          </button>
        )}
      </figcaption>
    </figure>
  );
}
