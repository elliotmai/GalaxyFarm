"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";

import {
  AnimalFace,
  Button,
  buttonClass,
  Callout,
  Checkbox,
  EmptyState,
  Modal,
  faceOf,
  SearchSelect,
  Section,
  Select,
  PlusIcon,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import {
  crossesStateLine,
  herdClash,
  primaryPhone,
  stateFrom,
  stateName,
  TIMES_OF_DAY,
  type Animal,
  type TagColor,
  type TimeOfDay,
  type Ulid,
} from "@galaxy-farm/core";
import {
  bredInGroup,
  byTag,
  calvesAtSide,
  cowsStillHere,
  dropHead,
  pickUpTally,
  LBS_PER_HEAD,
  ownerDropDay,
  SEMEN_SOURCE_LABELS,
  tankLocation,
  type BreedingGroup,
  type GroupCowPlan,
  type GroupDropOff,
  unidentifiedHead,
} from "@galaxy-farm/module-cattle";

import { BullPicker } from "@/app/(admin)/admin/cattle/_shared/bull-picker";
import { CustomerDraftButtons } from "@/app/_components/customer-draft";
import { EarTag, matchesTag } from "@/app/_components/ear-tag";
import { AnimalEditor } from "@/app/_components/animal-editor";
import { animalHref } from "@/lib/animal-slug";
import { ownerNamesOf } from "@/lib/cattle-names";
import { pickupReadyDraft } from "@/lib/customer-draft";
import { HeadStepper } from "@/app/_components/head-stepper";
import { contactPickerLabels, findDuplicateContacts } from "@/lib/contact-duplicates";
import {
  DropOffForm,
  type DropCow,
  type DropOffValues,
  type DropStraw,
} from "@/app/(admin)/admin/cattle/_shared/drop-off-form";
import {
  HerdIdentityFields,
  identityFields,
  type HerdIdentity,
} from "@/app/_components/herd-identity-fields";
import { SecondTag } from "@/app/_components/second-tag";
import { TagColorPicker } from "@/app/_components/tag-color-picker";
import { SEARCH_FROM, TagSearch } from "@/app/_components/tag-search";
import { fromDateInput, toDateInput } from "@/lib/date-input";
import { STATE_OPTIONS } from "@/lib/state-options";

import { useInvoicing } from "@/lib/invoicing";
import { BreederLinkSection } from "./breeder-link-section";
import { SheetBlock } from "./breeding-sheet";
import { cowLabelIn, formatDay, ownerCowLabel, serviceLine } from "./format";
import type { CalfAtSide, GroupApi } from "./use-group";
import { PickUpSheet } from "./pickup-sheet";

/**
 * Who is in the group: each owner's drop-off and their cattle by tag, the
 * farm's own cows ticked in, and the feeding plan that keeps them all fed.
 */
import { formatPhone, phoneHref } from "@/lib/phone-format";
export function GroupPanel({ api, group }: { api: GroupApi; group: BreedingGroup }) {
  const [adding, setAdding] = useState(false);
  const [ourQuery, setOurQuery] = useState("");
  const ours = api.animals
    .filter(
      (animal) =>
        animal.species === "cattle" &&
        animal.sex === "female" &&
        animal.ownership !== "client" &&
        animal.status === "active",
    )
    .sort(byTag);

  return (
    <div className="flex flex-col gap-density">
      {group.notes === undefined || group.notes.trim() === "" ? null : (
        <p className="whitespace-pre-wrap text-sm text-ink">
          <span className="font-semibold">Group note: </span>
          {group.notes}
        </p>
      )}
      <Section
        title="Owners"
        description="Who is coming and how many head. When they arrive, pick which cattle they brought."
        actions={
          <span className="flex flex-wrap items-center gap-2">
            {/* His paper sheet, one per owner, in one print job (AI-R17). */}
            {api.drops.length === 0 && group.animalIds.length === 0 ? null : (
              <Link
                href={`/admin/cattle/group/sheet?group=${group.id}`}
                className={buttonClass("ghost")}
              >
                Print blank sheets
              </Link>
            )}
            <Button variant="primary" onClick={() => setAdding(true)}>
              Add owner
            </Button>
          </span>
        }
      >
        {api.drops.length === 0 ? (
          <EmptyState
            title="No owners yet"
            detail="Press Add owner, for a customer already on file or a new one, and say how many head they are bringing."
          />
        ) : (
          <div className="flex flex-col gap-density">
            {api.drops.map((drop) => (
              <DropOff key={drop.id} drop={drop} api={api} />
            ))}
          </div>
        )}
      </Section>

      <SemenToOrder api={api} />

      <Section title="Our cows" description="Tick the ones going through this round.">
        {ours.length === 0 ? (
          <p className="text-muted">No cows of ours on the farm.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {ours.length < SEARCH_FROM ? null : (
              <TagSearch
                value={ourQuery}
                onChange={setOurQuery}
                count={ours.length}
                shown={ours.filter((cow) => matchesTag(cow, ourQuery)).length}
              />
            )}
            <div className="grid grid-cols-2 gap-x-density sm:grid-cols-4">
              {ours
                .filter((cow) => matchesTag(cow, ourQuery))
                .map((cow) => (
                  <Checkbox
                    key={cow.id}
                    label={ownerCowLabel(cow, api.contacts)}
                    checked={group.animalIds.includes(cow.id)}
                    onChange={() => void api.toggleOurs(cow.id)}
                  />
                ))}
            </div>
          </div>
        )}
        {/* The sheet he keeps for our own cows: they have no owner's card to hold it. */}
        {group.animalIds.length === 0 ? null : (
          <SheetBlock api={api} group={group} ownerName="Our cows" heading="h3" />
        )}
      </Section>

      <Feeding api={api} />

      <BreederLinkSection />

      {adding ? <AddOwner api={api} group={group} onDone={() => setAdding(false)} /> : null}
    </div>
  );
}

/**
 * Straws the farm has to buy: every cow in the group whose owner's semen "we
 * order", by sire, so one order covers the round.
 */
function SemenToOrder({ api }: { api: GroupApi }) {
  const bySire = new Map<string, string[]>();
  for (const drop of api.drops) {
    if (drop.pickedUpOn !== undefined) continue;
    for (const plan of drop.cows ?? []) {
      if (plan.semenSource !== "order") continue;
      const cow = api.animals.find((animal) => animal.id === plan.animalId);
      if (cow === undefined) continue;
      if (
        api.facts !== undefined &&
        bredInGroup(api.facts, cow.id, api.facts.breedings) !== undefined
      ) {
        continue;
      }
      const sire = plan.sireName ?? "Sire not picked";
      bySire.set(sire, [...(bySire.get(sire) ?? []), ownerCowLabel(cow, api.contacts)]);
    }
  }
  if (bySire.size === 0) return null;
  return (
    <Section
      title="Semen to order"
      description="Cows whose owners asked the farm to order the semen."
    >
      <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
        {[...bySire.entries()].map(([sire, tags]) => (
          <li
            key={sire}
            className="flex flex-wrap items-baseline justify-between gap-2 px-density py-2"
          >
            <span className="font-semibold text-ink">{sire}</span>
            <span className="text-sm text-muted">
              {tags.length} {tags.length === 1 ? "straw" : "straws"}: {tags.join(", ")}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function DropOff({ drop, api }: { drop: GroupDropOff; api: GroupApi }) {
  const { show } = useToast();
  const [tagging, setTagging] = useState<Ulid | undefined>(undefined);
  // The whole animal, open over the group (Eli, 2026-12-03: "not being able to
  // edit cattle from a group's owners and cattle page"). Her tag sheet above is
  // the quick one for the chute; this is everything else about her.
  const [editing, setEditing] = useState<Ulid | undefined>(undefined);
  const [addingNew, setAddingNew] = useState(false);
  // The cow whose bull is being picked at check-in (Eli, 2026-12-15).
  const [bulling, setBulling] = useState<Ulid | undefined>(undefined);
  // The calf sheet: a new calf for a cow (undefined dam: pick her), or one
  // already recorded, to tag or fix.
  const [calfSheet, setCalfSheet] = useState<
    { readonly damId?: Ulid | undefined; readonly calfId?: Ulid | undefined } | undefined
  >(undefined);
  // Folded away once they have cattle, so a card is the owner and their cows,
  // not two empty boxes under every name.
  const [addingMore, setAddingMore] = useState(false);
  const [expectedQuery, setExpectedQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const invoicing = useInvoicing(api.propertyId, api.actorId);
  const owner = api.contacts.find((contact) => contact.id === drop.ownerId);
  const all = api.animals.filter((animal) => drop.animalIds.includes(animal.id)).sort(byTag);
  // Cows already home stay listed on the drop-off, but are not counted as here.
  const hereIds = new Set<Ulid>(cowsStillHere(drop));
  const stillHere = hereIds.size;
  const home = stillHere < drop.animalIds.length;
  // Head count, unidentified ones included: a cow home is picked up, the rest are here.
  const tally = pickUpTally(drop);
  const expected = all.filter((animal) => animal.status === "expected");
  const cows = all.filter((animal) => animal.status !== "expected");
  const onSite = drop.service === "on_site";
  const planOf = (id: Ulid) => drop.cows?.find((plan) => plan.animalId === id);
  // Every cow of theirs on an open drop-off can name her bull; a finished one
  // only lists the plans it kept.
  const bullRows = all.filter(
    (animal) => planOf(animal.id) !== undefined || drop.pickedUpOn === undefined,
  );
  const bullCow = bullRows.find((animal) => animal.id === bulling);
  const bullPlan = bulling === undefined ? undefined : planOf(bulling);
  // Their straws and ours with some left, and the planned one even if it was the last.
  const bullTank = api.straws
    .filter((straw) => straw.strawsOnHand > 0 || straw.id === bullPlan?.semenInventoryId)
    .map((straw) => ({
      id: straw.id,
      sireName: straw.sireName,
      strawsOnHand: straw.strawsOnHand,
      where: tankLocation(straw),
      ...(straw.ownerContactId === undefined ? {} : { ownerId: straw.ownerContactId }),
    }));
  const [bullBusy, setBullBusy] = useState(false);

  async function saveBull(choice: { strawId?: string; sireName?: string }) {
    if (bulling === undefined || bullBusy) return;
    setBullBusy(true);
    try {
      const ok = await api.planBull(bulling, {
        strawId: choice.strawId as Ulid | undefined,
        sireName: choice.sireName,
      });
      if (!ok) {
        show({ message: "Could not save the bull. Try again.", tone: "danger" });
        return;
      }
      show({
        message:
          choice.strawId === undefined && (choice.sireName ?? "") === ""
            ? "Bull taken off"
            : "Bull saved. The straw comes off the tank when she is bred.",
        tone: "success",
      });
      setBulling(undefined);
    } catch {
      show({ message: "That did not save. Check the signal and try again.", tone: "danger" });
    } finally {
      setBullBusy(false);
    }
  }
  // The ones unticked: every cow expected now, or later once records sync, is
  // coming unless somebody says otherwise.
  const [notComing, setNotComing] = useState<Set<Ulid>>(() => new Set());

  async function arrive() {
    const ids = expected.filter((animal) => !notComing.has(animal.id)).map((animal) => animal.id);
    if (ids.length === 0) return;
    setBusy(true);
    try {
      const made = await api.arrive(drop, ids);
      show({
        message: `${made.length} of ${owner?.name ?? "their"} cattle here`,
        tone: "success",
        action: { label: "Undo", onAct: () => void api.undoArrive(made) },
      });
    } catch {
      show({ message: "That did not save. Check the signal and try again.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  async function finishVisit() {
    const went = await api.finishVisit(drop, drop.breedingOn ?? new Date());
    show({
      message: `Breeding day at ${owner?.name ?? "their farm"} done`,
      tone: "success",
      action: { label: "Undo", onAct: () => void api.undoFinishVisit(drop, went) },
    });
  }

  async function bred(id: Ulid) {
    const result = await api.markBred(id, new Date());
    if (result.ok) {
      show({
        message: "Marked bred",
        tone: "success",
        action: { label: "Undo", onAct: () => void api.undoBred(result.value.id) },
      });
    }
  }
  // The first box with a number in it: "n/a" in the first is not the one to ring.
  const phone = owner === undefined ? undefined : primaryPhone(owner);
  const known = new Set(
    cows.flatMap((cow) => (cow.tagNumber === undefined ? [] : [cow.tagNumber])),
  );
  const untagged = cows.filter((cow) => cow.tagNumber === undefined && hereIds.has(cow.id));
  // The pick-up note names only the cows still on the place, never one already home.
  const herePickUp = cows.filter((cow) => hereIds.has(cow.id));
  const taggingCow = cows.find((cow) => cow.id === tagging);
  const editingCow = api.animals.find((animal) => animal.id === editing);
  const onFile = api.returningFor(drop.ownerId).sort(byTag);
  const [backAgain, setBackAgain] = useState<ReadonlySet<Ulid>>(() => new Set());

  async function addBack() {
    if (backAgain.size === 0) return;
    setBusy(true);
    try {
      const added = await api.addReturning(drop, [...backAgain]);
      setBackAgain(new Set());
      setAddingMore(false);
      show({
        message: `${added.made.length} came for ${owner?.name ?? "this owner"}`,
        tone: "success",
        action: { label: "Undo", onAct: () => void api.undoReturning(drop, added) },
      });
    } catch {
      show({ message: "That did not save. Check the signal and try again.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  const head = dropHead(drop);
  // Calves at side by their dam: one head with her, never caught for a heat.
  const calves = calvesAtSide(drop);
  const calfOf = (cowId: Ulid) => {
    const id = calves.get(cowId);
    return id === undefined ? undefined : api.animals.find((animal) => animal.id === id);
  };
  const withoutCalf = cows.filter((cow) => calfOf(cow.id) === undefined);
  const toIdentify = unidentifiedHead(drop);

  async function setHead(next: number) {
    const result = await api.setExpectedHead(drop, next);
    if (!result.ok) show({ message: "Could not change the head count", tone: "danger" });
  }

  const existingDraft = invoicing.draftFor(drop.id);
  async function buildInvoice() {
    setBusy(true);
    try {
      const made = await invoicing.buildDraft({
        drop,
        animals: api.animals,
        contacts: api.contacts,
      });
      if (made.ok) window.location.assign(`/admin/cattle/invoices?draft=${made.value.id}`);
      else {
        show({
          message:
            made.error.kind === "blocked" ? made.error.message : "Could not build the invoice",
          tone: "danger",
        });
      }
    } catch {
      show({ message: "That did not save. Check the signal and try again.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  // The pick-up sheet: the day they went home, and which cows did.
  const [pickingUp, setPickingUp] = useState(false);
  // A pick-up note the owner can read and send (Eli, 2026-12-07); nothing is sent from here.
  const [noting, setNoting] = useState(false);
  const [editingDates, setEditingDates] = useState(false);

  return (
    <article className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-density">
      <header className="flex flex-wrap items-start justify-between gap-density">
        <div className="flex flex-col">
          <h3 className="font-heading text-xl font-semibold">{owner?.name ?? "Owner"}</h3>
          <p className="text-sm text-muted">
            {phone === undefined ? null : (
              <>
                <a
                  className="-my-3 inline-flex min-h-target min-w-target items-center py-3 text-ink underline"
                  href={phoneHref("tel", phone)}
                >
                  {formatPhone(phone)}
                </a>
                {" · "}
              </>
            )}
            {onSite
              ? `Breeding at their farm ${formatDay(drop.breedingOn ?? drop.droppedOffOn)}${drop.site === undefined ? "" : `, ${drop.site}`}`
              : `${cows.length === 0 ? "Dropping off" : "Dropped off"} ${formatDay(drop.droppedOffOn)}`}
            {onSite
              ? ""
              : drop.pickedUpOn !== undefined
                ? ` · picked up ${formatDay(drop.pickedUpOn)}`
                : drop.pickUpOn !== undefined
                  ? ` · pick up ${formatDay(drop.pickUpOn)}`
                  : ""}
            {onSite || drop.pickedUpOn !== undefined || !home
              ? ""
              : ` · ${tally.picked} of ${tally.head} picked up`}
          </p>
        </div>
        <Button variant="ghost" aria-haspopup="dialog" onClick={() => setEditingDates(true)}>
          Edit dates
        </Button>
        {drop.pickedUpOn === undefined ? (
          onSite ? (
            <Button onClick={() => void finishVisit()}>Breeding day done</Button>
          ) : cows.length === 0 ? null : (
            <>
              {drop.pickUpOn === undefined || cows.length === 0 ? null : (
                <Button variant="ghost" onClick={() => setNoting((on) => !on)}>
                  {noting ? "Hide the note" : "Pick-up note"}
                </Button>
              )}
              <Button onClick={() => setPickingUp(true)}>Mark picked up</Button>
            </>
          )
        ) : onSite ? null : (
          <Button variant="ghost" onClick={() => void api.undoPickUp(drop)}>
            Not picked up yet
          </Button>
        )}
      </header>

      {editingDates ? (
        <EditDropDates
          api={api}
          drop={drop}
          onSite={onSite}
          onDone={() => setEditingDates(false)}
        />
      ) : null}

      {/* Same gate as the pick-up sheet: the invoice waits until every head is identified and home. */}
      {all.length === 0 || (existingDraft === undefined && drop.pickedUpOn === undefined) ? null : (
        <div>
          {existingDraft === undefined ? (
            <Button variant="ghost" busy={busy} onClick={() => void buildInvoice()}>
              Build invoice
            </Button>
          ) : (
            <Link
              className="-my-3 inline-flex min-h-target min-w-target items-center py-3 text-sm font-semibold text-action underline underline-offset-2"
              href={`/admin/cattle/invoices?draft=${existingDraft.id}`}
            >
              Open invoice draft
            </Link>
          )}
        </div>
      )}

      {serviceLine(drop) === undefined ? null : (
        <p className="text-sm font-semibold text-ink">{serviceLine(drop)}</p>
      )}
      {/* What was said about them when they were put down for the group, from
          the breeder's link or Hive. */}
      {drop.notes === undefined || drop.notes.trim() === "" ? null : (
        <p className="whitespace-pre-wrap text-sm text-ink">
          <span className="font-semibold">Note: </span>
          {drop.notes}
        </p>
      )}

      {/* Once every head is identified the count below says it ("5 of 5 here"),
          and a stepper that can only go up is one more thing to read (audit B13).
          "Add another" below is how one more arrives. */}
      {!onSite && drop.pickedUpOn === undefined && (toIdentify > 0 || cows.length === 0) ? (
        <div className="flex flex-wrap items-end gap-x-density gap-y-2">
          <HeadStepper
            label="Bringing"
            value={head}
            min={all.length}
            onChange={(next) => void setHead(next)}
          />
          <p className="pb-2 text-sm text-muted">
            {all.length === 0
              ? `${head} head, none identified yet`
              : `${all.length} identified, ${toIdentify} to go`}
          </p>
        </div>
      ) : null}

      {cows.length === 0 ? null : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted">
            <span className="font-semibold text-ink tabular-nums">
              {toIdentify === 0 ? `${tally.here} of ${tally.head}` : `${tally.here} head`}
            </span>
            {untagged.length === 0 ? " here" : ` here, ${untagged.length} still without a tag`}
          </p>
          <ul className="flex flex-wrap gap-2" aria-label={`${owner?.name ?? "Their"} cattle`}>
            {herePickUp.map((cow) =>
              cow.tagNumber === undefined && drop.pickedUpOn === undefined ? (
                <li key={cow.id}>
                  <button
                    type="button"
                    onClick={() => setTagging(cow.id)}
                    className="flex min-h-target items-center gap-2 rounded-density border-2 border-dashed border-edge bg-canvas py-1 pl-1 pr-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
                  >
                    <AnimalFace
                      {...faceOf(cow, ownerCowLabel(cow, api.contacts, { headed: true }))}
                      size="sm"
                    />
                    <span className="flex flex-col items-start">
                      <span className="font-semibold text-ink">
                        {ownerCowLabel(cow, api.contacts, { headed: true })}
                      </span>
                      <span className="text-sm text-action underline underline-offset-2">
                        Put in her tag
                      </span>
                    </span>
                  </button>
                </li>
              ) : (
                <li
                  key={cow.id}
                  className="flex overflow-hidden rounded-density border border-rule bg-canvas"
                >
                  <button
                    type="button"
                    onClick={() => setEditing(cow.id)}
                    aria-label={`Edit ${ownerCowLabel(cow, api.contacts, { headed: true })}`}
                    className="flex min-h-target min-w-target items-center justify-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
                  >
                    <EarTag animal={cow} />
                  </button>
                </li>
              ),
            )}
          </ul>
          <CalvesLine
            cows={cows}
            calfOf={calfOf}
            contacts={api.contacts}
            canEdit={drop.pickedUpOn === undefined}
            onOpen={(calfId) => setCalfSheet({ calfId })}
          />
          {drop.pickedUpOn === undefined && withoutCalf.length > 0 ? (
            <div>
              <Button
                variant="ghost"
                onClick={() =>
                  setCalfSheet({ damId: withoutCalf.length === 1 ? withoutCalf[0]!.id : undefined })
                }
              >
                <PlusIcon />
                Calf at side
              </Button>
            </div>
          ) : null}
        </div>
      )}

      {bullRows.length === 0 ? null : (
        <ul className="flex flex-col gap-1 text-sm" aria-label="Bulls">
          {bullRows.map((animal) => {
            const plan = planOf(animal.id);
            return (
              <li key={animal.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <AnimalFace
                    {...faceOf(animal, cowLabelIn(animal, api.animals, api.contacts))}
                    size="sm"
                  />
                  <span>
                    {/* Usage showed taps on these names doing nothing: they open her page. */}
                    <Link
                      href={animalHref(animal)}
                      className="inline-flex min-h-target items-center font-semibold tabular-nums text-ink underline decoration-rule underline-offset-2 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
                    >
                      {cowLabelIn(animal, api.animals, api.contacts)}
                    </Link>
                    <span className="text-muted">
                      {" "}
                      · {plan?.sireName ?? "bull not picked"}
                      {plan?.semenSource === undefined
                        ? ""
                        : `, ${SEMEN_SOURCE_LABELS[plan.semenSource].toLowerCase()}`}
                    </span>
                  </span>
                </span>
                {drop.pickedUpOn === undefined ? (
                  <Button variant="ghost" onClick={() => setBulling(animal.id)}>
                    {plan?.sireName === undefined ? "Pick bull" : "Change bull"}
                  </Button>
                ) : null}
                {onSite && drop.pickedUpOn === undefined && api.facts !== undefined ? (
                  bredInGroup(api.facts, animal.id, api.facts.breedings) === undefined ? (
                    <Button variant="secondary" onClick={() => void bred(animal.id)}>
                      Bred
                    </Button>
                  ) : (
                    <span className="text-muted">bred</span>
                  )
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {!onSite && expected.length > 0 && drop.pickedUpOn === undefined ? (
        <div className="flex flex-col gap-2 rounded-density border border-rule p-3">
          <p className="text-sm font-semibold text-ink">
            Expected: {expected.length} head. Untick any that didn&apos;t come.
          </p>
          {expected.length < SEARCH_FROM ? null : (
            <TagSearch
              value={expectedQuery}
              onChange={setExpectedQuery}
              count={expected.length}
              shown={expected.filter((animal) => matchesTag(animal, expectedQuery)).length}
            />
          )}
          <div className="grid grid-cols-2 gap-x-density sm:grid-cols-4">
            {expected
              .filter((animal) => matchesTag(animal, expectedQuery))
              .map((animal) => (
                <Checkbox
                  key={animal.id}
                  label={
                    calfOf(animal.id) === undefined
                      ? ownerCowLabel(animal, api.contacts, { headed: true })
                      : `${ownerCowLabel(animal, api.contacts, { headed: true })} + calf`
                  }
                  checked={!notComing.has(animal.id)}
                  onChange={(event) => {
                    const next = new Set(notComing);
                    // crud-guard: allow-unconfirmed — a Set of ticks on screen, nothing saved.
                    if (event.target.checked) next.delete(animal.id);
                    else next.add(animal.id);
                    setNotComing(next);
                  }}
                />
              ))}
          </div>
          <div>
            <Button variant="primary" busy={busy} onClick={() => void arrive()}>
              Arrived
            </Button>
          </div>
        </div>
      ) : null}

      {drop.pickedUpOn === undefined && !onSite && toIdentify === 0 && !addingMore ? (
        <div className="border-t border-rule pt-3">
          <Button variant="ghost" onClick={() => setAddingMore(true)}>
            They brought another
          </Button>
        </div>
      ) : drop.pickedUpOn === undefined && !onSite ? (
        <fieldset className="flex flex-col gap-3 border-t border-rule pt-3">
          <legend className="pt-3 text-sm font-semibold text-ink">
            {toIdentify > 0 ? `Which ones came: ${toIdentify} still to identify` : "Which one came"}
          </legend>
          {onFile.length === 0 ? null : (
            <div className="flex flex-col gap-2">
              <ReturningPicker
                cows={onFile}
                herd={api.animals}
                contacts={api.contacts}
                chosen={backAgain}
                onChange={setBackAgain}
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="secondary"
                  busy={busy}
                  disabled={backAgain.size === 0}
                  why={"Tick the ones that came back"}
                  onClick={() => void addBack()}
                >
                  {backAgain.size === 0 ? "These came" : `These ${backAgain.size} came`}
                </Button>
                {backAgain.size === 0 ? (
                  <span className="text-sm text-muted">Tick the cows that have come back.</span>
                ) : null}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => setAddingNew(true)}>
              <PlusIcon />
              {onFile.length === 0 ? "Add a cow of theirs" : "A new cow, not in their herd"}
            </Button>
            <span className="text-sm text-muted">Color, and tags or marks if she has them.</span>
          </div>
        </fieldset>
      ) : null}

      {api.group === undefined ? null : (
        <SheetBlock
          api={api}
          group={api.group}
          drop={drop}
          ownerName={owner?.name ?? "This owner"}
        />
      )}

      {bullCow === undefined ? null : (
        <Modal
          title={`Bull for ${ownerCowLabel(bullCow, api.contacts, { headed: true })}`}
          description={`${owner?.name ?? "The owner"} says who she is bred to. Pick a straw, or type the bull.`}
          placement="side"
          onClose={() => setBulling(undefined)}
        >
          <BullPicker
            key={bullCow.id}
            mode="plan"
            typed
            cow={{
              id: bullCow.id,
              label: ownerCowLabel(bullCow, api.contacts, { headed: true }),
              ownerId: drop.ownerId,
              ownerName: owner?.name,
              strawId: bullPlan?.semenInventoryId,
              sire: bullPlan?.sireName,
            }}
            tank={bullTank}
            pending={bullBusy}
            onSubmit={(choice) => void saveBull(choice)}
            onCancel={() => setBulling(undefined)}
          />
        </Modal>
      )}

      {addingNew ? (
        <NewCow
          owner={owner?.name ?? "this owner"}
          ownerId={drop.ownerId}
          animals={api.animals}
          contacts={api.contacts}
          onSave={async (cow) => {
            const result = await api.addNewCow(drop, cow);
            if (!result.ok) {
              show({ message: "Could not add her", tone: "danger" });
              return;
            }
            show({
              message: `${ownerCowLabel(result.value, api.contacts, { headed: true })} added for ${owner?.name ?? "this owner"}`,
              tone: "success",
            });
            setAddingNew(false);
            setAddingMore(false);
            // Her calf next, while she is still at the trailer.
            if (cow.hasCalf) setCalfSheet({ damId: result.value.id });
          }}
          onClose={() => setAddingNew(false)}
        />
      ) : null}

      {editingCow === undefined ? null : (
        <Modal
          title={ownerCowLabel(editingCow, api.contacts, { headed: true })}
          description="Her tags, color, breed, age and what she is called. Her breeding, heats and calvings carry over."
          onClose={() => setEditing(undefined)}
        >
          <AnimalEditor
            key={editingCow.id}
            animal={editingCow}
            ownerName={owner?.name}
            owner={owner === undefined ? undefined : ownerNamesOf(owner)}
            animals={api.animals}
            propertyId={api.propertyId}
            actorId={api.actorId}
            onSaved={(saved) => {
              show({
                message: `Saved ${ownerCowLabel(saved, api.contacts, { headed: true })}`,
                tone: "success",
              });
              setEditing(undefined);
            }}
            onCancel={() => setEditing(undefined)}
          >
            <Link
              href={animalHref(editingCow)}
              className="inline-flex min-h-target items-center px-3 text-density font-semibold text-action underline-offset-4 hover:underline sm:ml-auto"
            >
              Her page
            </Link>
          </AnimalEditor>
        </Modal>
      )}

      {taggingCow === undefined ? null : (
        <TagCow
          cow={taggingCow}
          title={ownerCowLabel(taggingCow, api.contacts, { headed: true })}
          taken={known}
          onMore={() => {
            setTagging(undefined);
            setEditing(taggingCow.id);
          }}
          onSave={async (tags) => {
            const result = await api.tagCow(taggingCow.id, tags);
            if (!result.ok) {
              show({ message: "Could not save her details", tone: "danger" });
              return;
            }
            show({
              message: `Saved ${ownerCowLabel({ ...taggingCow, name: tags.name, tagNumber: tags.tagNumber }, api.contacts, { headed: true })}${tags.secondTag ? `, second tag ${tags.secondTag}` : ""}`,
              tone: "success",
            });
            setTagging(undefined);
          }}
          onClose={() => setTagging(undefined)}
        />
      )}

      {calfSheet === undefined ? null : (
        <CalfSheet
          owner={owner?.name ?? "this owner"}
          contacts={api.contacts}
          dams={calfSheet.calfId === undefined ? withoutCalf : cows}
          damId={
            calfSheet.damId ??
            (calfSheet.calfId === undefined
              ? undefined
              : cows.find((cow) => calves.get(cow.id) === calfSheet.calfId)?.id)
          }
          calf={
            calfSheet.calfId === undefined
              ? undefined
              : api.animals.find((animal) => animal.id === calfSheet.calfId)
          }
          onSave={async (damId, calf) => {
            const result =
              calfSheet.calfId === undefined
                ? await api.addCalf(drop, damId, calf)
                : await api.updateCalf(calfSheet.calfId, calf);
            if (!result.ok) {
              show({ message: "Could not save the calf", tone: "danger" });
              return;
            }
            const dam = cows.find((cow) => cow.id === damId);
            show({
              message: `Calf saved with ${dam === undefined ? "her" : ownerCowLabel(dam, api.contacts, { headed: true })}`,
              tone: "success",
            });
            setCalfSheet(undefined);
          }}
          onRemove={
            calfSheet.calfId === undefined
              ? undefined
              : async (damId) => {
                  await api.removeCalf(drop, damId);
                  show({ message: "Calf taken off", tone: "success" });
                  setCalfSheet(undefined);
                }
          }
          onClose={() => setCalfSheet(undefined)}
        />
      )}
      {noting && drop.pickUpOn !== undefined && herePickUp.length > 0 ? (
        <div className="mt-2">
          <CustomerDraftButtons
            email={owner?.emails[0]?.address}
            draft={pickupReadyDraft({
              ownerName: owner?.name ?? "there",
              cows: herePickUp.map((cow) => ownerCowLabel(cow, api.contacts, { headed: true })),
              pickUpOn: formatDay(drop.pickUpOn),
            })}
          />
        </div>
      ) : null}
      {pickingUp ? <PickUpSheet api={api} drop={drop} onClose={() => setPickingUp(false)} /> : null}
    </article>
  );
}

/**
 * This owner's cows on file from earlier groups, ticked as they come off the
 * trailer. The same animal again, never a new one each year.
 */
function ReturningPicker({
  cows,
  herd,
  contacts,
  chosen,
  onChange,
}: {
  cows: readonly Animal[];
  contacts: GroupApi["contacts"];
  /** Every animal on file, so a tag two of them share is told apart by color. */
  herd: readonly Animal[];
  chosen: ReadonlySet<Ulid>;
  onChange: (next: ReadonlySet<Ulid>) => void;
}) {
  const [query, setQuery] = useState("");
  const shown = cows.filter((cow) => matchesTag(cow, query));
  return (
    <fieldset className="flex flex-col gap-2 rounded-density border border-rule p-3">
      <legend className="px-1 text-sm font-semibold text-ink">
        Back again: their cows from before
      </legend>
      {cows.length < SEARCH_FROM ? null : (
        <TagSearch value={query} onChange={setQuery} count={cows.length} shown={shown.length} />
      )}
      <div className="grid grid-cols-2 gap-x-density sm:grid-cols-3">
        {shown.map((cow) => (
          <Checkbox
            key={cow.id}
            label={cowLabelIn(cow, herd, contacts)}
            checked={chosen.has(cow.id)}
            onChange={(event) => {
              const next = new Set(chosen);
              if (event.target.checked) next.add(cow.id);
              // crud-guard: allow-unconfirmed — a Set of ticks on screen, nothing saved.
              else next.delete(cow.id);
              onChange(next);
            }}
          />
        ))}
      </div>
      <p className="text-sm text-muted">
        Tap a cow on their card after to fix her tag or name if it changed.
      </p>
    </fieldset>
  );
}

/**
 * A cow's name and tags, put in or fixed at the trailer: the tag read off a
 * cow that came in without one, or a returning cow's new tag this year.
 */
function TagCow({
  cow,
  title,
  taken,
  onSave,
  onMore,
  onClose,
}: {
  title: string;
  cow: {
    name?: string | undefined;
    tagNumber?: string | undefined;
    tagColor?: TagColor | undefined;
    secondTag?: string | undefined;
    secondTagColor?: TagColor | undefined;
  };
  taken: ReadonlySet<string>;
  onSave: (tags: {
    name?: string | undefined;
    tagNumber: string;
    tagColor?: TagColor | undefined;
    secondTag?: string | undefined;
    secondTagColor?: TagColor | undefined;
  }) => Promise<void>;
  /** Everything else about her: color, breed, age, what she is called. */
  onMore: () => void;
  onClose: () => void;
}) {
  const formId = useId();
  const [name, setName] = useState(cow.name ?? "");
  const [tag, setTag] = useState(cow.tagNumber ?? "");
  const [color, setColor] = useState<TagColor | undefined>(cow.tagColor);
  const [second, setSecond] = useState(cow.secondTag ?? "");
  const [secondColor, setSecondColor] = useState<TagColor | undefined>(cow.secondTagColor);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  // Her own tag is not a clash with herself.
  const clash = tag.trim() !== cow.tagNumber && taken.has(tag.trim());
  const error =
    tag.trim() === ""
      ? undefined
      : clash
        ? "This owner already has a cow with that tag."
        : undefined;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    if (tag.trim() === "" || clash) return;
    saving.current = true;
    setBusy(true);
    try {
      await onSave({
        name: name.trim() === "" ? undefined : name.trim(),
        tagNumber: tag.trim(),
        tagColor: color,
        secondTag: second.trim() === "" ? undefined : second.trim(),
        secondTagColor: second.trim() === "" ? undefined : secondColor,
      });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal
      title={title}
      description="Her name and what is in her ears this year. Her breeding, heats and calvings carry over."
      onClose={onClose}
      footer={
        <>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            busy={busy}
            disabled={clash}
            why={"Another animal in the herd has that tag"}
          >
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="ghost" onClick={onMore}>
            All her details
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        <TextInput
          label="Name"
          hint="If the owner calls her something."
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <TextInput
          label="Tag"
          value={tag}
          onChange={(event) => setTag(event.target.value)}
          required
          autoFocus={cow.tagNumber === undefined}
          {...(error === undefined ? {} : { error })}
        />
        <TagColorPicker label="Tag color" value={color} onChange={setColor} />
        <SecondTag
          value={second}
          color={secondColor}
          onChange={(value, next) => {
            setSecond(value);
            setSecondColor(next);
          }}
        />
      </form>
    </Modal>
  );
}

function AddOwner({
  api,
  group,
  onDone,
}: {
  api: GroupApi;
  group: BreedingGroup;
  onDone: () => void;
}) {
  const formId = useId();
  const { show } = useToast();
  const [owner, setOwner] = useState("");
  const [phone, setPhone] = useState("");
  // The state picked here, for the owner it was picked for; otherwise their card's.
  const [picked, setPicked] = useState<{ readonly owner: string; readonly state: string }>();
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  const customers = api.contacts.filter((contact) => contact.tags.includes("customer"));
  const customerLabels = contactPickerLabels(customers);
  const existing = api.contacts.find((contact) => contact.id === owner);
  const fromState = picked?.owner === owner ? picked.state : (existing?.state ?? "");
  const crossing = crossesStateLine(stateFrom(fromState), api.homeState);
  const name = existing?.name ?? owner.trim();
  // A new name, or a phone already on someone's card, may be somebody on file.
  const duplicates =
    existing === undefined && name !== ""
      ? findDuplicateContacts(
          { name, phones: phone.trim() === "" ? [] : [phone] },
          api.contacts.filter((contact) => contact.deletedAt === undefined),
          (contact) => ({ name: contact.name, phones: contact.phones.map((p) => p.number) }),
        )
      : [];
  // Their cows on file: ticked when they are expected, "Here before" when they went home.
  const theirCows: DropCow[] =
    existing === undefined
      ? []
      : api.animals
          .filter(
            (animal) =>
              animal.ownerId === existing.id &&
              animal.ownership === "client" &&
              animal.deletedAt === undefined,
          )
          .map((animal) => ({
            id: animal.id,
            label: ownerCowLabel(animal, api.contacts),
            sub: animal.status === "departed" ? "Here before" : undefined,
            defaultOn: animal.status === "expected",
            mark: animal,
          }));
  const straws: DropStraw[] = api.tank.map((straw) => ({
    id: straw.id,
    sireName: straw.sireName,
    strawsOnHand: straw.strawsOnHand,
    ...(straw.ownerContactId === undefined
      ? {}
      : { ownerName: api.contacts.find((c) => c.id === straw.ownerContactId)?.name ?? "" }),
  }));

  async function submit(values: DropOffValues) {
    if (saving.current) return;
    if (name === "") return;
    const dropped =
      values.service === "on_site"
        ? fromDateInput(values.breedingOn)
        : fromDateInput(values.droppedOffOn);
    if (dropped === undefined) {
      show({ message: "Give the day they come", tone: "danger" });
      return;
    }
    if (existing?.doNotBook === true) return;
    const cows: GroupCowPlan[] = values.cows.map((cow) => ({
      animalId: cow.animalId as Ulid,
      ...(cow.sireName.trim() === "" ? {} : { sireName: cow.sireName.trim() }),
      ...(cow.semenSource === "" ? {} : { semenSource: cow.semenSource }),
      ...(cow.semenSource === "stock" && cow.semenInventoryId !== ""
        ? { semenInventoryId: cow.semenInventoryId as Ulid }
        : {}),
      ...(cow.calfId === "" ? {} : { calfId: cow.calfId as Ulid }),
    }));
    saving.current = true;
    setBusy(true);
    try {
      const result = await api.addDropOff({
        ownerId: existing?.id as Ulid | undefined,
        ownerName: name,
        phone: existing === undefined && phone.trim() !== "" ? phone : undefined,
        state: stateFrom(fromState),
        droppedOffOn: dropped,
        pickUpOn: values.service === "on_site" ? undefined : fromDateInput(values.pickUpOn),
        head: values.head,
        service: values.service,
        ownerPullsCidrs: values.ownerPullsCidrs,
        breedingOn: values.service === "on_site" ? fromDateInput(values.breedingOn) : undefined,
        site: values.service === "on_site" ? values.site.trim() : undefined,
        cows,
      });
      if (!result.ok) {
        show({ message: "Could not add the owner", tone: "danger" });
        return;
      }
      show({ message: `${name} bringing ${values.head} head to ${group.name}`, tone: "success" });
      onDone();
    } catch {
      show({ message: "That did not save. Check the signal and try again.", tone: "danger" });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Add owner"
      description="Who is coming, what the farm does, and which of their cows are coming. Cows they bring who are not on file yet are picked at the trailer."
      onClose={onDone}
      size="wide"
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            Add to the group
          </Button>
          <Button onClick={onDone}>Cancel</Button>
        </>
      }
    >
      <DropOffForm
        key={existing?.id ?? "new"}
        formId={formId}
        cows={theirCows}
        straws={straws}
        defaultDrop={toDateInput(group.startsOn)}
        ownerDropDay={toDateInput(ownerDropDay(group))}
        defaultHead={Math.max(1, theirCows.filter((cow) => cow.defaultOn).length)}
        onSubmit={(values) => void submit(values)}
        above={
          <>
            <SearchSelect
              label="Owner"
              value={owner}
              onChange={setOwner}
              placeholder="Choose, or type first and last name"
              options={customers.map((contact) => ({
                value: contact.id,
                label: customerLabels.get(contact.id) ?? contact.name,
              }))}
              allowCustom={(typed) => `New owner: ${typed}`}
              required
            />
            {existing === undefined ? (
              <>
                <TextInput
                  label="Phone"
                  type="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                />
                {duplicates.length === 0 ? null : (
                  <Callout tone="action" title={`Looks like ${duplicates[0]!.name} is on file`}>
                    <span className="flex flex-col gap-2">
                      Same name or phone as someone already on the list. Use their card instead of
                      making a second one.
                      {duplicates.map((dup) => (
                        <Button key={dup.id} onClick={() => setOwner(dup.id)}>
                          Use {dup.name}
                        </Button>
                      ))}
                    </span>
                  </Callout>
                )}
              </>
            ) : existing.doNotBook === true ? (
              <p className="rounded-density border-2 border-danger p-3 text-sm font-semibold text-danger">
                {existing.name} is marked &quot;Don&apos;t take their cattle&quot;.
              </p>
            ) : null}
            <Select
              label="State their cattle come from"
              hint={
                api.homeState === undefined
                  ? "Kept on their card. Set the farm's own state in Settings to be told what a trip from another state needs."
                  : "Kept on their card for next time."
              }
              value={fromState}
              onChange={(event) => setPicked({ owner, state: event.target.value })}
              placeholder="Not set"
              placeholderChoosable
              options={STATE_OPTIONS}
            />
            {crossing && api.homeState !== undefined ? (
              <Callout
                tone="action"
                title={`Coming from ${stateName(fromState)}: papers for the trip`}
              >
                Crossing into {stateName(api.homeState)}, each cow needs a health paper (CVI) their
                vet writes in the 30 days before the trip, and an official eartag if she is 18
                months or older. {stateName(api.homeState)} can ask for more, like a test or an
                entry permit, so have their vet check.
              </Callout>
            ) : null}
          </>
        }
      />
    </Modal>
  );
}

/**
 * A cow of theirs that is not in their herd yet, identified at the trailer.
 * Color is required; tags and marks tell her apart from the rest of their
 * herd (spec decision 69).
 */
function NewCow({
  owner,
  ownerId,
  animals,
  contacts,
  onSave,
  onClose,
}: {
  owner: string;
  ownerId: Ulid;
  animals: readonly Animal[];
  contacts: GroupApi["contacts"];
  onSave: (cow: {
    tagNumber?: string | undefined;
    tagColor?: TagColor | undefined;
    color: string;
    marks?: string | undefined;
    breed?: string | undefined;
    name?: string | undefined;
    hasCalf: boolean;
  }) => Promise<void>;
  onClose: () => void;
}) {
  const formId = useId();
  const [hasCalf, setHasCalf] = useState(false);
  const [tag, setTag] = useState("");
  const [tagColor, setTagColor] = useState<TagColor | undefined>(undefined);
  const [name, setName] = useState("");
  const [identity, setIdentity] = useState<HerdIdentity>({ color: "", marks: "", breed: "" });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    const fields = identityFields(identity);
    if (fields.color === undefined) {
      setErrors({ color: "Give her color." });
      return;
    }
    const tagNumber = tag.trim() === "" ? undefined : tag.trim();
    const clash = herdClash(
      {
        ownership: "client",
        ownerId,
        tagColor,
        tagNumber,
        color: fields.color,
        marks: fields.marks,
      },
      animals,
    );
    if (clash !== undefined) {
      const message = `${ownerCowLabel(clash, contacts, { headed: true })} is already in ${owner}'s herd with the same tag, color and marks. Pick her from their herd, or add marks that tell them apart.`;
      setErrors({ marks: message });
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      await onSave({
        tagNumber,
        tagColor,
        color: fields.color,
        marks: fields.marks,
        breed: fields.breed,
        name: name.trim() === "" ? undefined : name.trim(),
        hasCalf,
      });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`A cow of ${owner}'s`}
      description="She joins their herd and this group. Her tags can be put in later if they can't be read now."
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            Add her
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        <TextInput
          label="Tag"
          hint="Leave it blank if she has none, or it can't be read."
          value={tag}
          onChange={(event) => setTag(event.target.value)}
          autoFocus
        />
        <TagColorPicker label="Tag color" value={tagColor} onChange={setTagColor} />
        <HerdIdentityFields
          idPrefix={`${formId}-identity`}
          value={identity}
          onChange={(next) => {
            setIdentity(next);
            setErrors({});
          }}
          errors={errors}
        />
        <TextInput
          label="Name"
          hint="If the owner calls her something."
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Checkbox
          label="She has a calf at side"
          hint="You'll put the calf in next."
          checked={hasCalf}
          onChange={(event) => setHasCalf(event.target.checked)}
        />
      </form>
    </Modal>
  );
}

/** Each cow's calf at side on the card, tapped to tag it or fix it. */
function CalvesLine({
  cows,
  calfOf,
  contacts,
  canEdit,
  onOpen,
}: {
  cows: readonly Animal[];
  contacts: GroupApi["contacts"];
  calfOf: (cowId: Ulid) => Animal | undefined;
  canEdit: boolean;
  onOpen: (calfId: Ulid) => void;
}) {
  const pairs = cows.flatMap((cow) => {
    const calf = calfOf(cow.id);
    return calf === undefined ? [] : [{ cow, calf }];
  });
  if (pairs.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1" aria-label="Calves at side">
      {pairs.map(({ cow, calf }) => {
        const words = (
          <>
            <span className="font-semibold text-ink">
              {ownerCowLabel(cow, contacts, { headed: true })}
            </span>
            <span className="text-muted">
              {" "}
              with her {calf.sex === "male" ? "bull" : "heifer"} calf (
              {calf.tagNumber === undefined
                ? `${calf.color ?? "untagged"}, no tag yet`
                : `tag ${calf.tagNumber}`}
              )
            </span>
          </>
        );
        return (
          <li key={calf.id} className="text-sm">
            {canEdit ? (
              <button
                type="button"
                onClick={() => onOpen(calf.id)}
                className="min-h-target rounded-density text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
              >
                {words}
                {calf.tagNumber === undefined ? (
                  <>
                    {" · "}
                    <span className="text-action underline underline-offset-2">Put in its tag</span>
                  </>
                ) : null}
              </button>
            ) : (
              words
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A calf at side, put in at the trailer (Eli, 2026-12-02): whose it is, bull
 * or heifer and its color. A tag and birthday if they are known now, or later.
 */
function CalfSheet({
  owner,
  dams,
  damId,
  calf,
  contacts,
  onSave,
  onRemove,
  onClose,
}: {
  owner: string;
  contacts: GroupApi["contacts"];
  dams: readonly Animal[];
  damId: Ulid | undefined;
  calf: Animal | undefined;
  onSave: (damId: Ulid, calf: CalfAtSide) => Promise<void>;
  onRemove: ((damId: Ulid) => Promise<void>) | undefined;
  onClose: () => void;
}) {
  const formId = useId();
  const confirm = useConfirmDelete();
  const [dam, setDam] = useState<string>(damId ?? "");
  const [sex, setSex] = useState<"male" | "female">(calf?.sex === "male" ? "male" : "female");
  const [color, setColor] = useState(calf?.color ?? "");
  const [tag, setTag] = useState(calf?.tagNumber ?? "");
  const [tagColor, setTagColor] = useState<TagColor | undefined>(calf?.tagColor);
  const [marks, setMarks] = useState(calf?.marks ?? "");
  const [born, setBorn] = useState(calf?.dob === undefined ? "" : toDateInput(calf.dob));
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const mother = dams.find((cow) => cow.id === dam);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    const problems: Record<string, string | undefined> = {};
    if (dam === "") problems.dam = "Pick the cow it is with.";
    if (color.trim() === "") problems.color = "Give its color.";
    const bornOn = born === "" ? undefined : fromDateInput(born);
    if (bornOn !== undefined && bornOn > new Date()) problems.born = "That day hasn't come yet.";
    if (Object.values(problems).some((problem) => problem !== undefined)) {
      setErrors(problems);
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      await onSave(dam as Ulid, {
        sex,
        color: color.trim(),
        tagNumber: tag.trim() === "" ? undefined : tag.trim(),
        tagColor: tag.trim() === "" ? undefined : tagColor,
        marks: marks.trim() === "" ? undefined : marks.trim(),
        born: bornOn,
      });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function remove() {
    if (onRemove === undefined || dam === "") return;
    const ok = await confirm({
      tier: "standard",
      recordName: calf?.tagNumber ?? "This calf",
      entity: "calf",
      dependents: [],
    });
    if (!ok) return;
    setBusy(true);
    try {
      await onRemove(dam as Ulid);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={calf === undefined ? "Calf at side" : "Her calf"}
      description={`${owner}'s, with ${mother === undefined ? "its mother" : ownerCowLabel(mother, contacts, { headed: true })}. It is here while she is, goes home with her, and counts as one head with her.`}
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            {calf === undefined ? "Add the calf" : "Save"}
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          {onRemove === undefined ? null : (
            <Button variant="ghost" disabled={busy} onClick={() => void remove()}>
              Not her calf
            </Button>
          )}
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        {calf === undefined && (damId === undefined || dams.length > 1) ? (
          <Select
            label="With which cow"
            value={dam}
            onChange={(event) => {
              setDam(event.target.value);
              setErrors({});
            }}
            options={[
              { value: "", label: "Pick her" },
              ...dams.map((cow) => ({
                value: cow.id,
                label: ownerCowLabel(cow, contacts, { headed: true }),
              })),
            ]}
            {...(errors.dam === undefined ? {} : { error: errors.dam })}
          />
        ) : null}
        <Select
          label="Bull or heifer calf"
          value={sex}
          onChange={(event) => setSex(event.target.value === "male" ? "male" : "female")}
          options={[
            { value: "female", label: "Heifer" },
            { value: "male", label: "Bull" },
          ]}
        />
        <TextInput
          label="Color"
          value={color}
          onChange={(event) => {
            setColor(event.target.value);
            setErrors({});
          }}
          required
          autoFocus={calf === undefined}
          {...(errors.color === undefined ? {} : { error: errors.color })}
        />
        <TextInput
          label="Tag"
          hint="Leave it blank if it has none yet. Put it in later from their card."
          value={tag}
          onChange={(event) => setTag(event.target.value)}
          autoFocus={calf !== undefined && calf.tagNumber === undefined}
        />
        {tag.trim() === "" ? null : (
          <TagColorPicker label="Tag color" value={tagColor} onChange={setTagColor} />
        )}
        <TextInput
          label="Born"
          hint="If the owner knows."
          type="date"
          value={born}
          onChange={(event) => setBorn(event.target.value)}
          {...(errors.born === undefined ? {} : { error: errors.born })}
        />
        <TextInput
          label="Marks"
          hint="A brand, a white face, anything that tells it apart."
          value={marks}
          onChange={(event) => setMarks(event.target.value)}
        />
      </form>
    </Modal>
  );
}

const TIME_WORDS: Readonly<Record<TimeOfDay, string>> = {
  morning: "Morning",
  midday: "Midday",
  evening: "Evening",
  night: "Night",
};

/** The client cattle, fed in the pasture at five pounds a head a day. */
function Feeding({ api }: { api: GroupApi }) {
  const { show } = useToast();
  const pastures = api.zones.filter((zone) => zone.type === "pasture");
  const [chosenZone, setZoneId] = useState("");
  const [chosenFeed, setFeedTypeId] = useState("");
  // The lists arrive after the first render, so the first of each is the
  // choice until someone picks.
  const zoneId = chosenZone || (pastures[0]?.id ?? "");
  const feedTypeId = chosenFeed || (api.feeds[0]?.id ?? "");
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>("morning");
  const [busy, setBusy] = useState(false);
  // Only cows on the place are fed here: not those still expected, nor
  // those bred at their own farm.
  const head = new Set(
    api.drops
      .filter((drop) => drop.pickedUpOn === undefined && drop.service !== "on_site")
      .flatMap((drop) => cowsStillHere(drop))
      .filter((id) => {
        const animal = api.animals.find((candidate) => candidate.id === id);
        return animal?.status === "boarding" || animal?.status === "active";
      }),
  ).size;

  if (api.plan !== undefined) {
    const line = api.plan.lines[0];
    const zone = api.zones.find((candidate) => candidate.id === api.plan?.placeZoneId);
    const feed = api.feeds.find((candidate) => candidate.id === line?.feedTypeId);
    return (
      <Section
        title="Feeding"
        description="On the chore list as a feeding. Tick it there when they are fed."
      >
        <p className="text-density">
          {api.plan.animalIds.length} head · {LBS_PER_HEAD} lb a head of {feed?.name ?? "feed"} ·{" "}
          {zone?.name ?? "pasture"} ·{" "}
          {line === undefined ? "" : TIME_WORDS[line.timeOfDay].toLowerCase()}
        </p>
      </Section>
    );
  }

  async function start() {
    if (zoneId === "" || feedTypeId === "") return;
    setBusy(true);
    try {
      const result = await api.startFeeding({
        zoneId: zoneId as Ulid,
        feedTypeId: feedTypeId as Ulid,
        timeOfDay,
      });
      if (result === undefined) return;
      show(
        result.ok
          ? { message: "Feeding added to the chores", tone: "success" }
          : { message: "Could not start the feeding", tone: "danger" },
      );
    } catch {
      show({ message: "Could not start the feeding", tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      title="Feeding"
      description={`The owners' cattle, ${LBS_PER_HEAD} lb a head a day, out in the pasture. It shows up as a feeding on the chore list.`}
    >
      {head === 0 ? (
        <p className="text-muted">Add some cattle first.</p>
      ) : (
        <div className="flex flex-col gap-density">
          <div className="grid grid-cols-1 gap-density sm:grid-cols-3">
            <Select
              label="Pasture"
              value={zoneId}
              onChange={(event) => setZoneId(event.target.value)}
              options={pastures.map((zone) => ({ value: zone.id, label: zone.name }))}
            />
            <Select
              label="Feed"
              value={feedTypeId}
              onChange={(event) => setFeedTypeId(event.target.value)}
              options={api.feeds.map((feed) => ({ value: feed.id, label: feed.name }))}
            />
            <Select
              label="When"
              value={timeOfDay}
              onChange={(event) => setTimeOfDay(event.target.value as TimeOfDay)}
              options={TIMES_OF_DAY.map((time) => ({ value: time, label: TIME_WORDS[time] }))}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              busy={busy}
              disabled={zoneId === "" || feedTypeId === ""}
              why={zoneId === "" ? "Pick where to feed them" : "Pick a feed"}
              onClick={() => void start()}
            >
              Feed {head} head, {head * LBS_PER_HEAD} lb a day
            </Button>
            {zoneId === "" || feedTypeId === "" ? (
              <span className="text-sm text-muted">
                Choose where they graze and what they are fed first.
              </span>
            ) : null}
          </div>
        </div>
      )}
    </Section>
  );
}

/** Change when an owner drops off and picks up, or the breeding day at their farm. */
function EditDropDates({
  api,
  drop,
  onSite,
  onDone,
}: {
  api: GroupApi;
  drop: GroupDropOff;
  onSite: boolean;
  onDone: () => void;
}) {
  const formId = useId();
  const { show } = useToast();
  const [dropped, setDropped] = useState(toDateInput(drop.droppedOffOn));
  const [breeding, setBreeding] = useState(toDateInput(drop.breedingOn ?? drop.droppedOffOn));
  const [pickUp, setPickUp] = useState(
    drop.pickUpOn === undefined ? "" : toDateInput(drop.pickUpOn),
  );
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    const patch: Partial<GroupDropOff> = onSite
      ? { breedingOn: fromDateInput(breeding), droppedOffOn: fromDateInput(breeding) }
      : {
          droppedOffOn: fromDateInput(dropped),
          pickUpOn: pickUp === "" ? undefined : fromDateInput(pickUp),
        };
    if (patch.droppedOffOn === undefined) return;
    if (patch.pickUpOn !== undefined && patch.pickUpOn.getTime() < patch.droppedOffOn.getTime()) {
      show({ message: "Pick-up can't be before the drop-off", tone: "danger" });
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      const result = await api.updateDropOff(drop.id, patch);
      if (!result.ok) {
        show({ message: "Could not save the dates", tone: "danger" });
        return;
      }
      show({ message: "Dates saved", tone: "success" });
      onDone();
    } catch {
      show({
        message: "Could not save the dates. Check the signal and try again.",
        tone: "danger",
      });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Edit dates"
      onClose={onDone}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            Save
          </Button>
          <Button onClick={onDone}>Cancel</Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        {onSite ? (
          <TextInput
            label="Breeding day"
            type="date"
            value={breeding}
            onChange={(e) => setBreeding(e.target.value)}
            required
          />
        ) : (
          <>
            <TextInput
              label="Dropping off"
              type="date"
              value={dropped}
              onChange={(e) => setDropped(e.target.value)}
              required
            />
            <TextInput
              label="Pick up"
              type="date"
              value={pickUp}
              onChange={(e) => setPickUp(e.target.value)}
            />
          </>
        )}
      </form>
    </Modal>
  );
}
