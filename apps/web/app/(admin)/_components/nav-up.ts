import {
  LOG_HREF,
  NAV,
  SETTINGS_HREF,
  SUB_SECTIONS,
  UTILITY,
  VIEW_GROUPS,
  allNavRoutes,
  destinationFor,
  sectionFor,
} from "@/app/(admin)/_components/nav-groups";

/**
 * The way up (spec §8): every page but a room's own landing names the page it
 * sits under, and goes there (Eli, 2026-12-01: never get stuck on a page).
 *
 * It used to be a trail of where you had been, which put "‹ Weights" on the
 * ZNT page because Weights was the last thing opened. A parent never changes
 * with how you arrived, so the link always reads the same and always leads
 * somewhere you can recognize:
 *
 *   a record (a cow, a machine)     → its section       ‹ Cattle
 *   a section or one of its tabs    → its room          ‹ Animals
 *   the gear's pages                → Settings          ‹ Settings
 *   Settings itself                 → Today             ‹ Today
 *   anything the nav has not heard of → the nearest page above it that it has
 *
 * Pure, so the rules are pinned by a test rather than by clicking around.
 */

export interface Parent {
  readonly href: string;
  readonly label: string;
}

const TODAY: Parent = { href: "/admin", label: "Today" };

/** Every page the nav names, with the name it gives it. */
const LABELS: ReadonlyMap<string, string> = new Map(
  [
    ...Object.values(SUB_SECTIONS).flat(),
    ...UTILITY,
    ...NAV.flatMap((destination) => destination.sections),
    ...NAV,
  ].map((item) => [item.href, item.label] as const),
);

const KNOWN = new Set(allNavRoutes());

/** Is this route a tab of its section (or the section itself)? */
function isTabOf(section: string, pathname: string): boolean {
  if (pathname === section) return true;
  if ((SUB_SECTIONS[section] ?? []).some((sub) => sub.href === pathname)) return true;
  return (VIEW_GROUPS[section] ?? []).some((group) =>
    group.views.some((view) => view.href === pathname),
  );
}

/** The first two segments, `/admin/cattle`: which family of pages an address is in. */
function familyOf(pathname: string): string {
  return `/${pathname.split("/").filter(Boolean).slice(0, 2).join("/")}`;
}

/**
 * Where Back goes for a record opened from somewhere else (Eli, 2026-12-05: a
 * cow opened from a customer's page took him to Animals, not back to the
 * customer). Only a record page (an address the nav does not list) heeds
 * where it was opened from, and only when that page is in another family: two
 * cows that each led to the other would otherwise trap Back in a loop. Any
 * other case falls back to the parent, which is what keeps every page
 * leavable.
 */
export function originFor(pathname: string, origin: string | undefined): Parent | undefined {
  if (origin === undefined || KNOWN.has(pathname)) return undefined;
  if (!origin.startsWith("/admin") || origin === pathname) return undefined;
  if (origin === LOG_HREF || origin.startsWith(`${LOG_HREF}/`)) return undefined;
  // Today is a room a cow is reached from, not a place she was opened from: from
  // a herd row her way up is her herd, not "Today".
  if (origin === TODAY.href) return undefined;
  if (familyOf(origin) === familyOf(pathname)) return undefined;
  const label =
    LABELS.get(origin) ??
    (origin.startsWith("/admin/customers/") ? "Customer" : parentOf(origin)?.label);
  return { href: origin, label: label ?? "Back" };
}

/**
 * The surfaces outside the admin rail: the customer portal, the barn kiosk,
 * the breeder and sitter boards, and the public pages. Each is a tree of
 * addresses, and the way up is the nearest ancestor that is a page of its own.
 *
 * A room (a surface's front door) has no way up. Everything else climbs one
 * step at a time until it finds a labelled address, which is what keeps every
 * page leavable without naming each one: `/account/animals/x/edit` climbs to
 * Animals, `/kiosk/pen-board` to Kiosks.
 */
const SURFACE_ROOMS = new Set([
  "/",
  "/login",
  "/book",
  "/account",
  "/kiosk",
  "/sitter",
  "/breeder",
]);

const SURFACE_LABELS: ReadonlyMap<string, string> = new Map([
  ["/", "Home"],
  ["/login", "Sign in"],
  ["/book", "Book"],
  ["/account", "Account"],
  ["/account/animals", "My cattle"],
  ["/account/requests", "Requests"],
  ["/kiosk", "Kiosks"],
  ["/sitter", "Sitter"],
  ["/breeder", "Breeder"],
]);

/** Pages whose way up is not their address's nearest ancestor. */
const SURFACE_OVERRIDES: ReadonlyMap<string, Parent> = new Map([
  ["/signup", { href: "/login", label: "Sign in" }],
  ["/invite", { href: "/login", label: "Sign in" }],
  ["/offline", { href: "/", label: "Home" }],
]);

/** The way up for a page outside `/admin`. Pure, so the route test can call it for every page. */
export function surfaceParentOf(pathname: string): Parent | undefined {
  const address = `/${pathname.split("/").filter(Boolean).join("/")}`;
  if (SURFACE_ROOMS.has(address)) return undefined;
  const override = [...SURFACE_OVERRIDES].find(
    ([key]) => address === key || address.startsWith(`${key}/`),
  );
  if (override !== undefined) return override[1];

  const segments = address.split("/").filter(Boolean);
  for (let length = segments.length - 1; length >= 0; length -= 1) {
    const candidate = length === 0 ? "/" : `/${segments.slice(0, length).join("/")}`;
    const label = SURFACE_LABELS.get(candidate);
    if (label !== undefined) return { href: candidate, label };
  }
  return { href: "/", label: "Home" };
}

/**
 * Tabs whose way up is their section's own page rather than the room. The
 * generic rule (a tab goes to its room) is right for most tabs; these three
 * sit under a section page that is their real home (Eli: a map is a pasture
 * page, the equipment goals and buying are the fleet's).
 */
const TAB_PARENTS: ReadonlyMap<string, string> = new Map([
  ["/admin/map", "/admin/pastures"],
  ["/admin/equipment/roadmap", "/admin/equipment"],
  ["/admin/equipment/candidates", "/admin/equipment"],
]);

/**
 * Chores is a board Today links to ("Open chores", "All chores"), and it is
 * also one of the gear's tabs. Opened from the gear it goes back there; opened
 * any other way (the link on Today, a bookmark) it goes back to Today.
 */
const CHORES_HREF = "/admin/chores";

export function parentOf(pathname: string, origin?: string): Parent | undefined {
  if (!pathname.startsWith("/admin")) return surfaceParentOf(pathname);
  const opened = originFor(pathname, origin);
  if (opened !== undefined) return opened;
  // The log closes back to Today; the page it was opened from is `origin`, above.
  if (pathname === LOG_HREF || pathname.startsWith(`${LOG_HREF}/`)) return TODAY;
  if (NAV.some((destination) => destination.href === pathname)) return undefined;

  if (pathname === SETTINGS_HREF) return TODAY;

  if (pathname === CHORES_HREF) {
    const fromGear =
      origin !== undefined && (origin === SETTINGS_HREF || origin.startsWith(`${SETTINGS_HREF}/`));
    return fromGear ? { href: SETTINGS_HREF, label: "Settings" } : TODAY;
  }

  const tabParent = TAB_PARENTS.get(pathname);
  if (tabParent !== undefined) {
    return { href: tabParent, label: LABELS.get(tabParent) ?? "Back" };
  }

  const destination = destinationFor(pathname);
  const section = sectionFor(pathname);
  if (section !== undefined) {
    if (isTabOf(section.href, pathname)) {
      if (destination !== undefined) return { href: destination.href, label: destination.label };
      // One of the gear's own pages.
      return { href: SETTINGS_HREF, label: "Settings" };
    }
    // A record, under the list that owns it: a bull plan under Plans, a cow
    // under Cattle (whose own list is its first tab).
    const owner = (SUB_SECTIONS[section.href] ?? []).find(
      (sub) => sub.href !== section.href && (sub.owns ?? []).some((p) => pathname.startsWith(p)),
    );
    return owner === undefined
      ? { href: section.href, label: section.label }
      : { href: owner.href, label: owner.label };
  }

  // Not in the nav at all: the nearest address above it that is.
  const segments = pathname.split("/").filter(Boolean);
  for (let length = segments.length - 1; length >= 1; length -= 1) {
    const candidate = `/${segments.slice(0, length).join("/")}`;
    if (KNOWN.has(candidate)) return { href: candidate, label: LABELS.get(candidate) ?? "Back" };
  }
  return TODAY;
}

/** The label after the chevron, short. */
export function backLabel(title: string | undefined, fallback: string): string {
  const text = title?.trim() ?? "";
  if (text === "") return fallback;
  return text.length > 32 ? `${text.slice(0, 31)}…` : text;
}
