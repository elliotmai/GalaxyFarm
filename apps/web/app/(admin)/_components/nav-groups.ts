/**
 * The shape of the admin nav (spec §7, §8).
 *
 * Four rooms that never change: Today, Animals, Places, Business (Eli,
 * 2026-12-01; Farm became Places with the look settled 2026-12-11). On a phone
 * the bar along the bottom is Today, Animals, Places and Log (`PHONE_TABS`),
 * and Business is in the More menu on the navy bar. The farm will grow — a bigger herd, more flocks, pigs, a hay
 * field, a second business — and every one of those arrives as a card inside
 * a room, never as a new tab. Settings is the gear in the top bar, and Log is
 * a button beside search, so neither costs a tab.
 *
 * Each room opens on a page of cards (`href`). A card opens a section, and a
 * section draws at most one row of its own tabs (`SUB_SECTIONS`, or the
 * groups in `VIEW_GROUPS` with their views as pills). There is no row of
 * sibling sections above it: the room's page is how you go sideways, and the
 * Up link (`parentOf` in `nav-up.ts`) is how you get back to it.
 *
 * Split from the components so it can be read as data, and so a test can
 * assert every route is still reachable from one place or another.
 */

import { isAnimalHome, type AnimalHome } from "@/lib/last-species";

export interface NavItem {
  readonly href: string;
  readonly label: string;
  /**
   * Routes that should light this item up as well as its own.
   *
   * `/admin/cattle/01ARZ…` is the herd list's child, and a nav that goes dark
   * the moment you open a cow makes the app feel like it lost you.
   */
  readonly owns?: readonly string[];
}

export interface NavDestination extends NavItem {
  /** The sections, each a card on the room's own page. */
  readonly sections: readonly NavItem[];
}

/** The four rooms, in bar order. */
export const NAV: readonly NavDestination[] = [
  {
    href: "/admin",
    label: "Today",
    sections: [{ href: "/admin", label: "Today" }],
  },
  {
    // A card per herd or flock. A new species is a new card, not a new tab.
    href: "/admin/animals",
    label: "Animals",
    sections: [
      { href: "/admin/cattle", label: "Cattle", owns: ["/admin/cattle/"] },
      { href: "/admin/horses", label: "Horses", owns: ["/admin/horses/"] },
      // `owns`: a flock's own page (`/admin/chickens/flock/<name>`) sits in
      // Chickens, and as a record page draws no strips (see `SectionStrip`).
      { href: "/admin/chickens/flock", label: "Chickens", owns: ["/admin/chickens/flock/"] },
      // Dogs owns the pets' own pages (`/admin/pets/<name>`), cats and
      // reptiles included: they share one address space.
      { href: "/admin/pets/dogs", label: "Dogs", owns: ["/admin/pets/"] },
      { href: "/admin/pets/cats", label: "Cats" },
      { href: "/admin/pets/reptiles", label: "Reptiles" },
    ],
  },
  {
    // The land and what the place runs on. A hay field joins as a card. The
    // address stays `/admin/farm`: links and the page's own name are unchanged.
    href: "/admin/farm",
    label: "Places",
    sections: [
      { href: "/admin/pastures", label: "Pastures & pens" },
      { href: "/admin/feed", label: "Feed & supplies" },
      { href: "/admin/equipment", label: "Equipment", owns: ["/admin/equipment/"] },
      { href: "/admin/garden", label: "Garden" },
      { href: "/admin/reports", label: "Money" },
    ],
  },
  {
    // Work done for other people: ZNT breeding (Dad's) and GLXY show prep
    // (Eli's). One customer list between them.
    href: "/admin/business",
    label: "Business",
    sections: [
      { href: "/admin/customers", label: "Customers", owns: ["/admin/customers/"] },
      // Customers' cows bred to the bull they name: the group and the log.
      { href: "/admin/cattle/group", label: "Breeding" },
      // GLXY: the calves on the program, each with her own page.
      { href: "/admin/glxy", label: "Show string", owns: ["/admin/glxy/"] },
      // Eggs: the third business (Eli, 2026-12-22).
      { href: "/admin/eggs", label: "Eggs" },
      { href: "/admin/requests", label: "Requests" },
      { href: "/admin/cattle/supplies", label: "Semen tank" },
      { href: "/admin/cattle/invoices", label: "Invoices" },
      { href: "/admin/contacts", label: "People" },
    ],
  },
];

/**
 * Business opens on the most important numbers, then five tabs (Eli,
 * 2026-12-05, Eggs added 2026-12-22): Customers, ZNT, GLXY, Eggs, Tanks. The same five draw above every
 * page in the room (`BusinessTabs`). `also` lists the other pages each owns.
 */
export interface BusinessTab extends NavItem {
  readonly hint: string;
  readonly also: readonly string[];
}

export const BUSINESS_TABS: readonly BusinessTab[] = [
  {
    href: "/admin/customers",
    label: "Customers",
    hint: "Each customer, their herd and history",
    also: ["/admin/customers/", "/admin/contacts"],
  },
  {
    href: "/admin/cattle/group",
    label: "ZNT",
    hint: "Breeding groups, requests, invoices",
    // His blank sheets carry the four tabs like every Business page; a print
    // keeps only the sheet (`globals.css`).
    also: ["/admin/cattle/group/sheet", "/admin/requests", "/admin/cattle/invoices"],
  },
  {
    href: "/admin/glxy",
    label: "GLXY",
    hint: "The show string and barn days",
    also: ["/admin/glxy/"],
  },
  {
    href: "/admin/eggs",
    label: "Eggs",
    hint: "Orders, egg customers and sales",
    // Eli, 2026-12-22: eggs are a third business. The orders list keeps its
    // old address and carries these tabs too.
    also: ["/admin/chickens/orders"],
  },
  {
    href: "/admin/cattle/supplies",
    label: "Tanks",
    hint: "Semen in the tank, orders",
    also: [],
  },
];

/** Which Business tab holds this route, if any. */
export function businessTabFor(pathname: string): BusinessTab | undefined {
  return BUSINESS_TABS.find(
    (tab) =>
      pathname === tab.href ||
      tab.also.some((prefix) =>
        prefix.endsWith("/") ? pathname.startsWith(prefix) : pathname === prefix,
      ),
  );
}

/** The rail on a tablet or a laptop: the four rooms, nothing else. */
export const BAR: readonly NavDestination[] = NAV;

/** Log anything, for one animal or several: a tab on a phone, a button on the rail. */
export const LOG_HREF = "/admin/log";

/**
 * The four tabs along the bottom of a phone (the look settled 2026-12-11):
 * Today, Animals, Places, Log. Business is not here; it is in the More menu
 * on the navy bar, and on the rail from tablet width up.
 */
export const PHONE_TABS: readonly NavItem[] = [
  ...NAV.filter((room) => room.href !== "/admin/business").map(({ href, label }) => ({
    href,
    label,
  })),
  { href: LOG_HREF, label: "Log" },
];

/** The room the More menu opens: work done for other people. */
export const BUSINESS_HREF = "/admin/business";

/** The gear in the top bar. */
export const SETTINGS_HREF = "/admin/settings";

/**
 * The barn and office screens' boards, opened from the rail on a tablet or a
 * laptop (Eli, 2026-12-03). Not on a phone: nobody runs a wall board from one,
 * and the bar's four tabs stay four.
 */
export const KIOSK_HREF = "/kiosk";

/**
 * What the gear holds: set-up done once, and the people who stand in.
 *
 * Not a room, so it lights no tab. Its pages are a strip of their own.
 */
export const UTILITY: readonly NavItem[] = [
  { href: SETTINGS_HREF, label: "Settings", owns: ["/admin/settings/"] },
];

/**
 * A section's own tabs: one row, never a second row of its siblings.
 */
export const SUB_SECTIONS: Readonly<Record<string, readonly NavItem[]>> = {
  // Today's own tabs. The calendar was a page under More; it is the week and
  // month of the same day. Chores is the day's board, opened from Today's
  // "Open chores": filed under the gear it lit Settings and no tab (audit A9).
  "/admin": [
    { href: "/admin", label: "Today" },
    { href: "/admin/chores", label: "Chores" },
    { href: "/admin/calendar", label: "Calendar" },
  ],
  "/admin/cattle": [
    // "All cattle", not "Herd": the tab above it is Herd, and the species row
    // above that says Cattle (audit, 2026-12-14: no word twice in a stack).
    { href: "/admin/cattle", label: "All cattle", owns: ["/admin/cattle/"] },
    { href: "/admin/cattle/pens", label: "Pens" },
    { href: "/admin/cattle/weights", label: "Weights" },
    { href: "/admin/cattle/calving", label: "Calving" },
    // Our own herd's matings: which bull for which cow, and over the years.
    { href: "/admin/breeding", label: "Plan matings", owns: ["/admin/breeding/"] },
    // Our herd's services, pregnancy checks and flushes. It reads our cows
    // only (customers' are bred from their group), so it lives with the
    // planner, not under Business (audit, 2026-12-14: one home for breeding).
    { href: "/admin/cattle/breeding", label: "Breeding log" },
    { href: "/admin/cattle/roadmap", label: "Genetic goals" },
    { href: "/admin/cattle/ancestors", label: "Pedigrees" },
    { href: "/admin/cattle/catalog", label: "Breed registry" },
    // Cattle we might buy, kept beside Selling so it never reads as a mating
    // candidate (Eli, 2026-12-03).
    { href: "/admin/cattle/candidates", label: "To buy" },
    // Catalogs from the sales we go to: lots, picks, notes, prices.
    {
      href: "/admin/cattle/prospects",
      label: "Sale prospects",
      owns: ["/admin/cattle/prospects/"],
    },
    { href: "/admin/cattle/health", label: "Treatments" },
    { href: "/admin/cattle/risks", label: "Worth a look" },
    { href: "/admin/cattle/feed", label: "Feed plans" },
    { href: "/admin/cattle/sales", label: "Selling" },
  ],
  // Business › Breeding is a service: customers' cows come in a group and are
  // bred to the bull the customer names. Nobody here picks the bull, so the
  // planner, the genetic goals and our own herd's log live under Cattle (Eli,
  // 2026-12-03).
  "/admin/cattle/group": [
    { href: "/admin/cattle/group", label: "Breeding groups" },
    // His sheet, blank, a page per owner in the running group (decision 96).
    { href: "/admin/cattle/group/sheet", label: "Blank sheets" },
  ],
  "/admin/horses": [
    // Each species' first tab is "All …": the species row above it already
    // says which species this is.
    { href: "/admin/horses", label: "All horses" },
    { href: "/admin/horses/pens", label: "Pens" },
    { href: "/admin/horses/feeding", label: "Feeding" },
    { href: "/admin/horses/breeding", label: "Breeding" },
    { href: "/admin/horses/roadmap", label: "Goals" },
    { href: "/admin/horses/candidates", label: "To buy" },
  ],
  "/admin/chickens/flock": [
    { href: "/admin/chickens/flock", label: "All flocks" },
    { href: "/admin/chickens/eggs", label: "Eggs" },
    // Who asked for eggs: the public /eggs page and orders typed in by hand.
    { href: "/admin/chickens/orders", label: "Egg orders" },
    { href: "/admin/chickens/headcount", label: "Headcount" },
    { href: "/admin/chickens/coop", label: "Coop" },
    { href: "/admin/chickens/meat", label: "Meat birds" },
  ],
  // Each species' own care, so the Cats strip never shows the dogs beside it
  // (decision 46).
  "/admin/pets/dogs": [
    { href: "/admin/pets/dogs", label: "All dogs" },
    { href: "/admin/pets/dogs/care", label: "Dog care" },
  ],
  "/admin/pets/cats": [
    { href: "/admin/pets/cats", label: "All cats" },
    { href: "/admin/pets/cats/care", label: "Cat care" },
  ],
  "/admin/pets/reptiles": [
    { href: "/admin/pets/reptiles", label: "All reptiles" },
    { href: "/admin/pets/reptiles/care", label: "Reptile care" },
  ],
  "/admin/pastures": [
    { href: "/admin/pastures", label: "Pastures & pens" },
    { href: "/admin/map", label: "Map" },
  ],
  "/admin/feed": [
    { href: "/admin/feed", label: "Feed" },
    { href: "/admin/supplies", label: "Supplies" },
  ],
  "/admin/equipment": [
    { href: "/admin/equipment", label: "Fleet", owns: ["/admin/equipment/"] },
    { href: "/admin/equipment/roadmap", label: "Goals" },
    { href: "/admin/equipment/candidates", label: "To buy" },
  ],
  // The garden's sections, in the order a Saturday uses them: today's jobs,
  // the beds and what is in them, the seed box, the pantry, then the drawing.
  "/admin/garden": [
    { href: "/admin/garden", label: "Today" },
    // `owns`: a bed's own page sits under Beds, so its way up reads "Beds".
    { href: "/admin/garden/plantings", label: "Plantings", owns: ["/admin/garden/bed/"] },
    { href: "/admin/garden/seeds", label: "Seeds" },
    { href: "/admin/garden/harvest", label: "Harvest" },
    { href: "/admin/garden/layout", label: "Layout" },
  ],
  // Behind the gear: the farm's set-up, the sitter, what Today shows.
  [SETTINGS_HREF]: [
    { href: SETTINGS_HREF, label: "Settings" },
    // The index's own rows, each on its own address.
    { href: "/admin/settings/farm", label: "Farm" },
    { href: "/admin/settings/people", label: "People" },
    { href: "/admin/settings/devices", label: "Devices" },
    { href: "/admin/settings/apps", label: "Connected apps" },
    { href: "/admin/settings/notifications", label: "Notifications" },
    { href: "/admin/settings/watch", label: "Watch list" },
    { href: "/admin/settings/display", label: "Display" },
    { href: "/admin/housesitter", label: "Sitter guide" },
    { href: "/admin/settings/trash", label: "Trash" },
  ],
};

/** Every route the nav can reach, wherever it lives. */
export function allNavRoutes(): readonly string[] {
  return [
    ...NAV.map((destination) => destination.href),
    ...NAV.flatMap((destination) => destination.sections.map((section) => section.href)),
    ...UTILITY.map((item) => item.href),
    LOG_HREF,
    ...Object.values(SUB_SECTIONS).flatMap((items) => items.map((item) => item.href)),
  ];
}

/** Is this the route we are on? Exact match. */
export function isCurrent(href: string, pathname: string): boolean {
  return href === pathname;
}

/** Every href the nav knows, used to keep `owns` from swallowing a sibling. */
const KNOWN = new Set(allNavRoutes());

/**
 * Is this route the item, or one of its declared children?
 *
 * Ownership is opted into per item and spelled with a trailing slash, so
 * `/admin/cattle/breeding` is not swallowed by a prefix it merely shares.
 */
export function isWithin(item: NavItem, pathname: string): boolean {
  if (isCurrent(item.href, pathname)) return true;
  return (item.owns ?? []).some(
    (prefix) =>
      pathname.startsWith(prefix) &&
      // A declared child, not a sibling that shares the prefix and has an entry
      // of its own somewhere in the nav.
      !KNOWN.has(pathname),
  );
}

function holds(section: NavItem, pathname: string): boolean {
  return (
    isWithin(section, pathname) ||
    (SUB_SECTIONS[section.href] ?? []).some((sub) => isWithin(sub, pathname))
  );
}

/** Which room holds this route, so the bar can mark it. */
export function destinationFor(pathname: string): NavDestination | undefined {
  return (
    NAV.find((destination) => destination.href === pathname) ??
    NAV.find((destination) => destination.sections.some((section) => holds(section, pathname)))
  );
}

/** Which bar tab to light. The gear's pages light none. */
export function barDestinationFor(pathname: string): NavDestination | undefined {
  return destinationFor(pathname);
}

/**
 * The section this route sits in: a card in a room, or the gear's own page.
 * A room's landing is a section only when it has tabs of its own (Today).
 */
export function sectionFor(pathname: string): NavItem | undefined {
  const destination = destinationFor(pathname);
  if (destination !== undefined) {
    if (destination.href === pathname) {
      return SUB_SECTIONS[pathname] === undefined
        ? undefined
        : destination.sections.find((section) => section.href === pathname);
    }
    return destination.sections.find((section) => holds(section, pathname));
  }
  return UTILITY.find((item) => holds(item, pathname));
}

/** The Animals room's own page: every animal, and the way up from a species. */
export const ANIMALS_HREF = "/admin/animals";

/**
 * Which species cell to light on this page, or none (decision 83, look K3:
 * the species switch shows on every animal page).
 *
 * The Animals room's own page, and every view of a species' section: the
 * herd, its pens, its breeding log, a dog's care. Not a record's own page (a
 * cow, a flock): that has its Up link back to the list instead. The layout
 * draws the switch from this, so a sub-page cannot forget it, which is how
 * horses' Pens used to lose it (audit, 2026-12-14).
 */
export function speciesHomeFor(pathname: string): AnimalHome | undefined {
  if (pathname === ANIMALS_HREF) return ANIMALS_HREF;
  if (destinationFor(pathname)?.href !== ANIMALS_HREF) return undefined;
  const section = sectionFor(pathname);
  if (section === undefined || !isAnimalHome(section.href)) return undefined;
  const views = SUB_SECTIONS[section.href] ?? [];
  return views.some((view) => view.href === pathname) ? section.href : undefined;
}

/** A handful of a section's views that belong together, under one name. */
export interface ViewGroup {
  readonly label: string;
  readonly views: readonly NavItem[];
}

const cattleView = (href: string): NavItem => {
  const found = (SUB_SECTIONS["/admin/cattle"] ?? []).find((view) => view.href === href);
  if (found === undefined) throw new Error(`${href} is not a cattle view`);
  return found;
};

/**
 * Every herd opens on the same five tabs: Herd, Breeding, Health, Feed, and
 * Buy & sell (Eli, 2026-12-01; Sales became Buy & sell 2026-12-03). The views behind each are pills under it, shown only when
 * there is more than one.
 *
 * Every view here is one of `SUB_SECTIONS`, so reachability is unchanged and
 * `nav-reachability.test.ts` checks none is missing from a group.
 */
export const VIEW_GROUPS: Readonly<Record<string, readonly ViewGroup[]>> = {
  "/admin/cattle": [
    {
      label: "Herd",
      views: ["/admin/cattle", "/admin/cattle/pens", "/admin/cattle/weights"].map(cattleView),
    },
    {
      label: "Breeding",
      views: [
        "/admin/breeding",
        "/admin/cattle/breeding",
        "/admin/cattle/calving",
        "/admin/cattle/roadmap",
        "/admin/cattle/ancestors",
        "/admin/cattle/catalog",
      ].map(cattleView),
    },
    { label: "Health", views: ["/admin/cattle/health", "/admin/cattle/risks"].map(cattleView) },
    { label: "Feed", views: ["/admin/cattle/feed"].map(cattleView) },
    {
      label: "Buy & sell",
      views: ["/admin/cattle/sales", "/admin/cattle/candidates", "/admin/cattle/prospects"].map(
        cattleView,
      ),
    },
  ],
};
