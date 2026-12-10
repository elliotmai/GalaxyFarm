"use client";

import Link from "next/link";
import { useState } from "react";

import { AnimalRow, Button, Modal, Select, StatusChip, useToast } from "@galaxy-farm/ui";
import type { Animal, Ulid } from "@galaxy-farm/core";

import { CalvingDetails } from "@/app/(admin)/admin/log/_components/calving-details";
import type { LogKind } from "@/app/(admin)/admin/log/_components/log-kinds";
import { CustomerDraftButtons } from "@/app/_components/customer-draft";
import { animalHref } from "@/lib/animal-slug";
import { calfBornDraft } from "@/lib/customer-draft";
import {
  groupCalvesByDam,
  weaningLine,
  type CalfFacts,
  type CalfFlag,
} from "@/lib/customer-calves";

/**
 * Calves here, by the cow that raised them (Eli): each calf's face, sex, age in
 * days, birth date, sire and dam, its weaning readiness, and what still needs
 * doing. "Calf born" records a calving for one of their cows through the
 * calving flow and offers the customer a note to send (never sent by the app).
 */

const FLAG_TEXT: Record<CalfFlag, string> = {
  not_yet_weaned: "Not weaned yet",
  needs_tag: "Needs a tag",
  needs_birth_weight: "Needs birth weight",
  sire_unknown: "Sire unknown",
};

const SEX_WORD: Record<Animal["sex"], string> = {
  male: "Bull",
  female: "Heifer",
  steer: "Steer",
  unknown: "Calf",
};

function dateWords(date: Date): string {
  return new Date(date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function ageWords(days: number | undefined): string {
  if (days === undefined) return "age not on file";
  return `${days} ${days === 1 ? "day" : "days"} old`;
}

function CalfRow({ calf, href }: { readonly calf: CalfFacts; readonly href?: string | undefined }) {
  const sub = [
    SEX_WORD[calf.sex],
    ageWords(calf.ageDays),
    calf.bornOn === undefined ? undefined : `born ${dateWords(calf.bornOn)}`,
    `sire ${calf.sire ?? "unknown"}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const body = (
    <>
      <AnimalRow
        face={{
          name: calf.label,
          tag: calf.tag === undefined ? undefined : { number: calf.tag },
          size: "md",
        }}
        title={calf.label}
        sub={sub}
      />
      <div className="flex flex-wrap gap-1.5 pl-[4.5rem] text-sm">
        <StatusChip
          kind={calf.here ? "done" : "neutral"}
          label={calf.here ? `Here now, with ${calf.damLabel ?? "her dam"}` : "At home"}
        />
        <span className="font-semibold text-ink">{weaningLine(calf)}</span>
        {calf.flags
          .filter((flag) => flag !== "sire_unknown")
          .map((flag) => (
            <span
              key={flag}
              className="rounded-md bg-danger/10 px-2 py-0.5 font-semibold text-danger"
            >
              {FLAG_TEXT[flag]}
            </span>
          ))}
      </div>
    </>
  );
  return (
    <li className="flex flex-col gap-2 px-density py-3">
      {href === undefined ? (
        body
      ) : (
        <Link href={href} className="flex flex-col gap-2 hover:underline-offset-2">
          {body}
        </Link>
      )}
    </li>
  );
}

export function CalvesHere({
  calves,
  animals,
  label,
  customerName,
  email,
  propertyId,
  actorId,
  cows,
}: {
  readonly calves: readonly CalfFacts[];
  /** Every animal on the farm, for the links and the dam's name. */
  readonly animals: readonly Animal[];
  readonly label: (animal: Animal) => string;
  readonly customerName: string;
  readonly email?: string | undefined;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  /** Their cows a calving can be recorded for. */
  readonly cows: readonly Animal[];
}) {
  const byId = new Map(animals.map((animal) => [animal.id, animal]));
  // "Calves here" lists the calves that are here, and only those; the rest are
  // under their own heading, so the count and the list cannot disagree.
  const here = calves.filter((calf) => calf.here);
  const home = calves.filter((calf) => !calf.here);

  if (here.length === 0) {
    // Nothing here: one line, and the calves at home folded away until asked for.
    return (
      <section aria-label="Calves here" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-density">
          <p className="text-ink">No calves here</p>
          {cows.length === 0 ? null : <span className="text-muted">·</span>}
          <CalfBornButton
            cows={cows}
            label={label}
            propertyId={propertyId}
            actorId={actorId}
            customerName={customerName}
            email={email}
          />
        </div>
        {home.length === 0 ? null : (
          <details className="group flex flex-col overflow-hidden rounded-density border border-rule bg-panel">
            <summary className="flex min-h-target cursor-pointer list-none items-center gap-2 px-density text-density font-semibold text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action [&::-webkit-details-marker]:hidden">
              <span>
                {home.length} {home.length === 1 ? "calf" : "calves"} at home
              </span>
              <span className="font-normal text-action group-open:hidden">· Show</span>
              <span className="hidden font-normal text-action group-open:inline">· Hide</span>
            </summary>
            <CalfGroups calves={home} byId={byId} />
          </details>
        )}
      </section>
    );
  }

  return (
    <section aria-labelledby="calves-here-heading" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="calves-here-heading" className="font-heading text-xl font-semibold text-ink">
          Calves here ({here.length})
        </h2>
        <CalfBornButton
          cows={cows}
          label={label}
          propertyId={propertyId}
          actorId={actorId}
          customerName={customerName}
          email={email}
        />
      </div>

      <CalfGroups calves={here} byId={byId} />

      {home.length === 0 ? null : (
        <>
          <h3 className="mt-2 font-heading text-lg font-semibold text-ink">
            At home ({home.length})
          </h3>
          <CalfGroups calves={home} byId={byId} />
        </>
      )}
    </section>
  );
}

/** Calves under the cow that raised them, one panel per cow. */
function CalfGroups({
  calves,
  byId,
}: {
  readonly calves: readonly CalfFacts[];
  readonly byId: ReadonlyMap<Ulid, Animal>;
}) {
  return (
    <>
      {groupCalvesByDam(calves).map((group) => {
        const dam = group.damId === undefined ? undefined : byId.get(group.damId);
        return (
          <div
            key={`${group.damId ?? "none"}-${calves[0]?.here ? "here" : "home"}`}
            className="flex flex-col overflow-hidden rounded-density border border-rule bg-panel"
          >
            <p className="border-b border-rule px-density py-2 text-sm font-semibold text-ink">
              {dam === undefined ? (
                group.damLabel
              ) : (
                <Link
                  href={animalHref(dam)}
                  className="inline-flex min-h-target items-center text-action underline-offset-2 hover:underline"
                >
                  With {group.damLabel}
                </Link>
              )}
            </p>
            <ul className="divide-y divide-rule">
              {group.calves.map((calf) => {
                const animal = byId.get(calf.id);
                return (
                  <CalfRow
                    key={calf.id}
                    calf={calf}
                    href={animal === undefined ? undefined : animalHref(animal)}
                  />
                );
              })}
            </ul>
          </div>
        );
      })}
    </>
  );
}

/**
 * "Calf born" for one of a customer's cows, from wherever the farm is looking
 * at her (the customer page, her own page, a pick-up sheet). Renders nothing
 * when there is no cow to record a calf for.
 */
export function CalfBornButton({
  cows,
  label,
  propertyId,
  actorId,
  customerName,
  email,
  preselect,
}: {
  readonly cows: readonly Animal[];
  readonly label: (animal: Animal) => string;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly customerName: string;
  readonly email?: string | undefined;
  /** The cow to start on, when the screen is about one cow. */
  readonly preselect?: Ulid | undefined;
}) {
  const [calving, setCalving] = useState(false);
  if (cows.length === 0) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setCalving(true)}>
        Calf born
      </Button>
      {calving ? (
        <CalfBornModal
          cows={cows}
          label={label}
          propertyId={propertyId}
          actorId={actorId}
          customerName={customerName}
          email={email}
          preselect={preselect}
          onClose={() => setCalving(false)}
        />
      ) : null}
    </>
  );
}

/**
 * Choose the cow, record the calving, then offer the customer a note. Twins:
 * after one calf is recorded, "Another calf" opens the form again for the same
 * cow, and the note names every calf recorded.
 */
function CalfBornModal({
  cows,
  label,
  propertyId,
  actorId,
  customerName,
  email,
  preselect,
  onClose,
}: {
  readonly cows: readonly Animal[];
  readonly label: (animal: Animal) => string;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly customerName: string;
  readonly email?: string | undefined;
  readonly preselect?: Ulid | undefined;
  readonly onClose: () => void;
}) {
  const [damId, setDamId] = useState<Ulid>((preselect ?? cows[0]?.id) as Ulid);
  const [calves, setCalves] = useState<readonly Animal[]>([]);
  const [adding, setAdding] = useState(true);
  const { show } = useToast();
  const dam = cows.find((cow) => cow.id === damId) ?? cows[0];

  if (!adding && dam !== undefined) {
    const names = calves.map((calf) => calf.tagNumber ?? calf.color ?? "The calf");
    const first = calves[0];
    return (
      <Modal title="Calf born" onClose={onClose}>
        <div className="flex flex-col gap-3">
          <p className="text-density text-ink">
            {names.join(" and ")} {calves.length === 1 ? "is" : "are"} in the herd, with{" "}
            {label(dam)}. Here is a note for {customerName} to send, if you want to:
          </p>
          <CustomerDraftButtons
            email={email}
            draft={calfBornDraft({
              ownerName: customerName,
              damName: label(dam),
              bornOn: dateWords(first?.dob ?? new Date()),
              calfName:
                calves.length === 1
                  ? (first?.tagNumber ?? `${first?.color ?? "unnamed"}, no tag yet`)
                  : `${calves.length} calves`,
              sex:
                calves.length !== 1
                  ? undefined
                  : first?.sex === "male"
                    ? "bull"
                    : first?.sex === "female"
                      ? "heifer"
                      : undefined,
            })}
          />
          <Button variant="secondary" onClick={() => setAdding(true)}>
            Another calf (twin)
          </Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Calf born" onClose={onClose}>
      <div className="flex flex-col gap-density">
        {cows.length > 1 && calves.length === 0 ? (
          <Select
            label="Which cow calved"
            value={damId}
            onChange={(event) => setDamId(event.target.value as Ulid)}
            options={cows.map((cow) => ({ value: cow.id, label: label(cow) }))}
          />
        ) : null}
        {dam === undefined ? null : (
          <CalvingDetails
            key={`${dam.id}-${calves.length}`}
            propertyId={propertyId}
            actorId={actorId}
            kind={"calving" as LogKind}
            onKind={() => undefined}
            animals={[dam]}
            damLabel={label(dam)}
            customerCalf
            onSaved={() => undefined}
            onCalved={(calf) => {
              setCalves((done) => [...done, calf]);
              setAdding(false);
              show({ message: `Calf recorded for ${label(dam)}`, tone: "success" });
            }}
          />
        )}
      </div>
    </Modal>
  );
}
