"use client";

import { Plus } from "@phosphor-icons/react/dist/ssr";

import type { ButtonHTMLAttributes, ReactNode } from "react";

import { buttonClass, type ButtonVariant } from "./button-styles.js";

/**
 * The button (spec §8).
 *
 * Every variant is at least `min-h-target` tall, which is 36px on a laptop,
 * 44px on a phone, and 64px on a kiosk — the density tokens decide, so a
 * button written once is right on all three. Nothing here names a theme or a
 * surface.
 *
 * `danger` is a colour, not a confirmation. Destructive actions still route
 * through `useConfirmDelete` (§4.5 clause 3); a red button that fires on one
 * tap is exactly what that clause exists to prevent.
 */

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  /** Fill the width of its container — the default on a phone form. */
  readonly block?: boolean;
  /** Shown in place of the label while an action is in flight. */
  readonly busy?: boolean;
  readonly children?: ReactNode;
}

export function Button({
  variant = "secondary",
  block = false,
  busy = false,
  disabled,
  className,
  children,
  type = "button",
  onClick,
  ...rest
}: ButtonProps) {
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
