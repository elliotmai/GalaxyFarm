"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, Checkbox, TextInput, useToast } from "@galaxy-farm/ui";

import { addShow } from "./_actions";

/**
 * "Add a show" on a calf still on the program (Q23: the farm or the owner
 * enters a show). Closed until asked for, so the page stays a report first.
 */
export function AddShowForm({
  enrollmentId,
  calfName,
}: {
  readonly enrollmentId: string;
  readonly calfName: string;
}) {
  const router = useRouter();
  const { show } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  const [name, setName] = useState("");
  const [day, setDay] = useState("");
  const [location, setLocation] = useState("");
  const [showClass, setShowClass] = useState("");
  const [askFarm, setAskFarm] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const missing =
    name.trim() === ""
      ? "Give the show's name"
      : day === ""
        ? "Pick the day of the show"
        : undefined;

  function save() {
    if (missing !== undefined) {
      setError(missing);
      return;
    }
    start(async () => {
      const result = await addShow({
        enrollmentId,
        showName: name,
        showDate: day,
        location,
        showClass,
        askFarmToShow: askFarm,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      show({ message: `${name.trim()} added for ${calfName}`, tone: "success" });
      setOpen(false);
      setName("");
      setDay("");
      setLocation("");
      setShowClass("");
      setAskFarm(false);
      setError(undefined);
      router.refresh();
    });
  }

  if (!open) {
    return (
      <div>
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Add a show
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-density rounded-density border border-rule bg-raised p-density"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="grid grid-cols-1 gap-density sm:grid-cols-2">
        <TextInput
          label="Show"
          value={name}
          maxLength={160}
          onChange={(event) => setName(event.target.value)}
          error={error === "Give the show's name" ? error : undefined}
        />
        <TextInput
          label="Day"
          type="date"
          value={day}
          onChange={(event) => setDay(event.target.value)}
          error={error === "Pick the day of the show" ? error : undefined}
        />
        <TextInput
          label="Where (optional)"
          value={location}
          maxLength={200}
          onChange={(event) => setLocation(event.target.value)}
        />
        <TextInput
          label="Class (optional)"
          value={showClass}
          maxLength={120}
          onChange={(event) => setShowClass(event.target.value)}
        />
      </div>
      <Checkbox
        label="Ask Eli to show her"
        checked={askFarm}
        onChange={(event) => setAskFarm(event.target.checked)}
      />
      {error === undefined || error === missing ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy} disabled={missing !== undefined} why={missing}>
          Add show
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
