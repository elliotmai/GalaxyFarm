"use client";

import { useId, useState } from "react";

import type { TagColor } from "@galaxy-farm/core";
import { Button, TextInput } from "@galaxy-farm/ui";

import { TagColorPicker } from "./tag-color-picker";

/**
 * The second tag, kept out of the way. Most cows have one tag, so the form
 * shows a single "Add a second tag" button until she has one; it opens by
 * itself when editing a cow that already does. Taking it off clears both the
 * number and its colour.
 */
export function SecondTag({
  value,
  color,
  onChange,
  className = "",
}: {
  readonly value: string;
  readonly color: TagColor | undefined;
  readonly onChange: (value: string, color: TagColor | undefined) => void;
  readonly className?: string;
}) {
  const [opened, setOpen] = useState(false);
  // Follows the value too, so a form that loads a cow with two tags without
  // remounting still shows the second one.
  const open = opened || value.trim() !== "";
  const panelId = useId();

  if (!open) {
    return (
      <div className={className}>
        <Button aria-expanded={false} aria-controls={panelId} onClick={() => setOpen(true)}>
          Add a second tag
        </Button>
      </div>
    );
  }

  return (
    <div
      id={panelId}
      className={`flex flex-col gap-density rounded-density border border-rule p-density ${className}`}
    >
      <TextInput
        label="Second tag"
        hint="The one in her other ear."
        value={value}
        autoFocus={value === ""}
        onChange={(event) => onChange(event.target.value, color)}
      />
      <TagColorPicker
        label="Second tag colour"
        value={color}
        onChange={(next) => onChange(value, next)}
      />
      <div>
        <Button
          variant="ghost"
          onClick={() => {
            onChange("", undefined);
            setOpen(false);
          }}
        >
          No second tag
        </Button>
      </div>
    </div>
  );
}
