"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, Select, TextArea, TextInput, useToast } from "@galaxy-farm/ui";

/**
 * A calf of the customer's, changed from the portal. The same shell as the cow
 * form (name, tag, color, marks, breed, sex), but its birth date and dam are the
 * farm's record and are shown, not edited. The server check is `saveCalf`.
 */

type Outcome =
  | { readonly ok: true; readonly id?: string | undefined }
  | { readonly ok: false; readonly error: string };

export interface CalfFormCalf {
  readonly id: string;
  readonly name?: string | undefined;
  readonly tag?: string | undefined;
  readonly color?: string | undefined;
  readonly identification?: string | undefined;
  readonly breed?: string | undefined;
  readonly notes?: string | undefined;
  readonly sex: string;
  /** Already in words, e.g. "Mar 3, 2026". */
  readonly bornOn?: string | undefined;
  /** The cow she is with, as the farm names her. */
  readonly dam?: string | undefined;
}

export function CalfForm({
  calf,
  save,
  doneHref,
}: {
  readonly calf: CalfFormCalf;
  readonly save: (input: {
    readonly id: string;
    readonly calf: {
      name: string;
      tag: string;
      color: string;
      identification: string;
      breed: string;
      notes: string;
      bornMonth: string;
      ageYears: string;
      sex: string;
    };
  }) => Promise<Outcome>;
  readonly doneHref: string;
}) {
  const router = useRouter();
  const { show } = useToast();
  const [busy, startTransition] = useTransition();
  const [name, setName] = useState(calf.name ?? "");
  const [tag, setTag] = useState(calf.tag ?? "");
  const [color, setColor] = useState(calf.color ?? "");
  const [identification, setIdentification] = useState(calf.identification ?? "");
  const [breed, setBreed] = useState(calf.breed ?? "");
  const [notes, setNotes] = useState(calf.notes ?? "");
  const [sex, setSex] = useState(calf.sex === "male" || calf.sex === "steer" ? calf.sex : "female");
  const [error, setError] = useState<string | undefined>();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    startTransition(async () => {
      const result = await save({
        id: calf.id,
        calf: {
          name,
          tag,
          color,
          identification,
          breed,
          notes,
          bornMonth: "",
          ageYears: "",
          sex,
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      show({ message: "Saved", tone: "success" });
      router.push(doneHref);
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="flex max-w-2xl flex-col gap-6">
      <fieldset className="flex flex-col gap-density">
        <legend className="mb-2 font-heading text-xl font-semibold text-ink">The calf</legend>
        <p className="text-sm text-muted">
          {calf.bornOn === undefined ? "Birth date on file." : `Born ${calf.bornOn}.`}{" "}
          {calf.dam === undefined ? "" : `With ${calf.dam}. `}The birth date and dam are the
          farm&rsquo;s record and cannot be changed here.
        </p>
        <div className="grid gap-density sm:grid-cols-2">
          <TextInput
            label="Name (optional)"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            hint="What you call her or him."
          />
          <TextInput
            label="Color"
            value={color}
            onChange={(event) => setColor(event.target.value)}
            required
          />
          <TextInput
            label="Tag (optional)"
            value={tag}
            onChange={(event) => setTag(event.target.value)}
          />
          <TextInput
            label="Other identification (optional)"
            value={identification}
            onChange={(event) => setIdentification(event.target.value)}
            hint="Brand, tattoo, unique markings."
          />
          <TextInput
            label="Breed (optional)"
            value={breed}
            onChange={(event) => setBreed(event.target.value)}
          />
          <TextArea
            label="Notes (optional)"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={5000}
            className="sm:col-span-2"
          />
          <Select
            label="Bull, steer or heifer"
            value={sex}
            onChange={(event) => setSex(event.target.value)}
            options={[
              { value: "female", label: "Heifer" },
              { value: "male", label: "Bull" },
              { value: "steer", label: "Steer" },
            ]}
          />
        </div>
      </fieldset>

      {error === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" busy={busy}>
          Save
        </Button>
      </div>
    </form>
  );
}
