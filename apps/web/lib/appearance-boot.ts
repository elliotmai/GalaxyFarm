/**
 * Where a device keeps its light or dark choice, and the script that applies
 * it before the first paint.
 *
 * Not a client module, on purpose. The admin layout is a server component, and
 * a value it imports from a "use client" file is not the value: it is a
 * reference the browser fills in once that file's chunk has loaded. The
 * `<script>` that carried this text therefore reached React as a child still
 * waiting on its data. React replays the element such a child sits in, and
 * replaying an element while hydrating is React #418: the whole document
 * redrawn and the opening picture dropped, on some opens and not others.
 * From here the text is a plain string in the page (see
 * `tests/guards/server-client-values.test.ts`).
 */
export const APPEARANCE_KEY = "gf-appearance";

/**
 * Run before the first paint, inline in the layout, so a device set to dark
 * does not flash white on every page load while React hydrates.
 */
export const APPEARANCE_BOOT_SCRIPT = `try{var a=localStorage.getItem(${JSON.stringify(
  APPEARANCE_KEY,
)});var t=a==="dark"?"flying-night":a==="device"?"flying-auto":"flying-day";var s=document.currentScript&&document.currentScript.parentElement;if(s)s.setAttribute("data-theme",t)}catch(e){}`;
