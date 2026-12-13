"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { Button, Callout, Checkbox, TextInput } from "@galaxy-farm/ui";
import { checkSignature, type FormTemplate } from "@galaxy-farm/module-business";

import { signForm } from "../../_actions";

/**
 * The statements as tick boxes and a typed name. The same check the server
 * makes runs here first so a fix is said before a send; the server checks
 * again and is the one that counts.
 */
export function SignForm({ template }: { readonly template: FormTemplate }) {
  const router = useRouter();
  const saving = useRef(false);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set());
  const [name, setName] = useState("");
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  function toggle(key: string, on: boolean) {
    setTicked((current) => {
      const next = new Set(current);
      if (on) next.add(key);
      // crud-guard: allow-unconfirmed — drops a tick from a local Set; nothing is stored
      else next.delete(key);
      return next;
    });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    setError(undefined);
    const check = checkSignature(template.id, {
      acknowledgements: [...ticked],
      signedName: name,
    });
    if (!check.ok) {
      setProblems(check.problems);
      return;
    }
    setProblems([]);
    saving.current = true;
    setBusy(true);
    try {
      const result = await signForm({
        formId: template.id,
        acknowledgements: [...ticked],
        signedName: name,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    } catch {
      setError("That was not signed. Check the signal and try again.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex max-w-[70ch] flex-col gap-6" noValidate>
      {problems.length === 0 ? null : (
        <Callout tone="danger" title="Not signed yet">
          <ul className="list-disc pl-5">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </Callout>
      )}
      {error === undefined ? null : (
        <Callout tone="danger" title="Could not sign">
          {error}
        </Callout>
      )}

      <fieldset className="flex flex-col gap-3">
        <legend className="text-density font-medium text-ink">Tick each line you agree to</legend>
        {template.statements.map((statement) => (
          <Checkbox
            key={statement.key}
            label={statement.text}
            checked={ticked.has(statement.key)}
            onChange={(event) => toggle(statement.key, event.currentTarget.checked)}
          />
        ))}
      </fieldset>

      <TextInput
        label="Type your full name to sign"
        hint="This is your signature. It is kept with the date you sign."
        value={name}
        autoComplete="name"
        onChange={(event) => setName(event.currentTarget.value)}
        required
      />

      <div>
        <Button type="submit" variant="primary" busy={busy}>
          Sign and submit
        </Button>
      </div>
    </form>
  );
}
