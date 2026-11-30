"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Select, TextArea, TextInput } from "@galaxy-farm/ui";

import { MAX_HEAD, SERVICE_KINDS, SERVICE_LABELS, type ServiceKind } from "@/lib/service-requests";

import { sendRequest } from "../_actions";

const HINTS: Readonly<Record<ServiceKind, string>> = {
  breeding: "Cows to put through the breeding program: CIDR, Lutalyse and AI on heat.",
  boarding: "Cattle to keep and feed here.",
  other: "Say what you need in the note.",
};

export function RequestForm({ initialKind }: { readonly initialKind: ServiceKind }) {
  const router = useRouter();
  const [kind, setKind] = useState<ServiceKind>(initialKind);
  const [head, setHead] = useState("1");
  const [when, setWhen] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    setBusy(true);
    const result = await sendRequest({ kind, headCount: Number(head), preferredOn: when, notes });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.push("/account/requests?sent=1");
  }

  return (
    <form onSubmit={submit} className="flex max-w-xl flex-col gap-density">
      <Select
        label="What do you need?"
        value={kind}
        onChange={(event) => setKind(event.target.value as ServiceKind)}
        options={SERVICE_KINDS.map((value) => ({ value, label: SERVICE_LABELS[value] }))}
        hint={HINTS[kind]}
      />
      <TextInput
        label="How many head?"
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX_HEAD}
        value={head}
        onChange={(event) => setHead(event.target.value)}
        required
      />
      <TextInput
        label="When would you like to drop off?"
        type="date"
        value={when}
        onChange={(event) => setWhen(event.target.value)}
        hint="Leave it empty if you are not sure yet."
      />
      <TextArea
        label="Anything the farm should know"
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        rows={4}
        hint="Tags, breeds, calves at side, when you need them back."
        {...(kind === "other" ? { required: true } : {})}
      />
      {error === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" variant="primary" busy={busy}>
          {busy ? "Sending…" : "Send request"}
        </Button>
      </div>
    </form>
  );
}
