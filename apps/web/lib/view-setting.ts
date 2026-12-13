/**
 * The saved Simple or Full setting (design requirements 2026-12-10, section 1:
 * "each person has a saved Simple or Full setting, and it sets their view").
 *
 * Full is the app as it is. Simple is the old hand's view: the breeding, the
 * feed on the shelf and the house list. A link always opens on Simple, so the
 * setting is only ever asked of somebody who signs in, and it decides one
 * thing: where Today sends them.
 *
 * shortcut: kept in a cookie on the device, as Appearance is, and carrying
 * whose choice it is, so it does not follow a person to a second device; move
 * it to the users table when somebody asks for that.
 *
 * No imports: the middleware reads this on the Edge runtime.
 */

export const VIEW_COOKIE = "gf-view";
export const VIEW_SETTINGS = ["full", "simple"] as const;
export type ViewSetting = (typeof VIEW_SETTINGS)[number];

/** A year: a setting nobody has to choose again. */
export const VIEW_COOKIE_MAX_AGE = 365 * 24 * 60 * 60;

/** What the cookie holds: the view, and whose choice it was. */
export function viewCookieValue(view: ViewSetting, actorId: string): string {
  return `${view}:${actorId}`;
}

/**
 * The view this person saved on this device. Anything else is Full: no cookie,
 * a cookie somebody else left on a shared tablet, or a value nobody wrote.
 */
export function savedView(cookie: string | undefined, actorId: string): ViewSetting {
  return cookie === viewCookieValue("simple", actorId) ? "simple" : "full";
}
