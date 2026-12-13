import type { MouseEvent } from "react";

/**
 * Go to a part of this page from a `#hash` link, without a history entry.
 *
 * Left alone, a bare `#hash` link makes the browser add an entry that the
 * app's router did not write. Coming Back to that entry from another page
 * changes the address and leaves the other page on the screen. So the jump is
 * a scroll and a move of focus, and the address stays as it was.
 *
 * Put it on the link's `onClick`; the `href` stays, so the link still says
 * where it goes and still works before the page's script has loaded.
 */
export function jumpTo(event: MouseEvent<HTMLAnchorElement>): void {
  // A new tab or window is the browser's to open.
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const id = decodeURIComponent(event.currentTarget.hash.slice(1));
  const target = id === "" ? null : document.getElementById(id);
  if (target === null) return;

  event.preventDefault();
  // Optional call: jsdom has no scrollIntoView.
  target.scrollIntoView?.({ block: "start" });
  // Focus goes too, so a keyboard or a screen reader carries on from there.
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
}
