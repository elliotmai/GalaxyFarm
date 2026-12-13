"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { useRef, useState } from "react";

import { Button, Checkbox, Modal, Select, TextInput, useToast } from "@galaxy-farm/ui";
import { coopTagSchema, type CoopTag, type CoopTagInput } from "@galaxy-farm/module-poultry";

/**
 * Adding a tag, or changing which hen wears it (spec §5.4 "Coop readers").
 *
 * The tag list is Hive's, so this writes through `/api/coop` rather than the
 * local store. A tag is never deleted: retiring it keeps its history readable
 * and drops it from the list of hens, and it can be put back in use. Retiring
 * shows an undo, the Standard tier of §4.5 clause 3.
 */

export async function saveCoopTag(tag: CoopTagInput): Promise<string | undefined> {
  try {
    const response = await fetch("/api/coop", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(tag),
    });
    if (response.ok) return undefined;
    return response.status === 400
      ? "Check the tag number: 1 to 12 digits."
      : "Hive didn't save it. Try again in a minute.";
  } catch {
    return "No connection. Try again when you have signal.";
  }
}

const KINDS = [
  { value: "band", label: "Leg band" },
  { value: "disk", label: "Disk" },
];

export function TagEditor({
  tag,
  taken,
  onClose,
  onSaved,
}: {
  readonly tag: CoopTag | undefined;
  readonly taken: readonly string[];
  readonly onClose: () => void;
  readonly onSaved: () => Promise<void>;
}) {
  const { show } = useToast();
  const [number, setNumber] = useState(tag?.tag ?? "");
  const [hen, setHen] = useState(tag?.hen ?? "");
  const [label, setLabel] = useState(tag?.label ?? "");
  const [kind, setKind] = useState<CoopTag["kind"]>(tag?.kind ?? "band");
  const [active, setActive] = useState(tag?.active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  const submit = async (input: CoopTagInput, done?: string) => {
    if (saving.current) return false;
    const parsed = coopTagSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          Object.entries(parsed.error.flatten().fieldErrors).map(([field, messages]) => [
            field,
            humanizeValidationMessage(messages?.[0] ?? ""),
          ]),
        ),
      );
      return false;
    }
    if (tag === undefined && taken.includes(parsed.data.tag)) {
      setErrors({ tag: "That tag is already on the list. Edit it there." });
      return false;
    }
    saving.current = true;
    setBusy(true);
    try {
      const failed = await saveCoopTag(parsed.data);
      if (failed !== undefined) {
        setErrors({ form: failed });
        return false;
      }
      if (done !== undefined) show({ message: done, tone: "success" });
      await onSaved();
      return true;
    } catch {
      setErrors({ form: "That did not save. Check the signal and try again." });
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const values = (): CoopTagInput => ({
    tag: number,
    hen: hen.trim() || null,
    label: label.trim() || null,
    kind,
    active,
  });

  const retire = async () => {
    if (tag === undefined) return;
    const before = values();
    const ok = await submit({ ...before, active: false });
    if (!ok) return;
    show({
      message: `Retired ${before.hen ?? before.label ?? `tag ${before.tag}`}`,
      action: {
        label: "Undo",
        onAct: () => void saveCoopTag({ ...before, active: true }).then(() => onSaved()),
      },
    });
  };

  return (
    <Modal
      title={tag === undefined ? "Add a tag" : `Tag ${tag.tag}`}
      description="Which hen wears it, and what's written on it."
      placement="side"
      onClose={onClose}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          {tag !== undefined && tag.active ? (
            <Button variant="ghost" disabled={busy} onClick={() => void retire()}>
              Retire tag
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              busy={busy}
              onClick={() => void submit(values(), tag === undefined ? "Tag added" : "Tag saved")}
            >
              {tag === undefined ? "Add tag" : "Save tag"}
            </Button>
          </div>
        </div>
      }
    >
      <form
        className="flex flex-col gap-density"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(values(), tag === undefined ? "Tag added" : "Tag saved");
        }}
      >
        <TextInput
          label="Tag number"
          hint="As the reader shows it, digits only"
          numeric
          inputMode="numeric"
          required
          disabled={tag !== undefined}
          value={number}
          onChange={(event) => setNumber(event.target.value)}
          {...(errors["tag"] === undefined ? {} : { error: errors["tag"] })}
        />
        <TextInput
          label="Hen"
          hint="Leave blank for a tag nobody is wearing yet"
          value={hen}
          onChange={(event) => setHen(event.target.value)}
          {...(errors["hen"] === undefined ? {} : { error: errors["hen"] })}
        />
        <TextInput
          label="Written on it"
          hint='For example "Red 4" or "Disk 1"'
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          {...(errors["label"] === undefined ? {} : { error: errors["label"] })}
        />
        <Select
          label="Kind"
          options={KINDS}
          value={kind}
          onChange={(event) => setKind(event.target.value as CoopTag["kind"])}
        />
        {tag !== undefined && !tag.active ? (
          <Checkbox
            label="In use"
            hint="Put a retired tag back on the list of hens"
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
          />
        ) : null}
        {errors["form"] === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {errors["form"]}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
