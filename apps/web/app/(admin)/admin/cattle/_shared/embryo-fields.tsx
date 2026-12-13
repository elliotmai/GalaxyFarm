"use client";

import { useMemo, useRef, useState } from "react";

import { SearchSelect, Select } from "@galaxy-farm/ui";
import type { Animal, AnimalLabel, Ulid } from "@galaxy-farm/core";
import {
  embryoLabel,
  embryosInStore,
  flushOfEmbryo,
  type BreedingRecord,
  type FlushRecord,
} from "@galaxy-farm/module-cattle";

import { useRecords } from "@/lib/local/use-records";
import { sireValueOf } from "@/lib/sires";

/**
 * Whose embryo it is, for an embryo transfer (build step 2a).
 *
 * The breeding log and the Log both record an ET service, and both ask the
 * same two things: the donor cow, and which of her frozen embryos went in.
 * The donor is what puts the right dam on the calf's papers. The embryo is
 * what takes it out of the tank on its flush.
 */

function formatDate(value: Date): string {
  return value.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

export interface EmbryoPick {
  readonly donorId: string;
  readonly embryoId: string;
  readonly setDonor: (id: string) => void;
  /** Picks the embryo; answers the sire its flush names, in the picker's encoding. */
  readonly setEmbryo: (id: string) => string;
  /** The donor's frozen embryos that are in no cow yet. */
  readonly store: ReturnType<typeof embryosInStore<FlushRecord>>;
  /** What the breeding record keeps. Empty when no donor is named. */
  readonly fields: () => Partial<BreedingRecord>;
  /**
   * The sire a pick put in the form. Kept here, beside the pick, so it is
   * still known after the fields are hidden by a change of method and shown
   * again.
   */
  readonly filled: { current: string | undefined };
}

export function useEmbryoPick(propertyId: Ulid): EmbryoPick {
  const { records: flushes } = useRecords<FlushRecord>("flushRecords", { propertyId });
  // Every breeding, customers' cows included: an embryo in any cow is used.
  const { records: breedings } = useRecords<BreedingRecord>("breedingRecords", { propertyId });
  const [donorId, setDonorId] = useState("");
  const [embryoId, setEmbryoId] = useState("");
  const filled = useRef<string | undefined>(undefined);

  const store = useMemo(
    () => (donorId === "" ? [] : embryosInStore(flushes, breedings, donorId as Ulid)),
    [flushes, breedings, donorId],
  );

  return {
    donorId,
    embryoId,
    store,
    filled,
    setDonor: (id) => {
      setDonorId(id);
      // Another cow's embryo does not follow the donor.
      setEmbryoId("");
    },
    setEmbryo: (id) => {
      setEmbryoId(id);
      const flush = id === "" ? undefined : flushOfEmbryo(flushes, id);
      return flush === undefined ? "" : sireValueOf(flush);
    },
    fields: () => {
      if (donorId === "") return {};
      const picked = store.find((entry) => entry.embryo.id === embryoId);
      const code = picked?.embryo.code?.trim();
      return {
        embryoDonorId: donorId as Ulid,
        ...(picked === undefined ? {} : { embryoId: picked.embryo.id }),
        ...(code === undefined || code === "" ? {} : { embryoCode: code }),
      };
    },
  };
}

export function EmbryoFields({
  pick,
  donors,
  label,
  single = true,
  sire,
  onSire,
}: {
  readonly pick: EmbryoPick;
  /** The cows a donor can be picked from: every female on file. */
  readonly donors: readonly Animal[];
  readonly label: AnimalLabel;
  /** One cow is being bred. An embryo goes in one cow, so several get no pick. */
  readonly single?: boolean | undefined;
  /** The form's sire as it stands, so one this filled in can be taken back out. */
  readonly sire?: string | undefined;
  /** Told the sire the embryo's flush names, so the form's sire follows it. */
  readonly onSire?: ((value: string) => void) | undefined;
}) {
  // The sire this put in the form. Another embryo, or another donor, takes it
  // back out: one flush's bull must not be saved on another flush's embryo. A
  // sire somebody picked themselves is left alone.
  const filled = pick.filled;
  function follow(next: string) {
    if (next !== "") {
      filled.current = next;
      onSire?.(next);
      return;
    }
    if (filled.current !== undefined && sire === filled.current) onSire?.("");
    filled.current = undefined;
  }

  return (
    <>
      <SearchSelect
        label="Donor cow"
        hint="The cow the embryo came from. The calf's papers name her as its dam."
        value={pick.donorId}
        onChange={(id) => {
          pick.setDonor(id);
          follow("");
        }}
        placeholder="Choose the donor"
        clearLabel="Not recorded"
        options={donors.map((animal) => ({
          value: animal.id,
          label: label(animal),
          ...(animal.tagNumber === undefined ? {} : { detail: animal.tagNumber }),
        }))}
      />
      {pick.donorId === "" || !single ? null : pick.store.length === 0 ? (
        <p className="-mt-2 text-sm text-muted">
          No frozen embryo of hers is on file. Record her flush under Flushes to pick one.
        </p>
      ) : (
        <Select
          label="Embryo"
          hint="Picking one takes it out of the tank on its flush."
          value={pick.embryoId}
          onChange={(event) => follow(pick.setEmbryo(event.target.value))}
          options={[
            { value: "", label: "Not one on file" },
            ...pick.store.map(({ flush, embryo, index }) => ({
              value: embryo.id,
              label: `${embryoLabel(embryo, index)}, flushed ${formatDate(flush.date)}`,
            })),
          ]}
        />
      )}
    </>
  );
}
