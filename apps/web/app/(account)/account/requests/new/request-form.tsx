"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, TextArea, TextInput } from "@galaxy-farm/ui";

import {
  GROUP_SERVICES,
  GROUP_SERVICE_LABELS,
  MAX_HEAD,
  REQUEST_SERVICE_HINTS,
  SERVICE_KINDS,
  SERVICE_LABELS,
  type GroupService,
  type ServiceKind,
} from "@/lib/service-requests";

import { sendRequest } from "../_actions";

const HINTS: Readonly<Record<ServiceKind, string>> = {
  breeding: "Cows to put through the breeding program: CIDR, Lutalyse and AI on heat.",
  boarding: "Cattle to keep and feed here.",
  other: "Say what you need in the note.",
};

/** Quick counts for the usual group. The number box below takes anything else. */
const QUICK_HEAD = [1, 2, 3, 4, 5, 6] as const;

/** The same checks the server makes, worded the same, so a fix is said before a send. */
function headProblem(value: string): string | undefined {
  const count = Number(value);
  if (value.trim() === "" || !Number.isInteger(count) || count < 1 || count > MAX_HEAD) {
    return `Say how many head, from 1 to ${MAX_HEAD}.`;
  }
  return undefined;
}

/** One chip: a 44px target, the word in it, a ring when it has focus. Shared by the service and count chips. */
const CHIP =
  "inline-flex min-h-target min-w-target cursor-pointer items-center justify-center rounded-full border px-4 text-sm font-semibold";
const FOCUS_LABEL =
  "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-action";
const FOCUS_BUTTON =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

export function RequestForm({ initialKind }: { readonly initialKind: ServiceKind }) {
  const router = useRouter();
  const [kind, setKind] = useState<ServiceKind>(initialKind);
  const [service, setService] = useState<GroupService>("full");
  const [head, setHead] = useState("1");
  const [when, setWhen] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    const problem = headProblem(head);
    if (problem !== undefined) {
      setError(problem);
      return;
    }
    if (kind === "other" && notes.trim() === "") {
      setError("Say what you need in the note.");
      return;
    }
    setBusy(true);
    const result = await sendRequest({
      kind,
      headCount: Number(head),
      preferredOn: when,
      notes,
      service: kind === "breeding" ? service : undefined,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.push("/account/requests?sent=1");
  }

  return (
    <form onSubmit={submit} className="flex max-w-xl flex-col gap-6" noValidate>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-density font-medium text-ink">What do you need?</legend>
        <div className="flex flex-wrap gap-2">
          {SERVICE_KINDS.map((value) => (
            <label key={value} className="relative">
              <input
                type="radio"
                name="kind"
                value={value}
                checked={kind === value}
                onChange={() => setKind(value)}
                className="peer sr-only"
              />
              <span
                className={`${CHIP} ${FOCUS_LABEL} ${
                  kind === value
                    ? "border-action bg-action text-action-ink"
                    : "border-rule bg-panel text-ink hover:border-action"
                }`}
              >
                {SERVICE_LABELS[value]}
              </span>
            </label>
          ))}
        </div>
        <p className="text-sm text-muted">{HINTS[kind]}</p>
      </fieldset>

      {kind === "breeding" ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-density font-medium text-ink">What should the farm do?</legend>
          <div className="flex flex-wrap gap-2">
            {GROUP_SERVICES.map((value) => (
              <label key={value} className="relative">
                <input
                  type="radio"
                  name="service"
                  value={value}
                  checked={service === value}
                  onChange={() => setService(value)}
                  className="peer sr-only"
                />
                <span
                  className={`${CHIP} ${FOCUS_LABEL} ${
                    service === value
                      ? "border-action bg-action text-action-ink"
                      : "border-rule bg-panel text-ink hover:border-action"
                  }`}
                >
                  {GROUP_SERVICE_LABELS[value]}
                </span>
              </label>
            ))}
          </div>
          <p className="text-sm text-muted">{REQUEST_SERVICE_HINTS[service]}</p>
        </fieldset>
      ) : null}

      <fieldset className="flex flex-col gap-2">
        <legend className="text-density font-medium text-ink">How many head?</legend>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Quick count">
          {QUICK_HEAD.map((count) => (
            <button
              key={count}
              type="button"
              aria-pressed={head === String(count)}
              onClick={() => setHead(String(count))}
              className={`${CHIP} ${FOCUS_BUTTON} ${
                head === String(count)
                  ? "border-action bg-action text-action-ink"
                  : "border-rule bg-panel text-ink hover:border-action"
              }`}
            >
              {count}
            </button>
          ))}
        </div>
        <TextInput
          label="Or type the number"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_HEAD}
          value={head}
          onChange={(event) => setHead(event.target.value)}
          hint={`From 1 to ${MAX_HEAD}. A guess is fine.`}
          required
        />
      </fieldset>

      <TextInput
        label="When would you like to drop off?"
        type="date"
        value={when}
        onChange={(event) => setWhen(event.target.value)}
        hint="Leave it empty if you are not sure yet."
      />
      <TextArea
        label={kind === "other" ? "What do you need? (required)" : "Anything the farm should know"}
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
