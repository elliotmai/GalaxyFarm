"use client";

import { useState } from "react";

import { CONTROL_CLASS, Field } from "@galaxy-farm/ui";

/**
 * One password box with Show, in place of typing it twice (audit I6, F5).
 * Seeing what was typed catches a typo sooner than a second box does, and a
 * password manager fills one box, not two.
 */
export function PasswordField({
  label = "Password",
  value,
  onChange,
  hint,
  error,
  autoComplete = "new-password",
  name = "password",
}: {
  readonly label?: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly hint?: string | undefined;
  readonly error?: string | undefined;
  readonly autoComplete?: "new-password" | "current-password";
  readonly name?: string;
}) {
  const [shown, setShown] = useState(false);

  return (
    <Field
      label={label}
      required
      {...(hint === undefined ? {} : { hint })}
      {...(error === undefined ? {} : { error })}
    >
      {({ id, describedBy, invalid }) => (
        <div className="flex gap-2">
          <input
            id={id}
            name={name}
            type={shown ? "text" : "password"}
            autoComplete={autoComplete}
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            className={`${CONTROL_CLASS} ${invalid ? "border-danger" : "border-edge"}`}
          />
          <button
            type="button"
            aria-pressed={shown}
            aria-label={shown ? "Hide the password" : "Show the password"}
            onClick={() => setShown((now) => !now)}
            className="min-h-target min-w-16 shrink-0 rounded-density border border-edge bg-panel px-3 text-sm font-semibold text-action focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-action"
          >
            {shown ? "Hide" : "Show"}
          </button>
        </div>
      )}
    </Field>
  );
}
