"use client";

import Link from "next/link";
import { useMemo } from "react";

import {
  displayNameOr,
  type Animal,
  type Contact,
  type OwnerNames,
  type Ulid,
} from "@galaxy-farm/core";
import {
  CATTLE_CLASS_SINGULAR,
  cattleClass,
  comparePapers,
  dateLabelUtc,
  damsThatHaveCalved,
  papersCsv,
  papersRecord,
  type BreedingRecord,
  type CalvingRecord,
  type CattleProfile,
  type ExternalAnimal,
  type PapersRecord,
  type PapersSortKey,
  birthOf,
  calfIdsOf,
} from "@galaxy-farm/module-cattle";
import { Button, useHashTab } from "@galaxy-farm/ui";

import { ownerNamesById } from "@/lib/cattle-names";
import { animalHref } from "@/lib/animal-slug";
import { useRecords } from "@/lib/local/use-records";

/**
 * The herd as the old Cow Info sheet laid it out: one row per animal, every
 * paper column, sortable, and exported as CSV. Desktop only; the list is the
 * phone view. Customer cattle appear with the same columns and their owner.
 */

const COLUMNS: readonly { readonly key: PapersSortKey; readonly label: string }[] = [
  { key: "herdId", label: "Herd ID" },
  { key: "registeredName", label: "Registered name" },
  { key: "amaa", label: "AMAA #" },
  { key: "aca", label: "ACA #" },
  { key: "sire", label: "Sire" },
  { key: "dam", label: "Dam" },
  { key: "embryo", label: "Embryo" },
  { key: "embryoTransferOn", label: "Transfer" },
  { key: "breed", label: "Breed %" },
  { key: "dob", label: "DOB" },
  { key: "birthWeightLb", label: "BW" },
  { key: "color", label: "Color" },
  { key: "sex", label: "Sex" },
  { key: "horns", label: "H/S/P" },
  { key: "owner", label: "Owner" },
  { key: "comments", label: "Comments" },
];

/** A YYYY-MM-DD cell as the page reads it, "Dec 7, 2026"; the CSV keeps the ISO date. */
function isoLabel(iso: string): string {
  if (iso === "") return "";
  return dateLabelUtc(new Date(`${iso}T00:00:00Z`)) ?? "";
}

function ownerText(names: OwnerNames | undefined): string {
  return [names?.first, names?.last]
    .filter((part): part is string => part !== undefined && part.trim() !== "")
    .join(" ");
}

export function PapersTable({
  propertyId,
  animals,
  asOf,
}: {
  readonly propertyId: Ulid;
  /** The herd as the list shows it right now: side, search and filters applied. */
  readonly animals: readonly Animal[];
  readonly asOf: Date;
}) {
  const { records: everyone } = useRecords<Animal>("animals", { propertyId });
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", { propertyId });
  const { records: outsiders } = useRecords<ExternalAnimal>("externalAnimals", { propertyId });
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", { propertyId });
  const { records: breedings } = useRecords<BreedingRecord>("breedingRecords", { propertyId });
  const { records: contacts } = useRecords<Contact>("contacts", { propertyId });
  const owners = useMemo(() => ownerNamesById(contacts), [contacts]);
  // The sort lives in the hash as `sort` and `dir`; the defaults write nothing.
  const [sortKey, setSortKey] = useHashTab<PapersSortKey>(
    "sort",
    COLUMNS.map((column) => column.key),
    "herdId",
  );
  const [direction, setDirection] = useHashTab<"asc" | "desc">("dir", ["asc", "desc"], "asc");

  const rows: PapersRecord[] = useMemo(() => {
    const calved = damsThatHaveCalved(calvings, breedings);
    // Each calf to the calving that made it: both, for twins.
    const calfOf = new Map(
      calvings.flatMap((entry) => calfIdsOf(entry).map((calfId) => [calfId, entry] as const)),
    );
    const profileOf = new Map(profiles.map((profile) => [profile.animalId, profile] as const));
    const parentLabel = (ref: CattleProfile["sire"]): string | undefined => {
      if (ref === undefined) return undefined;
      if (ref.kind === "animal") {
        const parent = everyone.find((entry) => entry.id === ref.id);
        return parent === undefined ? undefined : displayNameOr(parent, "Unnamed");
      }
      const outside = outsiders.find((entry) => entry.id === ref.id);
      if (outside === undefined) return undefined;
      return outside.regNumber === undefined
        ? outside.name
        : `${outside.name} ${outside.regNumber}`;
    };
    return animals.map((animal) => {
      const profile = profileOf.get(animal.id);
      const kind = cattleClass(animal, asOf, { hasCalved: calved.has(animal.id) });
      const calf = calfOf.get(animal.id);
      const embryoBreeding =
        calf?.breedingRecordId === undefined
          ? undefined
          : breedings.find((entry) => entry.id === calf.breedingRecordId && entry.method === "ET");
      return papersRecord({
        animal,
        profile,
        classLabel: kind === undefined ? animal.sex : CATTLE_CLASS_SINGULAR[kind],
        sire: parentLabel(profile?.sire),
        dam: parentLabel(profile?.dam),
        owner:
          animal.ownership === "client" && animal.ownerId !== undefined
            ? ownerText(owners.get(animal.ownerId)) || undefined
            : undefined,
        calvingBirthWeightLb:
          calf === undefined ? undefined : birthOf(calf, animal.id)?.birthWeightLb,
        embryoTransferOn: embryoBreeding?.date,
      });
    });
  }, [animals, asOf, breedings, calvings, everyone, outsiders, owners, profiles]);

  const sorted = useMemo(
    () => [...rows].sort((left, right) => comparePapers(left, right, sortKey, direction)),
    [rows, sortKey, direction],
  );

  const animalById = useMemo(() => new Map(animals.map((entry) => [entry.id, entry])), [animals]);

  function sortBy(key: PapersSortKey) {
    if (key === sortKey) {
      setDirection(direction === "asc" ? "desc" : "asc");
    } else {
      setSortKey(key);
      setDirection("asc");
    }
  }

  function exportCsv() {
    const blob = new Blob([papersCsv(sorted)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `herd-papers-${asOf.toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    // crud-guard: allow-unconfirmed — detaches a temporary download link from the page; nothing is stored
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-density">
      <div className="flex items-center justify-between gap-density">
        <p className="text-sm text-muted">
          {sorted.length} {sorted.length === 1 ? "animal" : "animals"}, sorted by{" "}
          {COLUMNS.find((column) => column.key === sortKey)?.label ?? ""}
          {direction === "asc" ? " ascending" : " descending"}.
        </p>
        <Button onClick={exportCsv}>Export CSV</Button>
      </div>
      {sorted.length === 0 ? (
        <p className="text-sm text-muted">Nobody in this herd yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-density border border-rule bg-panel">
          <table className="w-full min-w-[72rem] text-left text-sm">
            <thead className="bg-panel text-muted">
              <tr>
                {COLUMNS.map((column) => (
                  <th key={column.key} scope="col" className="p-0 font-medium">
                    <button
                      type="button"
                      onClick={() => sortBy(column.key)}
                      aria-sort={
                        sortKey === column.key
                          ? direction === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="inline-flex min-h-target w-full items-center px-3 text-left font-semibold hover:text-ink"
                    >
                      {column.label}
                      {sortKey === column.key ? (direction === "asc" ? " ▲" : " ▼") : ""}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((row) => {
                const animal = animalById.get(row.id);
                return (
                  <tr key={row.id} className="border-t border-rule align-top">
                    <td className="px-3 py-2 font-semibold">
                      {animal === undefined ? (
                        row.herdId
                      ) : (
                        <Link href={animalHref(animal)} className="text-action underline">
                          {row.herdId || displayNameOr(animal, "Unnamed")}
                        </Link>
                      )}
                    </td>
                    <td className="px-3 py-2">{row.registeredName}</td>
                    <td className="px-3 py-2">{row.amaa}</td>
                    <td className="px-3 py-2">{row.aca}</td>
                    <td className="px-3 py-2">{row.sire}</td>
                    <td className="px-3 py-2">{row.dam}</td>
                    <td className="px-3 py-2">{row.embryo}</td>
                    <td className="px-3 py-2">{isoLabel(row.embryoTransferOn)}</td>
                    <td className="px-3 py-2">{row.breed}</td>
                    <td className="px-3 py-2">{isoLabel(row.dob)}</td>
                    <td className="px-3 py-2">{row.birthWeightLb ?? ""}</td>
                    <td className="px-3 py-2">{row.color}</td>
                    <td className="px-3 py-2">{row.sex}</td>
                    <td className="px-3 py-2">{row.horns}</td>
                    <td className="px-3 py-2">{row.owner}</td>
                    <td className="px-3 py-2">{row.comments}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
