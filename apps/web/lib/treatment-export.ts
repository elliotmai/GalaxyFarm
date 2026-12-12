import type { Ulid } from "@galaxy-farm/core";
import { withdrawalEndDate, type HealthRecord } from "@galaxy-farm/module-cattle";

import type { CsvColumn } from "@/lib/csv";

/**
 * The treatment log as a sheet (CATTLE-R26): what was given, from which lot,
 * how much, by whom, and the day she clears. The clearance day is worked out
 * here from the same rule the sale and the processor are held to, so the sheet
 * cannot disagree with the screen.
 */
export function treatmentColumns(nameOf: (animalId: Ulid) => string): CsvColumn<HealthRecord>[] {
  return [
    { header: "Animal", value: (record) => nameOf(record.animalId) },
    { header: "Date", value: (record) => record.date },
    { header: "Type", value: (record) => record.type },
    { header: "Product", value: (record) => record.product },
    { header: "Lot", value: (record) => record.lotNumber },
    { header: "Dose", value: (record) => record.dose?.amount },
    { header: "Dose unit", value: (record) => record.dose?.unit },
    { header: "Route", value: (record) => record.route },
    { header: "Given by", value: (record) => record.administeredBy },
    { header: "Withdrawal days", value: (record) => record.withdrawalDays },
    { header: "Clear on", value: (record) => withdrawalEndDate(record) },
    { header: "Booster due", value: (record) => record.boosterDueOn },
    { header: "Cost", value: (record) => record.cost },
    { header: "Notes", value: (record) => record.notes },
  ];
}
