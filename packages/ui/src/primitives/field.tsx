"use client";

import { useEffect, useId, useRef, useState } from "react";
import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  SyntheticEvent,
  TextareaHTMLAttributes,
} from "react";

/**
 * Form controls (spec §8, §4.5 clause 2).
 *
 * The contract that matters here is the error one. Clause 2 says errors
 * surface **per field**, so every control takes an `error` and wires it with
 * `aria-describedby` and `aria-invalid` — a form that reports "something went
 * wrong" at the top has told nobody which of eleven fields to fix.
 *
 * All three share `Field` so the label, the hint, the error, and the id
 * plumbing are written once. A control that forgot its label would be a
 * control nobody using a screen reader can fill in, and that is the sort of
 * thing that is easy to forget forty forms in.
 */

export interface FieldProps {
  readonly label: string;
  /** Steady guidance — units, format, where the number comes from. */
  readonly hint?: string;
  /** Set to show the field as failed. Replaces the hint while present. */
  readonly error?: string;
  readonly required?: boolean;
  /**
   * Hide the label visually where a heading or a column already says what the
   * control is — a table row of selects each captioned "Status" is noise. The
   * label is still rendered and still associated; it moves to `sr-only`, so
   * nothing is taken away from anyone reading with a screen reader.
   */
  readonly hideLabel?: boolean;
  readonly children: (ids: FieldIds) => ReactNode;
  readonly className?: string;
}

export interface FieldIds {
  readonly id: string;
  readonly describedBy: string | undefined;
  readonly invalid: boolean;
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** A date as people say it, when the box holds one; otherwise as it was written. */
function plain(control: Control, value: string): string {
  if (control.type !== "date") return value;
  const day = new Date(`${value}T00:00`);
  return Number.isNaN(day.getTime())
    ? value
    : day.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/**
 * What to do about a control the browser has refused, in a sentence.
 *
 * It stands in for the browser's own bubble ("Please fill out this field"),
 * which is worded by the browser, is gone in a few seconds and names no fix
 * (audit C13).
 */
function fixFor(control: Control): string {
  const { validity } = control;
  const dated = control.type === "date" || control.type === "time";
  if (validity.valueMissing) {
    if (control.type === "checkbox") return "Tick this to go on.";
    return control instanceof HTMLSelectElement ? "Choose one." : "Fill this in.";
  }
  if (validity.typeMismatch && control.type === "email") {
    return "Enter an email address, like name@example.com.";
  }
  if (validity.typeMismatch && control.type === "url") {
    return "Enter a web address, like https://example.com.";
  }
  if (validity.badInput) return dated ? "Enter a date." : "Enter a number.";
  const min = control.getAttribute("min");
  const max = control.getAttribute("max");
  if (validity.rangeUnderflow && min !== null) {
    return dated ? `Pick ${plain(control, min)} or later.` : `Enter ${min} or more.`;
  }
  if (validity.rangeOverflow && max !== null) {
    return dated ? `Pick ${plain(control, max)} or earlier.` : `Enter ${max} or less.`;
  }
  if (validity.stepMismatch) {
    const step = control.getAttribute("step") ?? "1";
    return step === "1" ? "Enter a whole number." : `Enter a number in steps of ${step}.`;
  }
  if (validity.tooShort) {
    return `Use at least ${control.getAttribute("minlength") ?? ""} characters.`;
  }
  if (validity.tooLong) {
    return `Use ${control.getAttribute("maxlength") ?? ""} characters or fewer.`;
  }
  // A pattern's own `title` is the form's wording for it; a custom message is too.
  return control.title || control.validationMessage || "Check this and try again.";
}

function isControl(target: EventTarget): target is Control {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  );
}

/**
 * The one way a form reports a mistake the browser caught (audit C13): the
 * sentence goes under the field, and the first field that failed takes the
 * focus. The browser's bubble is refused, which also takes away the focus move
 * it made, so that is done here.
 *
 * The handlers go on the field's wrapper, in the capture phase: `invalid` does
 * not bubble, and a control's own `onInvalid` and `onChange` stay the caller's.
 */
function useBrowserRefusal() {
  const [refusal, setRefusal] = useState<string>();
  const wrapper = useRef<HTMLDivElement>(null);
  /** Take the sentence away once everything in the field would pass. */
  const settle = () => {
    if (refusal === undefined) return;
    const controls = wrapper.current?.querySelectorAll<Control>("input, select, textarea");
    if (Array.from(controls ?? []).every((control) => control.validity.valid)) {
      setRefusal(undefined);
    }
  };
  // After every draw, not only on a change: a value the form sets itself (a pick
  // from a list) raises no change event on the box.
  useEffect(settle);
  return {
    refusal,
    handlers: {
      ref: wrapper,
      onInvalidCapture: (event: SyntheticEvent) => {
        const control = event.target;
        if (!isControl(control)) return;
        event.preventDefault();
        setRefusal(fixFor(control));
        const first = Array.from(control.form?.elements ?? []).find(
          (other) => isControl(other) && other.willValidate && !other.validity.valid,
        );
        if (first !== control) return;
        // A field folded away ("More about her") cannot take the focus until it is shown.
        for (
          let fold = control.closest<HTMLDetailsElement>("details:not([open])");
          fold !== null;
          fold = fold.parentElement?.closest<HTMLDetailsElement>("details:not([open])") ?? null
        ) {
          fold.open = true;
        }
        control.focus();
      },
      // A box the form does not hold the value of draws nothing when it changes.
      onChangeCapture: settle,
    },
  };
}

export function Field({
  label,
  hint,
  error: given,
  required = false,
  hideLabel = false,
  children,
  className,
}: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const { refusal, handlers } = useBrowserRefusal();
  // The form's own word on the field comes first; the browser's refusal fills in.
  const error = given ?? refusal;

  // The error supersedes the hint rather than stacking with it: a field
  // showing both makes the reader work out which one is current.
  const describedBy = error !== undefined ? errorId : hint !== undefined ? hintId : undefined;

  return (
    <div
      className={["flex flex-col gap-1", className ?? ""].filter(Boolean).join(" ")}
      {...handlers}
    >
      <label htmlFor={id} className={hideLabel ? "sr-only" : "text-density font-medium text-ink"}>
        {label}
        {required ? (
          <>
            {" "}
            <span className="text-danger" aria-hidden="true">
              *
            </span>
            <span className="sr-only">(required)</span>
          </>
        ) : null}
      </label>

      {children({ id, describedBy, invalid: error !== undefined })}

      {error !== undefined ? (
        // Polite rather than assertive: a validation message that interrupts
        // mid-word is worse than one that waits for a pause.
        <p id={errorId} role="alert" aria-live="polite" className="text-sm text-danger">
          {error}
        </p>
      ) : hint !== undefined ? (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Every text control's box. Exported so a composite field (TagInput) is the same box. */
export const CONTROL_CLASS =
  "w-full min-h-target rounded-density border bg-panel px-3 text-density text-ink " +
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-action " +
  "disabled:cursor-not-allowed disabled:opacity-50";

/** Red border alone would say nothing to someone who cannot see it — hence aria-invalid. */
const borderFor = (invalid: boolean) => (invalid ? "border-danger" : "border-edge");

export interface TextInputProps
  extends
    Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className" | "required">,
    Omit<FieldProps, "children"> {
  /** Numbers that line up in a column — weights, tag numbers, straw counts. */
  readonly numeric?: boolean;
}

export function TextInput({
  label,
  hint,
  error,
  required,
  hideLabel,
  numeric = false,
  className,
  ...rest
}: TextInputProps) {
  // A box that asks for the decimal keypad takes decimals. Left to the browser a
  // number box steps by 1, and refuses a 2.5 ml dose or a 72.5 lb calf.
  const step =
    rest.type === "number" && rest.inputMode === "decimal" && rest.step === undefined
      ? { step: "any" }
      : {};
  return (
    <Field
      label={label}
      {...(hint === undefined ? {} : { hint })}
      {...(error === undefined ? {} : { error })}
      {...(required === undefined ? {} : { required })}
      {...(hideLabel === undefined ? {} : { hideLabel })}
      {...(className === undefined ? {} : { className })}
    >
      {({ id, describedBy, invalid }) => (
        <input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          required={required ?? false}
          className={[CONTROL_CLASS, borderFor(invalid), numeric ? "gf-numeric" : ""]
            .filter(Boolean)
            .join(" ")}
          {...step}
          {...rest}
        />
      )}
    </Field>
  );
}

export interface TextAreaProps
  extends
    Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id" | "className" | "required">,
    Omit<FieldProps, "children"> {}

export function TextArea({
  label,
  hint,
  error,
  required,
  hideLabel,
  className,
  ...rest
}: TextAreaProps) {
  return (
    <Field
      label={label}
      {...(hint === undefined ? {} : { hint })}
      {...(error === undefined ? {} : { error })}
      {...(required === undefined ? {} : { required })}
      {...(hideLabel === undefined ? {} : { hideLabel })}
      {...(className === undefined ? {} : { className })}
    >
      {({ id, describedBy, invalid }) => (
        <textarea
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          required={required ?? false}
          className={[CONTROL_CLASS, borderFor(invalid), "py-2"].join(" ")}
          {...rest}
        />
      )}
    </Field>
  );
}

export interface SelectOption {
  readonly value: string;
  readonly label: string;
}

export interface SelectProps
  extends
    Omit<SelectHTMLAttributes<HTMLSelectElement>, "id" | "className" | "required">,
    Omit<FieldProps, "children"> {
  readonly options: readonly SelectOption[];
  /** Shown as a disabled first row when nothing is chosen yet. */
  readonly placeholder?: string;
  /**
   * Off by default: the placeholder is a prompt that cannot be picked. A filter
   * turns it on, so its first row ("Every class", "All") is the way back to no
   * filter, the same as Clear filters.
   */
  readonly placeholderChoosable?: boolean;
}

export function Select({
  label,
  hint,
  error,
  required,
  hideLabel,
  options,
  placeholder,
  placeholderChoosable = false,
  className,
  ...rest
}: SelectProps) {
  return (
    <Field
      label={label}
      {...(hint === undefined ? {} : { hint })}
      {...(error === undefined ? {} : { error })}
      {...(required === undefined ? {} : { required })}
      {...(hideLabel === undefined ? {} : { hideLabel })}
      {...(className === undefined ? {} : { className })}
    >
      {({ id, describedBy, invalid }) => (
        <select
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          required={required ?? false}
          className={[CONTROL_CLASS, borderFor(invalid)].join(" ")}
          {...rest}
        >
          {placeholder === undefined ? null : (
            <option value="" disabled={!placeholderChoosable}>
              {placeholder}
            </option>
          )}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type"> {
  readonly label: string;
  readonly hint?: string;
  readonly error?: string;
}

/**
 * A checkbox, laid out label-beside-box rather than label-above.
 *
 * The whole row is the target, not just the 16px box — one-thumb logging in a
 * barn does not tolerate a 16px hit area, and the density tokens set the row's
 * height the same way they set every other control's.
 */
export function Checkbox({ label, hint, error: given, className, ...rest }: CheckboxProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const { refusal, handlers } = useBrowserRefusal();
  const error = given ?? refusal;
  const describedBy = error !== undefined ? errorId : hint !== undefined ? hintId : undefined;

  return (
    <div
      className={["flex flex-col gap-1", className ?? ""].filter(Boolean).join(" ")}
      {...handlers}
    >
      {/*
        The whole bordered row is the target, and it is 44px tall on its own:
        the box is drawn at 24px inside it, so the thing a thumb lands on is
        the thing the eye sees as a control (it was a 20px box floating in a
        bare label that looked like text).
      */}
      <label
        htmlFor={id}
        className={[
          "flex min-h-target cursor-pointer select-none items-center gap-3 rounded-density border border-edge bg-panel px-3",
          "text-density text-ink hover:bg-canvas has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-action",
          rest.disabled ? "cursor-not-allowed opacity-50" : "",
        ].join(" ")}
      >
        <input
          id={id}
          type="checkbox"
          aria-describedby={describedBy}
          aria-invalid={error !== undefined}
          // The box is 24px and sits inside the row's padding. The row is the
          // 44px target: its label toggles the box, so the box needs no hit
          // area of its own. (Padding and a negative margin on the box itself
          // pulled it hard against the row's left edge.)
          className="m-0 size-6 shrink-0 accent-[var(--gf-action)]"
          {...rest}
        />
        {label}
      </label>

      {error !== undefined ? (
        <p id={errorId} role="alert" aria-live="polite" className="text-sm text-danger">
          {error}
        </p>
      ) : hint !== undefined ? (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * A select's options from a list of stored values, labeled for people.
 *
 * The domain spells its choices the way the database stores them —
 * `subcutaneous`, `off_site`, `stillborn` — and a select that showed those as
 * they are read like a form nobody had finished. Lowercase words get a capital
 * and spaces; anything already cased (`AI`, `ET`, a breed's name) is left
 * exactly as written, because its casing is part of what it says.
 */
export function toOptions<T extends string>(
  values: readonly T[],
): { readonly value: T; readonly label: string }[] {
  return values.map((value) => ({ value, label: optionLabel(value) }));
}

export function optionLabel(value: string): string {
  if (value !== value.toLowerCase()) return value;
  const spaced = value.replace(/_/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
