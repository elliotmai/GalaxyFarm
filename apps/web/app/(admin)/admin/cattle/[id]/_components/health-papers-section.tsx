"use client";

import { useId, useState } from "react";

import {
  Button,
  Modal,
  PlusIcon,
  Section,
  Select,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import {
  animalSchema,
  CVI_DAYS,
  defaultExpiry,
  encodeUlid,
  PAPER_KINDS,
  PAPER_LABELS,
  PAPER_NOUNS,
  paperCovers,
  paperEnd,
  stateName,
  withoutPaper,
  withPaper,
  type Animal,
  type AnimalPaper,
  type PaperKind,
  type Ulid,
  type UsState,
} from "@galaxy-farm/core";

import { formatDay, fromDateInput, toDateInput, todayInput } from "@/lib/date-input";
import { useMutations } from "@/lib/local/mutations";
import { STATE_OPTIONS } from "@/lib/state-options";

/**
 * The papers she travels on (CATTLE-R9, CATTLE-R31, SHOW-R7, SHOW-R23): the
 * vet's health paper, a TB, brucellosis or trich test, an entry permit. Each
 * is a number, the day it was written, the day it runs out and who signed it.
 *
 * They are kept here, beside her official ID, and read from here: a show or a
 * sale in another state names the paper that covers it or says which one is
 * missing. Nothing on this section judges a trip; it is the record.
 */

const NUMBER_LABELS: Readonly<Record<PaperKind, string>> = {
  cvi: "Certificate number",
  tb_test: "Test or accession number",
  brucellosis_test: "Test or accession number",
  trich_test: "Test or accession number",
  permit: "Permit number",
};

const day = (value: Date) => formatDay(toDateInput(new Date(value)));

/** "Dated Dec 1, 2026, good through Dec 31, 2026", or "ran out" once it has. */
function datesLine(paper: AnimalPaper, today: Date): string {
  const end = paperEnd(paper);
  if (end === undefined) return `Dated ${day(paper.issuedOn)}`;
  const still = paperCovers(paper, today) || new Date(paper.issuedOn) > today;
  return `Dated ${day(paper.issuedOn)}, ${still ? "good through" : "ran out"} ${day(end)}`;
}

export function HealthPapersSection({
  animal,
  propertyId,
  actorId,
}: {
  readonly animal: Animal;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const animals = useMutations<Animal>("animals", "animals", animalSchema, propertyId, actorId);
  const { show } = useToast();
  const confirmDelete = useConfirmDelete();

  const onFile = animal.papers ?? [];
  const today = new Date();
  /** The paper in the panel: "new", one on file, or undefined while it is closed. */
  const [open, setOpen] = useState<"new" | AnimalPaper | undefined>();

  /** Undefined when saved; otherwise the refusal, and the field it is about. */
  async function save(
    paper: AnimalPaper,
  ): Promise<{ field?: string; message: string } | undefined> {
    // shortcut: the list is one synced field, so two devices adding a paper to
    // the same animal while one is offline keep only the later list (the
    // superseded list is kept in the sync change log); give papers their own store if more
    // than one person starts keeping them.
    const result = await animals.update(animal.id, {
      papers: withPaper(animal.papers, paper),
    } as Partial<Animal>);
    if (!result.ok) {
      if (result.error.kind !== "validation") return { message: "Could not save that." };
      const issue = result.error.issues[0];
      const field = issue?.path[issue.path.length - 1];
      return {
        message: issue?.message ?? "That is not valid.",
        ...(typeof field === "string" ? { field } : {}),
      };
    }
    show({ message: `${PAPER_LABELS[paper.kind]} saved`, tone: "success" });
    setOpen(undefined);
    return undefined;
  }

  async function takeOff(paper: AnimalPaper) {
    const confirmed = await confirmDelete({
      tier: "standard",
      action: "Take off",
      entity: PAPER_NOUNS[paper.kind],
      recordName: paper.number ?? `dated ${day(paper.issuedOn)}`,
      dependents: [],
      undoHint: "It comes off her record. To put it back, add it again.",
    });
    if (!confirmed) return;
    setOpen(undefined);
    const result = await animals.update(animal.id, {
      papers: withoutPaper(animal.papers, paper.id),
    } as Partial<Animal>);
    show(
      result.ok
        ? { message: `${PAPER_LABELS[paper.kind]} taken off`, tone: "success" }
        : { message: "Could not take that off", tone: "danger" },
    );
  }

  return (
    <Section
      title="Health papers"
      description={
        onFile.length === 0
          ? "The vet's health paper, tests and permits she travels on."
          : `${onFile.length} on file`
      }
      actions={
        <Button aria-haspopup="dialog" onClick={() => setOpen("new")}>
          <PlusIcon />
          Add a paper
        </Button>
      }
    >
      {onFile.length === 0 ? (
        <p className="text-sm text-muted">No health papers recorded.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
          {onFile.map((paper) => {
            const where = [
              paper.toState === undefined ? undefined : `For ${stateName(paper.toState)}`,
              paper.vet,
            ].filter((part) => part !== undefined);
            return (
              <li key={paper.id} className="flex items-center gap-2 py-2 pl-4 pr-1">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-semibold text-ink [overflow-wrap:anywhere]">
                    {PAPER_LABELS[paper.kind]}
                    {paper.number === undefined ? null : (
                      <>
                        {" "}
                        <span className="gf-numeric">{paper.number}</span>
                      </>
                    )}
                  </span>
                  <span className="text-sm text-muted">{datesLine(paper, today)}</span>
                  {where.length === 0 ? null : (
                    <span className="text-sm text-muted [overflow-wrap:anywhere]">
                      {where.join(", ")}
                    </span>
                  )}
                </span>
                <Button
                  variant="ghost"
                  aria-haspopup="dialog"
                  aria-label={`Edit ${PAPER_LABELS[paper.kind]}${paper.number === undefined ? "" : ` ${paper.number}`}, dated ${day(paper.issuedOn)}`}
                  onClick={() => setOpen(paper)}
                >
                  Edit
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {open === undefined ? null : (
        <PaperPanel
          key={open === "new" ? "new" : open.id}
          paper={open === "new" ? undefined : open}
          onClose={() => setOpen(undefined)}
          onSave={save}
          onTakeOff={takeOff}
        />
      )}
    </Section>
  );
}

function PaperPanel({
  paper,
  onClose,
  onSave,
  onTakeOff,
}: {
  readonly paper: AnimalPaper | undefined;
  readonly onClose: () => void;
  readonly onSave: (paper: AnimalPaper) => Promise<{ field?: string; message: string } | undefined>;
  readonly onTakeOff: (paper: AnimalPaper) => Promise<void>;
}) {
  const formId = useId();
  const [kind, setKind] = useState<PaperKind>(paper?.kind ?? "cvi");
  const [number, setNumber] = useState(paper?.number ?? "");
  const [issued, setIssued] = useState(
    paper === undefined ? todayInput() : toDateInput(paper.issuedOn),
  );
  // The day it runs out follows the day it was written until somebody types
  // one: a paper on file keeps the day that was saved with it.
  const [expires, setExpires] = useState<string | undefined>(
    paper === undefined ? undefined : toDateInput(paper.expiresOn),
  );
  const [vet, setVet] = useState(paper?.vet ?? "");
  const [toState, setToState] = useState<string>(paper?.toState ?? "");
  const [notes, setNotes] = useState(paper?.notes ?? "");
  const [refusal, setRefusal] = useState<{ field?: string; message: string } | undefined>();
  const [busy, setBusy] = useState(false);

  const issuedOn = fromDateInput(issued);
  const worked = issuedOn === undefined ? undefined : defaultExpiry(kind, issuedOn);
  const shownExpiry = expires ?? toDateInput(worked);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setRefusal(undefined);
    if (issuedOn === undefined) {
      setRefusal({ field: "issuedOn", message: "Pick the day it was written." });
      return;
    }
    const expiresOn = fromDateInput(shownExpiry);
    setBusy(true);
    try {
      setRefusal(
        await onSave({
          id: paper?.id ?? encodeUlid(Date.now()),
          kind,
          issuedOn,
          ...(number.trim() === "" ? {} : { number: number.trim() }),
          ...(expiresOn === undefined ? {} : { expiresOn }),
          ...(vet.trim() === "" ? {} : { vet: vet.trim() }),
          ...(toState === "" ? {} : { toState: toState as UsState }),
          ...(notes.trim() === "" ? {} : { notes: notes.trim() }),
        }),
      );
    } finally {
      setBusy(false);
    }
  }

  const errorOn = (field: string) => (refusal?.field === field ? refusal.message : undefined);
  const general =
    refusal !== undefined && !["number", "issuedOn", "expiresOn"].includes(refusal.field ?? "")
      ? refusal.message
      : undefined;

  return (
    <Modal
      placement="side"
      title={paper === undefined ? "Add a paper" : `Edit ${PAPER_NOUNS[paper.kind]}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" type="submit" form={formId} busy={busy}>
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          {paper === undefined ? null : (
            <Button variant="danger" className="ml-auto" onClick={() => void onTakeOff(paper)}>
              Take off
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
        {paper !== undefined ? null : (
          <Select
            label="Which"
            value={kind}
            onChange={(event) => setKind(event.target.value as PaperKind)}
            options={PAPER_KINDS.map((entry) => ({ value: entry, label: PAPER_LABELS[entry] }))}
          />
        )}
        <TextInput
          label={NUMBER_LABELS[kind]}
          hint={kind === "cvi" ? "As printed on the paper." : "As printed, if it has one."}
          value={number}
          maxLength={60}
          onChange={(event) => setNumber(event.target.value)}
          required={kind === "cvi"}
          error={errorOn("number")}
        />
        <TextInput
          label="Dated"
          hint={
            kind === "cvi" || kind === "permit"
              ? "The day it was written."
              : "The day the test was read."
          }
          type="date"
          value={issued}
          onChange={(event) => setIssued(event.target.value)}
          required
          error={errorOn("issuedOn")}
        />
        <TextInput
          label="Good through"
          hint={
            kind === "cvi"
              ? `${CVI_DAYS} days from the day it was written, unless the state or the show allows less.`
              : "The last day it counts. Blank if the paper names no end."
          }
          type="date"
          value={shownExpiry}
          onChange={(event) => setExpires(event.target.value)}
          error={errorOn("expiresOn")}
        />
        <TextInput
          label="Vet"
          hint="Who signed it."
          value={vet}
          maxLength={120}
          onChange={(event) => setVet(event.target.value)}
        />
        <Select
          label="Written for"
          hint="The state she is going to. Any state if the paper names none."
          value={toState}
          onChange={(event) => setToState(event.target.value)}
          placeholder="Any state"
          placeholderChoosable
          options={STATE_OPTIONS}
        />
        <TextInput
          label="Notes"
          value={notes}
          maxLength={500}
          onChange={(event) => setNotes(event.target.value)}
        />
        {general === undefined ? null : (
          <p role="alert" className="text-sm font-semibold text-danger">
            {general}
          </p>
        )}
      </form>
    </Modal>
  );
}
