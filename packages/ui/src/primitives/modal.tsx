"use client";

import { useCallback, useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import { X } from "@phosphor-icons/react/dist/ssr";

/**
 * A dialog for anything that is not a confirmation (spec §8).
 *
 * The confirmation dialog was made a real modal because rendering it inline
 * put the most important safety surface in the app below the fold of whatever
 * screen you were already on. Editors have the same problem for a duller
 * reason: an edit form that opens at the top of a long list, when the row you
 * clicked is near the foot of it, appears to do nothing at all. That is
 * exactly how the ancestors editor was reported.
 *
 * Same shell as the confirmation on purpose — bottom-anchored on a phone,
 * centered on a laptop, its own scroll, above everything. A dialog centered in a
 * tall phone screen puts its buttons where a thumb has to stretch.
 *
 * Built on the platform `<dialog>` and `showModal()`. That is where the top
 * layer, the backdrop, the Escape key, the focus trap and an inert page behind
 * all come from — this used to be a div at `z-index: 40` that hand-rolled four
 * of those five and deliberately went without the focus trap, which meant Tab
 * walked straight out of an open editor and into the list behind it.
 *
 * `placement="side"` is for a form over a list it is about. Centering an editor
 * covers the rows somebody is copying a tag number off; arriving from the right
 * keeps them in view. On a phone both placements are the same bottom sheet,
 * because there is no room beside anything.
 */

export interface ModalProps {
  readonly title: string;
  /** Sits under the title, in the muted voice. */
  readonly description?: string | undefined;
  readonly onClose: () => void;
  readonly children: ReactNode;
  /** Wider, for a form with two columns in it. Ignored when placed to the side. */
  readonly size?: "regular" | "wide";
  /**
   * Centered over the page, or arriving from the right beside it.
   *
   * Side for anything editing a row of a list still worth seeing; centered for
   * everything else. Top is centered across but hung from near the top, for a
   * box whose height changes as it is typed in (search): it grows downward
   * instead of jumping. On a phone all three are a bottom sheet.
   */
  readonly placement?: "center" | "side" | "top";
  readonly footer?: ReactNode;
}

export function Modal({
  title,
  description,
  onClose,
  children,
  size = "regular",
  placement = "center",
  footer,
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  /** What had focus before the dialog took it. */
  const opener = useRef<Element | null>(null);

  // `showModal()` rather than the `open` attribute: only the method call puts
  // the dialog in the top layer and makes the rest of the page inert. The
  // attribute renders it in place, still in the flow, which is the problem a
  // dialog exists to solve.
  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    // Read before `showModal()`, which moves focus inside. Never an element of
    // the dialog's own: a second run of this effect finds focus already in it.
    const active = document.activeElement;
    if (active !== null && !element.contains(active)) opener.current = active;
    if (!element.open) element.showModal();

    // `showModal()` puts focus on the first focusable descendant, which here is
    // the Close button — so a screen reader opens an editor by announcing the
    // way out of it. Focusing the dialog itself instead means the title is read
    // first and the next Tab lands on the first field. A form whose one job is
    // a figure (a meter reading) marks that field `data-autofocus` and starts there.
    (element.querySelector<HTMLElement>("[data-autofocus]") ?? element).focus();

    // A dialog taken off the page by its caller (not by `close()`) leaves focus
    // on the body, and the next Tab starts from the top of the page. Back to
    // what opened it, unless the caller has already put focus somewhere.
    return () => {
      const lost = document.activeElement === null || document.activeElement === document.body;
      const from = opener.current;
      if (lost && from instanceof HTMLElement && from.isConnected) from.focus();
    };
  }, []);

  // The page behind must not scroll under the dialog. `showModal()` makes the
  // page inert to *interaction* but not to scrolling, and on a phone a page
  // that scrolls behind an open editor reads as the editor sliding away.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // Escape fires `cancel`, not `close`, and the default would shut the dialog
  // without telling the caller — leaving the state that opened it untouched
  // and the editor impossible to reopen.
  const onCancel = useCallback(
    (event: React.SyntheticEvent<HTMLDialogElement>) => {
      event.preventDefault();
      onClose();
    },
    [onClose],
  );

  return (
    <dialog
      ref={dialog}
      onCancel={onCancel}
      onClose={onClose}
      tabIndex={-1}
      // Redundant on a dialog opened with `showModal()`, which is modal by
      // definition — but stated anyway, because it is the one part of that
      // promise a test can actually hold us to.
      aria-modal="true"
      aria-labelledby={titleId}
      {...(description === undefined ? {} : { "aria-describedby": descriptionId })}
      // Clicking the backdrop closes. A click on the backdrop is a click on the
      // dialog element itself — anything inside stops at a child — and it is
      // checked on mousedown against the target so a text selection dragged
      // past the panel edge does not throw the form away.
      onMouseDown={(event) => {
        if (event.target === dialog.current) onClose();
      }}
      className={[
        "gf-modal m-0 max-h-none max-w-none border-0 bg-transparent p-0 text-ink",
        placement === "side"
          ? "gf-modal--side"
          : placement === "top"
            ? "gf-modal--center gf-modal--top"
            : "gf-modal--center",
        "backdrop:bg-ink/50",
      ].join(" ")}
    >
      <div
        className={[
          "gf-modal-panel flex flex-col gap-density overflow-hidden",
          "border-rule bg-panel p-density text-ink outline-none",
          placement === "side" ? "" : size === "wide" ? "sm:max-w-3xl" : "sm:max-w-xl",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <div className="flex shrink-0 items-start justify-between gap-density">
          <div className="flex flex-col gap-1">
            <h2 id={titleId}>{title}</h2>
            {description === undefined ? null : (
              <p id={descriptionId} className="text-density text-muted">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-density text-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-action"
          >
            <X aria-hidden size={20} />
          </button>
        </div>

        {/*
          Only the body scrolls. The title above and the buttons below stay
          put, so Save is on screen however long the form is (audit B24). The
          negative margin gives the scroller the panel's own padding back, so a
          field's focus ring is not cut off at its edge.
        */}
        <div className="gf-modal-body -mx-density -my-1 flex min-h-0 flex-1 flex-col gap-density overflow-y-auto px-density py-1">
          {children}
        </div>

        {footer === undefined ? null : (
          <div className="flex shrink-0 flex-wrap gap-2 border-t border-rule pt-density">
            {footer}
          </div>
        )}
      </div>
    </dialog>
  );
}
