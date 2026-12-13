"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";

import {
  AnimalRow,
  Button,
  EmptyState,
  Modal,
  SearchSelect,
  Section,
  Select,
  TextInput,
  faceOf,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import { encodeUlid, type Animal, type AnimalLabel, type Ulid } from "@galaxy-farm/core";
import {
  EMBRYO_FATES,
  MAX_FLUSH_EMBRYOS,
  calfIdsOf,
  embryoLabel,
  embryoStandings,
  flushLine,
  flushRecordSchema,
  nextEmbryoNumber,
  numberedEmbryos,
  sharedEmbryoLabel,
  type BreedingRecord,
  type CalvingRecord,
  type EmbryoFate,
  type FlushEmbryo,
  type FlushRecord,
  type SexVerdict,
} from "@galaxy-farm/module-cattle";

import { animalHref } from "@/lib/animal-slug";
import { fromDateInput, toDateInput, todayInput } from "@/lib/date-input";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import {
  breedingSire,
  bullOptions,
  parseSire,
  sireDisplay,
  sireValueOf,
  type SireLookup,
} from "@/lib/sires";
import { humanizeValidationMessage } from "@/lib/validation-message";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Flushes (build step 2a): the donor, the day, the sire, and each embryo.
 *
 * A flush used to be a word in a breeding's notes. Here it is a record, so an
 * embryo can be picked when it is put in a cow, the calf's papers name the
 * donor, and the embryos still in the tank can be counted.
 *
 * An embryo in a cow on file is never typed here. The ET breeding names it,
 * and this screen reads that back, so there is one place to record it and
 * nothing to keep in step.
 */

function formatDate(value: Date | undefined): string {
  return value === undefined
    ? "—"
    : value.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

const LINK =
  "-my-3 inline-flex min-h-target min-w-target items-center py-3 font-medium text-ink underline decoration-edge underline-offset-4 hover:decoration-action";

/** Delete inside a sheet: plain red text, pushed away from Save. */
const DELETE_TEXT =
  "ml-auto inline-flex min-h-target items-center px-2 font-semibold text-danger underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

const FATE_LABELS: Readonly<Record<EmbryoFate, string>> = {
  frozen: "Frozen",
  transferred: "Put in a cow not on file",
  sold: "Sold",
  discarded: "Discarded",
};

/** What the free-text field under a fate is asking for. */
const WHERE_LABELS: Readonly<Partial<Record<EmbryoFate, string>>> = {
  frozen: "Tank and cane",
  transferred: "Whose cow",
  sold: "Sold to",
};

type Api = ReturnType<typeof useMutations<FlushRecord>>;

export function FlushLog({
  propertyId,
  actorId,
  animals,
  breedings,
  calvings,
  label,
  lookup,
  sexes,
  open,
  onOpen,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly animals: readonly Animal[];
  /** Every breeding, customers' cows included: an embryo in any cow is used. */
  readonly breedings: readonly BreedingRecord[];
  readonly calvings: readonly CalvingRecord[];
  readonly label: AnimalLabel;
  readonly lookup: SireLookup;
  readonly sexes: ReadonlyMap<Ulid, SexVerdict>;
  /** The flush whose panel is open, "new" for a blank one, or none. */
  readonly open: string | undefined;
  readonly onOpen: (flush: string | undefined) => void;
}) {
  const { records: flushes, loading } = useRecords<FlushRecord>("flushRecords", { propertyId });
  const api = useMutations<FlushRecord>(
    "flushRecords",
    "flushRecords",
    flushRecordSchema,
    propertyId,
    actorId,
  );

  const byId = useMemo(() => new Map(animals.map((animal) => [animal.id, animal])), [animals]);
  const sorted = useMemo(
    () => [...flushes].sort((left, right) => right.date.getTime() - left.date.getTime()),
    [flushes],
  );
  const editing = open === undefined || open === "new" ? undefined : byFlushId(flushes, open);

  return (
    <>
      <Section title="Every flush">
        {loading ? (
          <RecordsWait />
        ) : sorted.length === 0 ? (
          <EmptyState
            title="No flushes on file"
            detail="A flush keeps the donor, the sire and each embryo, so a calf out of one gets the right dam on its papers."
            action={
              <Button variant="primary" onClick={() => onOpen("new")}>
                Record a flush
              </Button>
            }
          />
        ) : (
          <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
            {sorted.map((flush) => {
              const donor = byId.get(flush.donorId);
              const name = donor === undefined ? "Unknown cow" : label(donor);
              const sire = sireDisplay(flush, lookup);
              const calves = embryoStandings(flush, breedings, calvings)
                .flatMap((standing) =>
                  standing.calving === undefined ? [] : calfIdsOf(standing.calving),
                )
                .map((id) => byId.get(id))
                .filter((calf): calf is Animal => calf !== undefined);
              return (
                <li key={flush.id} className="flex flex-col gap-1 px-density py-3">
                  <AnimalRow
                    face={{ ...faceOf(donor, name), size: "md" }}
                    title={
                      donor === undefined ? (
                        name
                      ) : (
                        <Link href={animalHref(donor)} className={LINK}>
                          {name}
                        </Link>
                      )
                    }
                    sub={[
                      `Flushed ${formatDate(flush.date)}`,
                      sire === undefined ? "sire not recorded" : `by ${sire}`,
                      flushLine(flush, breedings),
                    ].join(", ")}
                    action={
                      <Button
                        aria-label={`Open ${name}'s flush, ${formatDate(flush.date)}`}
                        onClick={() => onOpen(flush.id)}
                      >
                        Open
                      </Button>
                    }
                  />
                  {calves.length === 0 ? null : (
                    <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted">
                      <span>Calves out of it:</span>
                      {calves.map((calf) => (
                        <Link key={calf.id} href={animalHref(calf)} className={LINK}>
                          {label(calf)}
                        </Link>
                      ))}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {open === undefined || (open !== "new" && editing === undefined) ? null : (
        <FlushPanel
          key={open}
          flush={editing}
          api={api}
          animals={animals}
          breedings={breedings}
          calvings={calvings}
          label={label}
          lookup={lookup}
          sexes={sexes}
          onClose={() => onOpen(undefined)}
        />
      )}
    </>
  );
}

function byFlushId(flushes: readonly FlushRecord[], id: string): FlushRecord | undefined {
  return flushes.find((flush) => flush.id === id);
}

/** One embryo as the form holds it: every field a string a box can show. */
interface EmbryoDraft {
  readonly id: string;
  readonly code: string;
  readonly fate: EmbryoFate;
  readonly where: string;
}

const draftOf = (embryo: FlushEmbryo): EmbryoDraft => ({
  id: embryo.id,
  code: embryo.code ?? "",
  fate: embryo.fate,
  where: embryo.where ?? "",
});

function embryoOf(draft: EmbryoDraft): FlushEmbryo {
  const code = draft.code.trim();
  const where = draft.where.trim();
  return {
    id: draft.id,
    ...(code === "" ? {} : { code }),
    fate: draft.fate,
    // Nothing is asked about a discarded embryo, so nothing is kept.
    ...(where === "" || draft.fate === "discarded" ? {} : { where }),
  };
}

/**
 * One flush, in a side panel (a bottom sheet on a phone): record a new one, or
 * open one on file to say where its embryos have gone since.
 */
function FlushPanel({
  flush,
  api,
  animals,
  breedings,
  calvings,
  label,
  lookup,
  sexes,
  onClose,
}: {
  /** The flush on file, or none for a new one. */
  readonly flush: FlushRecord | undefined;
  readonly api: Api;
  readonly animals: readonly Animal[];
  readonly breedings: readonly BreedingRecord[];
  readonly calvings: readonly CalvingRecord[];
  readonly label: AnimalLabel;
  readonly lookup: SireLookup;
  readonly sexes: ReadonlyMap<Ulid, SexVerdict>;
  readonly onClose: () => void;
}) {
  const formId = useId();
  const { show } = useToast();
  const confirmDelete = useConfirmDelete();

  const [donorId, setDonorId] = useState<string>(flush?.donorId ?? "");
  const [date, setDate] = useState(() =>
    flush === undefined ? todayInput() : toDateInput(flush.date),
  );
  const [sire, setSire] = useState(() => (flush === undefined ? "" : sireValueOf(flush)));
  const [doneBy, setDoneBy] = useState(flush?.doneBy ?? "");
  const [unusable, setUnusable] = useState(
    flush?.unusable === undefined ? "" : String(flush.unusable),
  );
  const [notes, setNotes] = useState(flush?.notes ?? "");
  const [embryos, setEmbryos] = useState<readonly EmbryoDraft[]>(() =>
    (flush?.embryos ?? []).map(draftOf),
  );
  const [adding, setAdding] = useState("1");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const byId = useMemo(() => new Map(animals.map((animal) => [animal.id, animal])), [animals]);
  // Any female on file can be a donor: she may have been sold since.
  const donors = animals.filter((animal) => animal.species === "cattle" && animal.sex === "female");
  const sires = useMemo(() => bullOptions(lookup, sexes), [lookup, sexes]);

  // Where each embryo stands, read off the services as well as what is typed.
  const standings = embryoStandings({ embryos: embryos.map(embryoOf) }, breedings, calvings);
  const inCows = standings.filter((standing) => standing.service !== undefined);
  const donor = byId.get(donorId as Ulid);

  function change(id: string, changes: Partial<EmbryoDraft>) {
    setEmbryos((rows) => rows.map((row) => (row.id === id ? { ...row, ...changes } : row)));
  }

  function addEmbryos() {
    setError(undefined);
    const count = Number(adding);
    if (!Number.isInteger(count) || count < 1) {
      setError("Say how many embryos to add: 1 or more.");
      return;
    }
    if (embryos.length + count > MAX_FLUSH_EMBRYOS) {
      setError(`A flush holds ${MAX_FLUSH_EMBRYOS} embryos at most.`);
      return;
    }
    const stamp = Date.now();
    setEmbryos((rows) => {
      // Numbered here, and kept: a label that came from its place in the list
      // would change when an embryo before it is taken off.
      const first = nextEmbryoNumber(rows);
      return [
        ...rows,
        ...Array.from({ length: count }, (_, index) => ({
          id: encodeUlid(stamp + index),
          code: String(first + index),
          fate: "frozen" as const,
          where: "",
        })),
      ];
    });
    setAdding("1");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    // A busy button still submits its form: one flush, however often it is pressed.
    if (busy) return;
    setError(undefined);

    if (donorId === "") {
      setError("Choose the donor cow.");
      return;
    }
    const flushedOn = fromDateInput(date);
    if (flushedOn === undefined) {
      setError("Pick the day she was flushed.");
      return;
    }
    if (unusable !== "" && (!Number.isInteger(Number(unusable)) || Number(unusable) < 0)) {
      setError("Unusable is a whole number, 0 or more.");
      return;
    }

    // Every embryo is saved with a label, so one is never renamed by another
    // being taken off, and no two of a flush read alike.
    const labelled = numberedEmbryos(embryos);
    const shared = sharedEmbryoLabel(labelled);
    if (shared !== undefined) {
      setError(`Two embryos are labelled ${shared}. Give each its own label.`);
      return;
    }

    const choice = parseSire(sire);
    const named = choice === undefined ? {} : breedingSire(choice, lookup);
    const fields = {
      donorId: donorId as Ulid,
      date: flushedOn,
      // Each named, so a sire taken off an old flush is cleared, not kept.
      bullId: named.bullId,
      sireExternalId: named.sireExternalId,
      sireName: named.sireName,
      doneBy: doneBy.trim() === "" ? undefined : doneBy.trim(),
      unusable: unusable === "" ? undefined : Number(unusable),
      embryos: labelled.map(embryoOf),
      notes: notes.trim() === "" ? undefined : notes.trim(),
    };

    setBusy(true);
    try {
      const result =
        flush === undefined
          ? await api.create(fields as never)
          : await api.update(flush.id, fields as Partial<FlushRecord>);
      if (!result.ok) {
        setError(
          result.error.kind === "validation"
            ? humanizeValidationMessage(result.error.issues[0]?.message ?? "That is not valid")
            : "Could not save the flush",
        );
        return;
      }
      onClose();
      show({ message: flush === undefined ? "Flush recorded" : "Flush saved" });
    } finally {
      setBusy(false);
    }
  }

  async function removeFlush(record: FlushRecord) {
    const name = donor === undefined ? "this cow" : label(donor);
    const confirmed = await confirmDelete({
      tier: "elevated",
      recordName: `${name}, flushed ${formatDate(record.date)}`,
      entity: "flush",
      // Detached, not deleted: the breeding stays and keeps its donor and
      // sire, and stops knowing which flush the embryo came out of.
      dependents: inCows.map((standing) => {
        const cow = standing.service === undefined ? undefined : byId.get(standing.service.damId);
        return {
          entity: "Breeding",
          label: `${cow === undefined ? "A cow" : label(cow)}, ${formatDate(standing.service?.date)}`,
          effect: "detached" as const,
        };
      }),
      action: "Delete",
    });
    if (!confirmed) return;

    await api.remove(record.id, "Removed from the flush log");
    onClose();
    show({
      message: "Flush deleted",
      tone: "danger",
      action: { label: "Undo", onAct: () => void api.restoreRecord(record.id) },
    });
  }

  return (
    <Modal
      title={flush === undefined ? "Record a flush" : "Flush"}
      description={
        flush === undefined
          ? undefined
          : `${donor === undefined ? "Unknown cow" : label(donor)}, flushed ${formatDate(flush.date)}`
      }
      placement="side"
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            {flush === undefined ? "Record flush" : "Save flush"}
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          {flush === undefined ? null : (
            <button type="button" onClick={() => void removeFlush(flush)} className={DELETE_TEXT}>
              Delete
            </button>
          )}
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        <SearchSelect
          label="Donor cow"
          value={donorId}
          onChange={setDonorId}
          placeholder="Choose a cow"
          // Her name is on the breedings that used these embryos.
          disabled={inCows.length > 0}
          hint={
            inCows.length > 0
              ? "An embryo of this flush is in a cow, so the donor stays as she is."
              : undefined
          }
          options={donors.map((animal) => ({
            value: animal.id,
            label: label(animal),
            ...(animal.tagNumber === undefined ? {} : { detail: animal.tagNumber }),
          }))}
          required
        />
        <TextInput
          label="Date flushed"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          required
        />
        <SearchSelect
          label="Sire"
          hint="The bull she was bred to for this flush. Every embryo of it carries him."
          value={sire}
          onChange={setSire}
          placeholder="Choose or type a bull"
          options={sires}
          allowCustom={(typed) => `Use "${typed}", not on file`}
          clearLabel="Not recorded"
        />
        <TextInput
          label="Done by"
          hint="The vet or embryologist."
          value={doneBy}
          onChange={(event) => setDoneBy(event.target.value)}
        />

        <section className="flex flex-col gap-density" aria-labelledby={`${formId}-embryos`}>
          <div className="flex flex-col gap-1">
            <h3 id={`${formId}-embryos`} className="gf-label">
              Embryos
            </h3>
            <p className="text-sm text-muted">
              {flushLine({ embryos: embryos.map(embryoOf) }, breedings)}. One put in a cow on file
              is recorded as an ET breeding, and shows here once that is saved.
            </p>
          </div>

          {embryos.length === 0 ? null : (
            <ul className="flex flex-col gap-density">
              {standings.map((standing) => {
                const draft = embryos[standing.index];
                if (draft === undefined) return null;
                const name = embryoLabel(standing.embryo, standing.index);

                if (standing.service !== undefined) {
                  const cow = byId.get(standing.service.damId);
                  const calves =
                    standing.calving === undefined
                      ? []
                      : calfIdsOf(standing.calving)
                          .map((id) => byId.get(id))
                          .filter((calf): calf is Animal => calf !== undefined);
                  return (
                    <li
                      key={draft.id}
                      className="flex flex-col gap-1 rounded-density border border-rule bg-raised p-density"
                    >
                      <span className="font-semibold text-ink">{name}</span>
                      <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-ink">
                        <span>In</span>
                        {cow === undefined ? (
                          <span>a cow no longer on file</span>
                        ) : (
                          <Link href={animalHref(cow)} className={LINK}>
                            {label(cow)}
                          </Link>
                        )}
                        <span className="text-muted">
                          since {formatDate(standing.service.date)}
                        </span>
                      </p>
                      {standing.calving === undefined ? null : (
                        <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted">
                          <span>Calved {formatDate(standing.calving.date)}</span>
                          {calves.map((calf) => (
                            <Link key={calf.id} href={animalHref(calf)} className={LINK}>
                              {label(calf)}
                            </Link>
                          ))}
                        </p>
                      )}
                    </li>
                  );
                }

                const where = WHERE_LABELS[draft.fate];
                return (
                  <li key={draft.id}>
                    <fieldset className="flex flex-col gap-2 rounded-density border border-rule p-density">
                      <legend className="px-1 font-semibold text-ink">{name}</legend>
                      <div className="grid grid-cols-1 gap-density sm:grid-cols-2">
                        <TextInput
                          label="Label"
                          hint="Its number, or what is written on the straw."
                          value={draft.code}
                          onChange={(event) => change(draft.id, { code: event.target.value })}
                        />
                        <Select
                          label="Where it went"
                          value={draft.fate}
                          onChange={(event) =>
                            change(draft.id, { fate: event.target.value as EmbryoFate })
                          }
                          options={EMBRYO_FATES.map((fate) => ({
                            value: fate,
                            label: FATE_LABELS[fate],
                          }))}
                        />
                      </div>
                      {where === undefined ? null : (
                        <TextInput
                          label={where}
                          value={draft.where}
                          onChange={(event) => change(draft.id, { where: event.target.value })}
                        />
                      )}
                      <span>
                        <Button
                          variant="ghost"
                          aria-label={`Take ${name} off this flush`}
                          onClick={() =>
                            setEmbryos((rows) => rows.filter((row) => row.id !== draft.id))
                          }
                        >
                          Take off
                        </Button>
                      </span>
                    </fieldset>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="flex flex-wrap items-end gap-2">
            <TextInput
              label="How many to add"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={adding}
              onChange={(event) => setAdding(event.target.value)}
            />
            <Button onClick={addEmbryos}>Add embryos</Button>
          </div>
        </section>

        <TextInput
          label="Unusable"
          hint="Unfertilized or degenerate. Counted, not listed."
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          value={unusable}
          onChange={(event) => setUnusable(event.target.value)}
        />
        <TextInput label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />

        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
