"use client";

import { Plus } from "@phosphor-icons/react/dist/ssr";

import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

import { buttonClass, type ButtonVariant } from "./button-styles.js";
import { useOptionalToast } from "./toast.js";

/**
 * The button (spec §8).
 *
 * Every variant is at least `min-h-target` tall, which is 36px on a laptop,
 * 44px on a phone, and 64px on a kiosk — the density tokens decide, so a
 * button written once is right on all three. Nothing here names a theme or a
 * surface.
 *
 * `danger` is a color, not a confirmation. Destructive actions still route
 * through `useConfirmDelete` (§4.5 clause 3); a red button that fires on one
 * tap is exactly what that clause exists to prevent.
 */

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  /** Fill the width of its container — the default on a phone form. */
  readonly block?: boolean;
  /** Shown in place of the label while an action is in flight. */
  readonly busy?: boolean;
  /**
   * Why it is disabled, said whenever `disabled` is true (AI-R25). The
   * button then stays in reach — hover shows the reason, a screen reader
   * reads it — and the press does nothing.
   */
  readonly why?: string | undefined;
  readonly children?: ReactNode;
}

export function Button({
  variant = "secondary",
  block = false,
  busy = false,
  disabled,
  why,
  className,
  children,
  type = "button",
  onClick,
  ...rest
}: ButtonProps) {
  const reasonId = useId();
  // A phone has no hover: a tap on a button that is off says why, in words —
  // in a toast where there is one, so nothing in a tight row is pushed aside.
  const toast = useOptionalToast();
  const [told, setTold] = useState(false);
  const blocked = (disabled ?? false) && why !== undefined && why !== "";
  // Said for this spell of being off only: once on again, the next spell starts quiet.
  if (!blocked && told) setTold(false);
  if (blocked) {
    const describedBy = rest["aria-describedby"];
    return (
      <>
        <button
          type={type}
          // The look of `disabled:`, which an aria-disabled button does not match.
          className={buttonClass(variant, {
            block,
            className: `cursor-not-allowed opacity-50 ${className ?? ""}`.trim(),
          })}
          title={why}
          {...rest}
          aria-disabled
          aria-describedby={describedBy === undefined ? reasonId : `${describedBy} ${reasonId}`}
          // A disabled submit must not submit: `aria-disabled` alone would.
          onClick={(event) => {
            event.preventDefault();
            // A toast paints under an open dialog, so inside one the reason is said in place.
            if (toast === undefined || event.currentTarget.closest("dialog") !== null)
              setTold(true);
            else toast.show({ message: why ?? "", key: "why-off" });
          }}
        >
          {children}
        </button>
        <span id={reasonId} className={told ? "self-center text-sm text-muted" : "sr-only"}>
          {why}
        </span>
      </>
    );
  }
  return (
    <button
      // Defaulting to "button": a bare <button> inside a form submits it, and
      // a row-action button that reloads the page is a bug people report as
      // "it lost my work".
      type={type}
      className={buttonClass(variant, { block, ...(className === undefined ? {} : { className }) })}
      disabled={disabled ?? false}
      // Busy is announced rather than disabled: a control that vanishes from
      // the tab order mid-action throws a screen reader out of the place it
      // was. The click is dropped instead.
      aria-disabled={busy || (disabled ?? false)}
      aria-busy={busy}
      onClick={busy ? undefined : onClick}
      {...rest}
    >
      {children}
    </button>
  );
}

/**
 * The plus on every "add" control: Phosphor's bold plus, sized in `em` so it
 * follows the label beside it whatever face the density loaded.
 */
export function PlusIcon({
  size = "1.05em",
  className,
}: {
  readonly size?: string | number;
  readonly className?: string;
}) {
  return (
    <Plus
      aria-hidden
      focusable="false"
      size={size}
      weight="bold"
      className={["shrink-0", className ?? ""].filter(Boolean).join(" ")}
    />
  );
}
