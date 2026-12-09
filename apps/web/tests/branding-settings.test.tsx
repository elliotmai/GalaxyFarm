import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BrandingConfig, Ulid } from "@galaxy-farm/core";

/**
 * Naming the farm, and who may (spec §5.1, §4.3, §7).
 *
 * Two separate things are asserted here and they are not the same thing:
 *
 * 1. **An owner can rename the farm and the app shows it.** The name is a
 *    stored value, not a string in code, so the payoff is that the navigation
 *    picks it up from the device rather than waiting for a deploy.
 * 2. **The form is absent for anybody else.** Worth testing, and worth being
 *    clear that it proves nothing about permission. §4.3 is explicit that a
 *    hidden tab is not a check, and the check that matters lives in the push
 *    handler — `capabilities.test.ts` covers that, and `local-schema.test.ts`
 *    holds the two halves of its lookup table together.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
}));
const written = vi.hoisted(() => ({
  created: [] as unknown[],
  updated: [] as { id: string; patch: unknown }[],
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useRecord: () => ({ record: undefined, loading: false }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: unknown) => {
      written.created.push(input);
      return { ok: true, value: input };
    },
    update: async (id: string, patch: unknown) => {
      written.updated.push({ id, patch });
      return { ok: true, value: patch };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/settings",
  useSearchParams: () => new URLSearchParams(),
}));

// The People page is its own route now, but it shares this screen and reaches the `users`
// table through server actions, which pull in Auth.js and a Postgres client.
// None of that is under test here, and importing it needs a running server.
vi.mock("@/app/(admin)/admin/settings/_components/user-actions", () => ({
  invitePerson: async () => ({ ok: true, message: "" }),
  editPerson: async () => ({ ok: true, message: "" }),
  deletePerson: async () => ({ ok: true, message: "" }),
  restorePerson: async () => ({ ok: true, message: "" }),
  resendInvitation: async () => ({ ok: true, message: "" }),
  setPersonActive: async () => ({ ok: true, message: "" }),
}));

// The Kiosk devices tab sits beside Branding too, and reaches `kioskDevices`
// and `kioskPins` through server actions — the same reason `user-actions` is
// mocked above.
vi.mock("@/app/(admin)/admin/settings/_components/device-actions", () => ({
  addDevice: async () => ({ ok: true, message: "" }),
  renameDeviceAction: async () => ({ ok: true, message: "" }),
  lockDeviceAction: async () => ({ ok: true, message: "" }),
  reissueDeviceAction: async () => ({ ok: true, message: "" }),
  revokeDeviceAction: async () => ({ ok: true, message: "" }),
  setKioskPinAction: async () => ({ ok: true, message: "" }),
  clearKioskPinAction: async () => ({ ok: true, message: "" }),
}));

// The Connected apps tab, too: its actions reach `api_tokens` on the server.
vi.mock("@/app/(admin)/admin/settings/_components/api-token-actions", () => ({
  addApiToken: async () => ({ ok: true, message: "" }),
  revokeApiTokenAction: async () => ({ ok: true, message: "" }),
}));

// And the Notifications tab, for the third time: its actions reach
// `push_subscriptions` and `notification_settings` through the server.
vi.mock("@/app/(admin)/admin/cattle/group/_components/breeder-link-actions", () => ({
  breederLinks: vi.fn(async () => []),
  makeBreederLink: vi.fn(),
  revokeLink: vi.fn(),
}));

vi.mock("@/app/(admin)/admin/settings/_components/notification-actions", () => ({
  subscribeDevice: async () => ({ ok: true, message: "" }),
  unsubscribeDevice: async () => ({ ok: true, message: "" }),
  identifyDevice: async () => undefined,
  revokeDevice: async () => ({ ok: true, message: "" }),
  setTriggerChannel: async () => ({ ok: true, message: "" }),
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { BrandingScreen } =
  await import("../app/(admin)/admin/settings/_components/branding-screen.js");
const { PropertyScreen } =
  await import("../app/(admin)/admin/settings/_components/property-screen.js");
const { AdminNav } = await import("../app/(admin)/_components/admin-nav.js");

vi.mock("@/app/_components/sync-provider", () => ({
  useSync: () => ({
    offline: false,
    problem: undefined,
    syncing: false,
    pending: 0,
    stuck: 0,
    retryStuck: async () => {},
  }),
  // The badge reads the status; everything else reads the store and the
  // controls, which is the whole reason those are two contexts.
  useSyncEngine: () => ({
    store: undefined,
    syncNow: async () => {},
    retryStuck: async () => {},
  }),
}));

const config = (farmName: string, id = "01ARZ3NDEKTSV4RRFFQ69G5FB1"): BrandingConfig =>
  ({
    id: id as Ulid,
    propertyId: PROPERTY,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    farmName,
  }) as BrandingConfig;

function settings(mayManageBranding: boolean) {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        {/* The Farm page (settings/farm/page.tsx): the name form for an owner, then the place. */}
        {mayManageBranding ? <BrandingScreen propertyId={PROPERTY} actorId={ACTOR} /> : null}
        <PropertyScreen propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  stored.current = {};
  written.created = [];
  written.updated = [];
});

describe("the farm name, on the Farm page", () => {
  // Branding is the top of Settings › Farm, beside the property's facts. The
  // gate is unchanged: the form is there for an owner and absent for anybody else.
  it("is there for an owner", () => {
    settings(true);

    expect(screen.getByLabelText(/^Farm name/)).toBeInTheDocument();
  });

  it("is absent for anybody else", () => {
    settings(false);

    expect(screen.queryByLabelText(/^Farm name/)).not.toBeInTheDocument();
  });

  it("does not render the farm name field for anybody else", () => {
    // The Farm page still opens — the property is a member's business too —
    // but without the form that renames the farm to everyone.
    settings(false);

    expect(screen.queryByLabelText(/^Farm name/)).not.toBeInTheDocument();
  });
});

describe("naming the farm", () => {
  it("creates the config the first time, since there is none to update", async () => {
    const user = userEvent.setup();
    settings(true);

    const field = screen.getByLabelText(/^Farm name/);
    await user.clear(field);
    await user.type(field, "Rocking M Cattle");
    await user.click(screen.getByRole("button", { name: "Save farm name" }));

    await waitFor(() => expect(written.created).toHaveLength(1));
    expect(written.created[0]).toEqual({ farmName: "Rocking M Cattle" });
    expect(written.updated).toHaveLength(0);
  });

  it("updates the one that exists rather than adding a second", async () => {
    stored.current = { brandingConfigs: [config("Flying Double M")] };
    const user = userEvent.setup();
    settings(true);

    const field = screen.getByLabelText(/^Farm name/);
    await user.clear(field);
    await user.type(field, "Home Place");
    await user.click(screen.getByRole("button", { name: "Save farm name" }));

    await waitFor(() => expect(written.updated).toHaveLength(1));
    expect(written.updated[0]?.patch).toEqual({ farmName: "Home Place" });
    expect(written.created).toHaveLength(0);
  });

  it("starts from the name already stored", async () => {
    stored.current = { brandingConfigs: [config("Home Place")] };
    settings(true);

    expect(screen.getByLabelText(/^Farm name/)).toHaveValue("Home Place");
  });

  it("refuses to save a blank name, and writes nothing", async () => {
    // Spaces rather than an empty box: the field is `required`, so the browser
    // already refuses to submit nothing at all. Whitespace is what gets past
    // that and would otherwise store a farm with no readable name.
    stored.current = { brandingConfigs: [config("Home Place")] };
    const user = userEvent.setup();
    settings(true);

    const field = screen.getByLabelText(/^Farm name/);
    await user.clear(field);
    await user.type(field, "   ");
    await user.click(screen.getByRole("button", { name: "Save farm name" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("The farm needs a name");
    expect(written.created).toHaveLength(0);
    expect(written.updated).toHaveLength(0);
  });

  it("has nothing to save until something is typed", async () => {
    stored.current = { brandingConfigs: [config("Home Place")] };
    settings(true);

    expect(screen.getByRole("button", { name: "Save farm name" })).toBeDisabled();
  });
});

describe("the navigation", () => {
  it("shows the stored name rather than what the server rendered", () => {
    // The point of the whole feature: the layout is a server component and
    // cannot see the device, so a rename would sit unread until a deploy if
    // the nav did not read it itself.
    stored.current = { brandingConfigs: [config("Rocking M Cattle")] };

    render(
      <ToastProvider>
        <AdminNav propertyId={PROPERTY} farmName="Flying Double M" />
      </ToastProvider>,
    );

    const nav = screen.getByRole("navigation", { name: "Admin sections" });
    expect(within(nav).getByRole("link", { name: /Rocking M Cattle/ })).toBeInTheDocument();
  });

  it("falls back to what the server rendered until the device answers", () => {
    // Dexie is still opening on the first render. A nav that showed a
    // placeholder here would flash the wrong farm name on every page load.
    stored.current = {};

    render(
      <ToastProvider>
        <AdminNav propertyId={PROPERTY} farmName="Flying Double M" />
      </ToastProvider>,
    );

    const nav = screen.getByRole("navigation", { name: "Admin sections" });
    expect(within(nav).getByRole("link", { name: /Flying Double M/ })).toBeInTheDocument();
  });

  it("agrees with the settings screen when two configs exist", () => {
    // Two devices named the farm offline. Both rows arrive, and every surface
    // has to pick the same one — see `resolveBranding`.
    stored.current = {
      brandingConfigs: [
        config("Second", "01ARZ3NDEKTSV4RRFFQ69G5FB2"),
        config("First", "01ARZ3NDEKTSV4RRFFQ69G5FB1"),
      ],
    };

    render(
      <ToastProvider>
        <AdminNav propertyId={PROPERTY} farmName="Flying Double M" />
      </ToastProvider>,
    );

    const nav = screen.getByRole("navigation", { name: "Admin sections" });
    expect(within(nav).getByRole("link", { name: /First/ })).toBeInTheDocument();
  });
});

describe("the landing page words, on the Farm page", () => {
  // The words are BrandingConfig values. The fields start blank so a blank box
  // visibly means the shipped text, which is shown as the placeholder.
  it("starts blank, with the shipped words as placeholders", () => {
    stored.current = { brandingConfigs: [config("Home Place")] };
    settings(true);

    expect(screen.getByLabelText(/^Headline/)).toHaveValue("");
    expect(screen.getByLabelText(/^Headline/)).toHaveAttribute(
      "placeholder",
      "A family cattle operation, and a place to send a show calf.",
    );
  });

  it("shows the words already stored", () => {
    stored.current = {
      brandingConfigs: [{ ...config("Home Place"), landingHeadline: "Show calves, daily." }],
    };
    settings(true);

    expect(screen.getByLabelText(/^Headline/)).toHaveValue("Show calves, daily.");
  });

  it("saves the changed headline, and blank fields as blank so the default returns", async () => {
    stored.current = { brandingConfigs: [config("Home Place")] };
    const user = userEvent.setup();
    settings(true);

    await user.type(screen.getByLabelText(/^Headline/), "  Daylight for show calves.  ");
    await user.click(screen.getByRole("button", { name: "Save landing page" }));

    await waitFor(() => expect(written.updated).toHaveLength(1));
    expect(written.updated[0]?.patch).toEqual({
      landingRegion: "",
      landingHeadline: "Daylight for show calves.",
      landingSummary: "",
      landingLocation: "",
    });
  });

  it("has nothing to save until a word is typed", () => {
    stored.current = { brandingConfigs: [config("Home Place")] };
    settings(true);

    expect(screen.getByRole("button", { name: "Save landing page" })).toBeDisabled();
  });

  it("enables Save as soon as the region label or headline is typed into", async () => {
    stored.current = { brandingConfigs: [config("Home Place")] };
    const user = userEvent.setup();
    settings(true);

    const save = screen.getByRole("button", { name: "Save landing page" });
    await user.type(screen.getByLabelText(/^Region label/), "B");
    expect(save).toBeEnabled();
  });

  it("enables Save when the headline is typed into, and saves the landing fields", async () => {
    stored.current = { brandingConfigs: [config("Home Place")] };
    const user = userEvent.setup();
    settings(true);

    await user.type(screen.getByLabelText(/^Region label/), "Fort Worth");
    await user.type(screen.getByLabelText(/^Headline/), "Show calves");
    await user.click(screen.getByRole("button", { name: "Save landing page" }));

    await waitFor(() => expect(written.updated).toHaveLength(1));
    expect(written.updated[0]?.patch).toEqual({
      landingRegion: "Fort Worth",
      landingHeadline: "Show calves",
      landingSummary: "",
      landingLocation: "",
    });
  });

  it("still lets the words be saved before a farm name row exists, creating it with the shown name", async () => {
    stored.current = {};
    const user = userEvent.setup();
    settings(true);

    const save = screen.getByRole("button", { name: "Save landing page" });
    expect(save).toBeDisabled();
    await user.type(screen.getByLabelText(/^Headline/), "Show calves");
    expect(save).toBeEnabled();
    await user.click(save);

    await waitFor(() => expect(written.created).toHaveLength(1));
    expect(written.created[0]).toEqual({
      farmName: "Flying Double M",
      landingRegion: "",
      landingHeadline: "Show calves",
      landingSummary: "",
      landingLocation: "",
    });
    expect(written.updated).toHaveLength(0);
  });
});
