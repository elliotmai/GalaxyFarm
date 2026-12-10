import Link from "next/link";

import { DetailList, Pill, Section } from "@galaxy-farm/ui";
import {
  dateLabelUtc,
  structureLines,
  type BreedingYearRow,
  type CattleProfile,
  type PapersRecord,
} from "@galaxy-farm/module-cattle";

/**
 * The papers, at the top of the cow's page (Eli's old herd records).
 *
 * Shown for every animal: ours first, and a customer's cow with the same
 * fields and her owner's name. Nothing is hidden because of who owns her;
 * an empty field is left out rather than drawn as a dash.
 */

export interface ParentLink {
  readonly label: string;
  /** On-farm parents link by id; an outside sire or dam is just a name. */
  readonly href?: string | undefined;
}

export interface PapersCardProps {
  readonly record: PapersRecord;
  readonly sire: ParentLink | undefined;
  readonly dam: ParentLink | undefined;
  readonly structure: CattleProfile["structure"] | undefined;
  /** The sale on file, when she has been sold: the price and who bought her. */
  readonly sale?: { readonly price?: string | undefined; readonly soldTo?: string | undefined };
}

function ParentValue({ link }: { readonly link: ParentLink | undefined }) {
  if (link === undefined) return undefined;
  if (link.href === undefined) return link.label;
  return (
    <Link href={link.href} className="text-action underline">
      {link.label}
    </Link>
  );
}

export function PapersCard({ record, sire, dam, structure, sale }: PapersCardProps) {
  const items = [
    { label: "Herd ID", value: record.herdId },
    { label: "Registered name", value: record.registeredName },
    { label: "AMAA reg #", value: record.amaa },
    { label: "ACA reg #", value: record.aca },
    { label: "Sire", value: <ParentValue link={sire} /> },
    { label: "Dam", value: <ParentValue link={dam} /> },
    {
      label: "Embryo",
      value:
        record.embryo === ""
          ? undefined
          : record.embryoTransferOn === ""
            ? record.embryo
            : `${record.embryo}, transferred ${dateLabelUtc(new Date(`${record.embryoTransferOn}T00:00:00Z`))}`,
    },
    { label: "Breed", value: record.breed },
    {
      label: "Date of birth",
      value: record.dob === "" ? undefined : dateLabelUtc(new Date(`${record.dob}T00:00:00Z`)),
    },
    {
      label: "Birth weight",
      value: record.birthWeightLb === undefined ? undefined : `${record.birthWeightLb} lb`,
    },
    { label: "Color", value: record.color },
    { label: "Sex", value: record.sex },
    {
      label: "H/S/P",
      value: record.horns === "" ? undefined : <Pill tone="neutral">{record.horns}</Pill>,
    },
    { label: "Owner", value: record.owner },
    { label: "Price", value: sale?.price },
    { label: "Sold to", value: sale?.soldTo },
    { label: "Comments", value: record.comments, wide: true },
  ].filter((item) => item.value !== undefined && item.value !== "");

  const structureItems = structureLines(structure);

  return (
    <Section title="Papers">
      <DetailList items={items} columns={2} />
      {structureItems.length === 0 ? null : (
        <div className="mt-density">
          <h3 className="text-sm font-semibold text-muted">Structure</h3>
          <DetailList items={structureItems} columns={2} />
        </div>
      )}
    </Section>
  );
}

/**
 * Her breeding history by year, one row per attempt (the old Breeding Info
 * sheet). Rows come from `breedingHistoryByYear`; a year heading groups them.
 */
export function BreedingByYear({ rows }: { readonly rows: readonly BreedingYearRow[] }) {
  if (rows.length === 0) return null;
  const years = [...new Set(rows.map((row) => row.year))];
  return (
    <Section title="Breeding by year">
      <div className="flex flex-col gap-density">
        {years.map((year) => (
          <div key={year} className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{year}</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead className="text-muted">
                  <tr>
                    <th className="py-1 pr-3 font-medium">Attempt</th>
                    <th className="py-1 pr-3 font-medium">AI sire</th>
                    <th className="py-1 pr-3 font-medium">AI date</th>
                    <th className="py-1 pr-3 font-medium">Rebreed sire</th>
                    <th className="py-1 pr-3 font-medium">Rebreed date</th>
                    <th className="py-1 pr-3 font-medium">Clean-up bull</th>
                    <th className="py-1 pr-3 font-medium">Due date</th>
                    <th className="py-1 font-medium">Comments</th>
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .filter((row) => row.year === year)
                    .map((row) => (
                      <tr key={`${row.year}-${row.attempt}`} className="border-t">
                        <td className="py-1 pr-3">{row.attempt}</td>
                        <td className="py-1 pr-3">{row.aiSire || "Unknown"}</td>
                        <td className="py-1 pr-3">{dateLabelUtc(row.aiDate)}</td>
                        <td className="py-1 pr-3">{row.rebreedSire || "—"}</td>
                        <td className="py-1 pr-3">{dateLabelUtc(row.rebreedDate) ?? "—"}</td>
                        <td className="py-1 pr-3">{row.cleanUpSire || "—"}</td>
                        <td className="py-1 pr-3">{dateLabelUtc(row.dueDate) ?? "—"}</td>
                        <td className="py-1">{row.comments || "—"}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}
