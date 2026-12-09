/**
 * Open on the screen you left, not on a skeleton.
 *
 * The service worker already hands back the document at once (`app/sw.ts`),
 * and every screen reads its records from IndexedDB rather than the server.
 * But between those two the phone still has to parse and run the app's
 * JavaScript, hydrate, open the database and read it, and until that is done
 * every page draws its loading skeleton. On a phone that is a second or more
 * of gray bars on every single open, which reads as the app loading from
 * scratch even though everything it is about to show is already on the
 * device.
 *
 * So when the app is put away, the screen as it stands is saved; when it is
 * opened again on the same page, an inline script paints that copy over the
 * page before anything else has run. It is a picture, not the app: inert,
 * hidden from assistive tech, and lifted the moment the real page has its
 * data (or the first time somebody touches it). Sync starts on open as it
 * always has, so whatever changed elsewhere arrives seconds later in the real
 * page underneath.
 *
 * Plain functions over a minimal DOM shape, so the save and the rules about
 * what may be saved are testable without a browser.
 */

/**
 * Where snapshots live: one per screen, for the last few screens visited.
 *
 * Per screen rather than "the last one", because the home-screen icon opens
 * the start page (`/admin`) while the screen somebody put the phone down on
 * is usually somewhere else. Keeping the start page's own copy beside the
 * last few is what makes the common open — tap the icon — paint at once.
 */
export const SNAPSHOT_KEY_PREFIX = "gf:open-snapshot:";

/** How many screens keep a snapshot, per surface. */
export const SNAPSHOT_KEEP = 4;

/** The overlay's element id, shared by the boot script and the handoff. */
export const SNAPSHOT_OVERLAY_ID = "gf-open-snapshot";

/**
 * A snapshot older than this is not painted.
 *
 * Two days: a phone opened every morning always gets one, and a screen nobody
 * has looked at for a week opens on a skeleton rather than on a picture of a
 * week ago that then rearranges itself.
 */
export const SNAPSHOT_MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000;

/**
 * Larger than this is not saved.
 *
 * localStorage is about 5 MB per origin, shared with everything else the app
 * keeps there (sync cursors among them). A long herd list is ~300 KB of HTML;
 * this leaves room for that and keeps a runaway page from evicting the rest.
 */
export const SNAPSHOT_MAX_CHARS = 1_500_000;

/** The longest the picture may stay up if the page never settles. */
export const SNAPSHOT_MAX_HOLD_MS = 6_000;

export interface OpenSnapshot {
  /** Path and query it was taken on; painted only when the same one opens. */
  readonly path: string;
  /** Epoch ms. */
  readonly at: number;
  readonly html: string;
}

/**
 * Whose copies these are: the surface and the signed-in actor.
 *
 * The actor is part of it so a picture is only ever painted for the person
 * (or barn screen) it was taken from. Somebody signing in on a phone another
 * person used never sees that person's last screen, even for a moment.
 */
export function snapshotScope(surface: string, actorId: string): string {
  return `${surface}:${actorId}`;
}

/** The stored copy of one screen. */
export function snapshotKey(scope: string, path: string): string {
  return `${SNAPSHOT_KEY_PREFIX}${scope}:${path}`;
}

/** The list of screens that have a copy, most recent first. */
export function snapshotIndexKey(scope: string): string {
  return `${SNAPSHOT_KEY_PREFIX}${scope}`;
}

/** Every snapshot key in a storage, for clearing them all at sign-out. */
export function snapshotKeysIn(storage: {
  readonly length: number;
  key(index: number): string | null;
}): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key !== null && key.startsWith(SNAPSHOT_KEY_PREFIX)) keys.push(key);
  }
  return keys;
}

/**
 * Put `path` at the front of the index, and say which copies fall off the end.
 *
 * A malformed index (another build's shape, a hand edit) starts over rather
 * than throwing: losing a few pictures costs one skeleton each.
 */
export function rememberPath(
  index: unknown,
  path: string,
  keep: number = SNAPSHOT_KEEP,
): { readonly index: readonly string[]; readonly evict: readonly string[] } {
  const known = Array.isArray(index)
    ? index.filter((entry): entry is string => typeof entry === "string")
    : [];
  const next = [path, ...known.filter((entry) => entry !== path)];
  return { index: next.slice(0, keep), evict: next.slice(keep) };
}

/** What a snapshot may be taken from. */
export interface SnapshotSource {
  readonly outerHTML: string;
  querySelector(selector: string): unknown;
}

/**
 * Whether the screen is worth saving.
 *
 * Not while anything on it is still loading: a saved skeleton would paint the
 * very thing this exists to skip, and then hold it up until the real page
 * caught up. Not a page with the snapshot itself still inside it, either.
 */
export function maySnapshot(surface: SnapshotSource): boolean {
  return (
    surface.querySelector('[aria-busy="true"]') === null &&
    surface.querySelector(`#${SNAPSHOT_OVERLAY_ID}`) === null
  );
}

/**
 * The surface's HTML, made safe to paint as a picture.
 *
 * Scripts out (they would not run from `innerHTML`, but there is no reason to
 * carry them), and ids out so the copy never duplicates an id the live page is
 * about to render — a label pointing at the picture's input instead of the
 * real one is the kind of bug nobody would find.
 */
export function cleanSnapshotHtml(html: string): string {
  return (
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
      // One `main` and one surface on the page, ever: the picture's copies are
      // renamed so nothing that looks for "the main element" or "the admin
      // surface" (a test, a skip link, the keeper below) can land on the picture.
      // `globals.css` styles `data-snapshot-surface` the same as the real one.
      .replace(/<main\b/gi, "<div")
      .replace(/<\/main>/gi, "</div>")
      .replace(/\sdata-surface="/gi, ' data-snapshot-surface="')
      .replace(/\s(id|for|aria-labelledby|aria-describedby|aria-controls)="[^"]*"/gi, "")
  );
}

/** Build the record to store, or undefined when this screen should not be saved. */
export function takeSnapshot(
  surface: SnapshotSource,
  path: string,
  now: number,
): OpenSnapshot | undefined {
  if (!maySnapshot(surface)) return undefined;
  const html = cleanSnapshotHtml(surface.outerHTML);
  if (html.length > SNAPSHOT_MAX_CHARS) return undefined;
  return { path, at: now, html };
}

/** Whether a stored snapshot should be painted for this open. */
export function shouldPaint(
  snapshot: Partial<OpenSnapshot> | undefined,
  path: string,
  now: number,
): snapshot is OpenSnapshot {
  return (
    snapshot !== undefined &&
    typeof snapshot.html === "string" &&
    snapshot.html !== "" &&
    snapshot.path === path &&
    typeof snapshot.at === "number" &&
    now - snapshot.at >= 0 &&
    now - snapshot.at < SNAPSHOT_MAX_AGE_MS
  );
}

/**
 * The inline script that paints the picture, for a surface's layout.
 *
 * Runs while the document is still being parsed, from inside the surface's own
 * element, so the copy is on screen before the skeleton under it has painted.
 * It mirrors `shouldPaint` (kept in step by `tests/open-snapshot.test.ts`,
 * which runs this string). Everything is in a try: no storage, a private
 * window or bad JSON simply means no picture.
 */
export function snapshotBootScript(scope: string): string {
  return (
    `try{var p=location.pathname+location.search,r=localStorage.getItem(${JSON.stringify(snapshotKey(scope, ""))}+p);` +
    `if(r){var s=JSON.parse(r),n=Date.now();` +
    `if(s&&typeof s.html==="string"&&s.html&&s.path===p&&typeof s.at==="number"&&n-s.at>=0&&n-s.at<${SNAPSHOT_MAX_AGE_MS}){` +
    `var d=document.createElement("div");d.id=${JSON.stringify(SNAPSHOT_OVERLAY_ID)};` +
    `d.setAttribute("aria-hidden","true");` +
    `d.style.cssText="position:fixed;inset:0;z-index:2147483000;overflow:hidden;background:var(--gf-canvas);transition:opacity .15s ease-out";` +
    `var i=document.createElement("div");i.setAttribute("inert","");i.style.pointerEvents="none";` +
    // Mounted on <html>, not <body>: this runs while the body is still being
    // parsed, so a child added to it here lands between React's own body
    // children (before the trailing RSC scripts) and React hydrates that body
    // against a node it never rendered. <html> is the element after <body>,
    // and the overlay is position:fixed, so nothing about how it is drawn changes.
    `i.innerHTML=s.html;d.appendChild(i);document.documentElement.appendChild(d);` +
    // crud-guard: allow-unconfirmed — a touch lifts the picture of the screen, nothing persisted
    `d.addEventListener("pointerdown",function(){d.remove()},{once:true})}}}catch(e){}`
  );
}
