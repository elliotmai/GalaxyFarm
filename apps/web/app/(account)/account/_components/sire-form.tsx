"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { SEMEN_SOURCES, type SemenSource } from "@galaxy-farm/module-cattle";
import { AnimalFace, Button, Select, TextInput, faceOf, useToast } from "@galaxy-farm/ui";

import { changeSire } from "@/app/(account)/account/animals/_actions";
import type { CustomerCowPlan } from "@/lib/account-store";

/** The owner's own words for where a straw comes from. */
const OWNER_SOURCE_LABELS: Readonly<Record<SemenSource, string>> = {
  order: "The farm orders it",
  owner: "I provide it",
  stock: "From the farm's semen",
};

/** One cow's sire in a group, changeable by the owner until she is bred. */
export function SireForm({ plan }: { readonly plan: CustomerCowPlan }) {
  const router = useRouter();
  const { show } = useToast();
  const [busy, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [sire, setSire] = useState(plan.sireName ?? "");
  const [source, setSource] = useState<string>(plan.semenSource ?? "");

  if (plan.bred || !open) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AnimalFace {...faceOf(plan.mark, plan.tag)} size="sm" />
        <span className="min-w-0 flex-1 text-density text-ink">
          <span className="font-semibold tabular-nums">{plan.tag}</span>
          {plan.calfTag === undefined ? null : (
            <span className="text-muted"> · calf {plan.calfTag}</span>
          )}
          <span className="text-muted">
            {" "}
            · {plan.sireName === undefined ? "Sire not picked yet" : `to ${plan.sireName}`}
            {plan.semenSource === undefined
              ? ""
              : `, ${OWNER_SOURCE_LABELS[plan.semenSource as SemenSource] ?? ""}`}
          </span>
          {plan.bred ? <span className="text-muted"> · bred</span> : null}
        </span>
        {plan.bred ? null : (
          <Button variant="ghost" onClick={() => setOpen(true)}>
            Change sire
          </Button>
        )}
      </div>
    );
  }

  function save() {
    startTransition(async () => {
      const result = await changeSire({
        dropOffId: plan.dropOffId,
        animalId: plan.animalId,
        sireName: sire,
        semenSource: source,
      });
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      show({ message: `Sire saved for ${plan.tag}`, tone: "success" });
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2 rounded-density border border-rule p-3">
      <p className="flex items-center gap-2 font-semibold tabular-nums text-ink">
        <AnimalFace {...faceOf(plan.mark, plan.tag)} size="sm" />
        {plan.tag}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <TextInput label="Sire" value={sire} onChange={(event) => setSire(event.target.value)} />
        <Select
          label="Semen"
          value={source}
          onChange={(event) => setSource(event.target.value)}
          options={[
            { value: "", label: "Not decided" },
            ...SEMEN_SOURCES.map((value) => ({ value, label: OWNER_SOURCE_LABELS[value] })),
          ]}
        />
      </div>
      <div className="flex gap-2">
        <Button variant="primary" busy={busy} onClick={save}>
          Save
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
