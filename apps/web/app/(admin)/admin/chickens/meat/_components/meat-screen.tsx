"use client";

import { useState } from "react";

import {
  Button,
  EmptyState,
  PageBody,
  PageHeader,
  Section,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import type { Contact, CrudError, Ulid } from "@galaxy-farm/core";
import { batchStage, meatBatchSchema, type MeatBatch } from "@galaxy-farm/module-poultry";

import {
  BLANK_BATCH,
  BatchEditor,
  draftOf,
  fieldsOf,
  type BatchDraft,
} from "@/app/(admin)/admin/chickens/meat/_components/batch-editor";
import { AddAction, LandRow, RowList } from "@/app/(admin)/admin/pastures/_components/land-kit";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import { batchChip, batchFacts, batchLine } from "@/lib/meat-batch";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Meat birds (POULTRY-R15, R16, R17; `/admin/chickens/meat`).
 *
 * A batch is a run with a start and a booked end, so the screen is two short
 * lists: what is planned or growing now, and what is finished. A finished
 * batch's row carries the numbers it was raised for, the yield and what a
 * bird cost, so they are read without opening anything.
 *
 * The owner, 2026-12-10: a batch in this phase, and assume a processor. So
 * this records the processor and what came back, and has no on-farm
 * processing rules.
 */

/** The latest first, by the day that says the most about a batch. */
function byDay(left: MeatBatch, right: MeatBatch): number {
  const day = (batch: MeatBatch) =>
    (batch.processOn ?? batch.arrivedOn ?? batch.orderedOn ?? batch.createdAt).getTime();
  return day(right) - day(left);
}

export function MeatScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const query = { propertyId };
  const { records: batches, loading } = useRecords<MeatBatch>("meatBatches", query);
  // Only for the processor's name, on the rows and in the form.
  const { records: contacts, loading: contactsLoading } = useRecords<Contact>("contacts", query);

  const api = useMutations<MeatBatch>(
    "meatBatches",
    "meatBatches",
    meatBatchSchema,
    propertyId,
    actorId,
  );
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();

  /** The open form: a batch being edited, or "new". */
  const [open, setOpen] = useState<MeatBatch | "new" | undefined>();
  const editing = open === "new" ? undefined : open;

  const now = new Date();
  const sorted = [...batches].sort(byDay);
  const finished = sorted.filter((batch) => batchStage(batch, now) === "finished");
  // What needs doing soonest leads: the soonest day first among the open ones.
  const current = sorted.filter((batch) => batchStage(batch, now) !== "finished").reverse();

  /**
   * Saves the form. Hands back why it was refused, so the form can say it.
   *
   * An edit sends only what was changed in the form. The form holds the batch
   * as it was when it opened, so sending every field would put back a count
   * or a weight somebody entered on another device in the meantime.
   */
  async function save(draft: BatchDraft): Promise<CrudError | undefined> {
    const fields = fieldsOf(draft);
    let result;
    if (editing === undefined) {
      result = await api.create(fields as never);
    } else {
      const opened = draftOf(editing);
      const changed = Object.fromEntries(
        Object.entries(fields).filter(
          ([key]) => draft[key as keyof BatchDraft] !== opened[key as keyof BatchDraft],
        ),
      );
      result =
        Object.keys(changed).length === 0
          ? ({ ok: true } as const)
          : await api.update(editing.id, changed as Partial<MeatBatch>);
    }

    if (!result.ok) return result.error;
    show({
      message: editing === undefined ? `${fields.name} started` : `${fields.name} saved`,
      tone: "success",
    });
    setOpen(undefined);
    return undefined;
  }

  /**
   * Delete a batch. Standard tier: nothing points at one. Said plainly that it
   * is for a batch entered by mistake, because a finished batch is the record
   * of what the birds weighed and cost. The form stays open behind the
   * question, so backing out keeps what was typed.
   */
  async function remove(batch: MeatBatch) {
    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: batch.name,
      entity: "batch of meat birds",
      dependents: [],
      consequence:
        "Nothing else points at it. Its counts, weights and costs go with it, so keep a finished batch and delete only one entered by mistake.",
      action: "Delete",
    });
    if (!confirmed) return;

    setOpen(undefined);
    const result = await api.remove(batch.id, "Meat-bird batch removed");
    if (!result.ok) {
      show({ message: "Could not delete that batch", tone: "danger" });
      return;
    }
    show({
      message: `${batch.name} deleted`,
      action: { label: "Undo", onAct: () => void api.restoreRecord(batch.id) },
    });
  }

  // The processor is the place the birds go, so the row names it.
  const processorName = new Map<string, string>(
    contacts.map((contact) => [contact.id, contact.name]),
  );

  const rows = (list: readonly MeatBatch[], quiet: boolean) =>
    list.map((batch) => (
      <LandRow
        key={batch.id}
        title={batch.name}
        line={batchLine(batch, now, processorName.get(batch.processorId ?? ""))}
        chip={batchChip(batch, now)}
        quiet={quiet}
        openLabel={`Edit ${batch.name}`}
        onOpen={() => setOpen(batch)}
      />
    ));

  const facts = batchFacts(batches, now);

  return (
    <PageBody>
      <PageHeader
        eyebrow="Chickens"
        title="Meat birds"
        {...(facts === "" ? {} : { subtitle: facts })}
      />

      {loading ? (
        <RecordsWait label="Loading the batches…" />
      ) : batches.length === 0 ? (
        <EmptyState
          title="No batch of meat birds yet"
          detail="Start one when the processor is booked or the chicks are ordered. It keeps the days, the counts and the weights, and works out the yield and what a bird cost."
          action={
            <Button variant="primary" onClick={() => setOpen("new")}>
              Start the first batch
            </Button>
          }
        />
      ) : (
        <>
          <div className="flex items-center justify-end">
            <AddAction label="Start a batch" onClick={() => setOpen("new")} />
          </div>

          {current.length === 0 ? null : (
            <Section title="Now">
              <RowList label="Batches not finished">{rows(current, false)}</RowList>
            </Section>
          )}

          {finished.length === 0 ? null : (
            <Section title="Finished">
              <RowList label="Finished batches">{rows(finished, true)}</RowList>
            </Section>
          )}
        </>
      )}

      {open === undefined ? null : (
        <BatchEditor
          key={editing?.id ?? "new"}
          editing={editing}
          initial={editing === undefined ? BLANK_BATCH : draftOf(editing)}
          contacts={contacts}
          contactsLoading={contactsLoading}
          onSave={save}
          onDelete={() => {
            if (editing !== undefined) void remove(editing);
          }}
          onClose={() => setOpen(undefined)}
        />
      )}
    </PageBody>
  );
}
