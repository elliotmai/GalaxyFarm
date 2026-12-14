"use client";

import { useRecords } from "@/lib/local/use-records";
import { SaleFields } from "@/app/(admin)/admin/cattle/sales/_components/sale-fields";
import { useSaleForm } from "@/app/(admin)/admin/cattle/sales/_components/use-sale-form";
import type { Animal, Contact, Ulid } from "@galaxy-farm/core";
import type { HealthRecord, SaleRecord } from "@galaxy-farm/module-cattle";

import { DetailsForm, whoLine, type DetailsProps } from "./log-parts";

import { useAnimalLabel } from "@/lib/local/use-animal-label";
/**
 * Sale, from the Log: the same form and the same refusals as the sales screen
 * (`useSaleForm`), with the animal already chosen on step 2. One animal per
 * sale, so it is always the first (and only) one handed in.
 */
export function SaleDetails({ propertyId, actorId, animals, onSaved }: DetailsProps) {
  const label = useAnimalLabel(propertyId);
  const query = { propertyId };
  const { records: herd } = useRecords<Animal>("animals", query);
  const { records: sales } = useRecords<SaleRecord>("saleRecords", query);
  const { records: health } = useRecords<HealthRecord>("healthRecords", query);
  const { records: contacts } = useRecords<Contact>("contacts", query);

  const sold = animals[0];
  const form = useSaleForm({
    propertyId,
    actorId,
    animals: herd,
    sales,
    health,
    contacts,
    initialAnimalId: sold?.id as Ulid | undefined,
    onSaved: ({ headline, detail }) => onSaved({ headline, detail }),
  });

  return (
    <DetailsForm
      title="Sale"
      who={whoLine(animals, label)}
      onSubmit={() => void form.submit()}
      submitLabel={
        form.transfer
          ? "Record transfer"
          : form.clear || !form.override
            ? "Record sale"
            : "Record sale under override"
      }
      submitDisabled={form.blocked || sold === undefined}
      busy={form.busy}
      error={form.error}
    >
      <SaleFields form={form} showAnimal={false} />
    </DetailsForm>
  );
}
