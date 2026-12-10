import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";
import type { GroupDropOff, GroupInvoice } from "@galaxy-farm/module-cattle";

/**
 * "Build invoice" on a finished pick-up. The draft it makes must open on the
 * screen with its "Tell them it is ready" note in reach, because that note is
 * only otherwise reachable from the customer's own page. Drafts only: nothing
 * here sends a message or touches QuickBooks.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const OWNER = "01ARZ3NDEKTSV4RRFFQ69G5FO1" as Ulid;
const GROUP = "01ARZ3NDEKTSV4RRFFQ69G5FG1" as Ulid;
const DROP = "01ARZ3NDEKTSV4RRFFQ69G5FD1" as Ulid;
const BUILT = "01ARZ3NDEKTSV4RRFFQ69G5FB1" as Ulid;

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const params = vi.hoisted(() => ({ current: new URLSearchParams() }));
const data = vi.hoisted(() => ({
  drafts: [] as unknown[],
  drops: [] as unknown[],
  buildDraft: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => params.current,
  usePathname: () => "/admin/cattle/invoices",
  useRouter: () => router,
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => {
    if (store === "groupDropOffs") return { records: data.drops, loading: false };
    if (store === "contacts") {
      return {
        records: [
          { id: OWNER, name: "Edwin Waller", emails: [{ label: "home", address: "e@x.test" }] },
        ],
        loading: false,
      };
    }
    return { records: [], loading: false };
  },
}));

vi.mock("@/lib/invoicing", () => ({
  useInvoicing: () => ({
    loading: false,
    drafts: data.drafts,
    draftFor: (dropId: Ulid) =>
      (data.drafts as GroupInvoice[]).find((draft) => draft.dropOffId === dropId),
    buildDraft: data.buildDraft,
    discard: vi.fn(),
    save: vi.fn(),
  }),
}));

const { InvoicesScreen } =
  await import("../app/(admin)/admin/cattle/invoices/_components/invoices-screen.js");

function draftFor(id: Ulid, dropOffId: Ulid): GroupInvoice {
  return {
    id,
    propertyId: PROPERTY,
    ownerId: OWNER,
    dropOffId,
    status: "draft",
    invoiceDate: new Date("2026-12-01T12:00:00"),
    lines: [{ item: "Breeding", description: "Bull service", quantity: 1, unitCents: 48000 }],
  } as unknown as GroupInvoice;
}

function dropOff(pickedUp: boolean): GroupDropOff {
  return {
    id: DROP,
    propertyId: PROPERTY,
    groupId: GROUP,
    ownerId: OWNER,
    droppedOffOn: new Date("2026-11-20T12:00:00"),
    pickedUpOn: pickedUp ? new Date("2026-12-01T12:00:00") : undefined,
    animalIds: [],
    cows: [],
  } as unknown as GroupDropOff;
}

function view() {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <InvoicesScreen propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  router.replace.mockReset();
  data.drafts = [];
  data.drops = [];
  data.buildDraft.mockReset();
  params.current = new URLSearchParams();
});

describe("Tell them it is ready on the invoice drafts", () => {
  it("shows the note when a draft from a finished pick-up is opened", async () => {
    data.drops = [dropOff(true)];
    data.drafts = [draftFor(BUILT, DROP)];
    params.current = new URLSearchParams({ draft: BUILT });

    view();

    expect(await screen.findByRole("heading", { name: "Tell them it is ready" })).toBeVisible();
    expect(screen.getByText(/Your invoice is ready\. It comes to \$480\.00\./)).toBeVisible();
    expect(screen.getByRole("button", { name: "Copy note" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Open in mail" })).toHaveAttribute(
      "href",
      expect.stringContaining("mailto:e@x.test"),
    );
  });

  it("does not offer the note while the pick-up is still open", async () => {
    data.drops = [dropOff(false)];
    data.drafts = [draftFor(BUILT, DROP)];
    params.current = new URLSearchParams({ draft: BUILT });

    view();

    await screen.findByRole("heading", { name: /Invoice for Edwin/ });
    expect(screen.queryByRole("heading", { name: "Tell them it is ready" })).toBeNull();
  });

  it("builds from ?build= and lands on that draft, open, with the note", async () => {
    data.drops = [dropOff(true)];
    params.current = new URLSearchParams({ build: DROP });
    data.buildDraft.mockImplementation(async () => {
      data.drafts = [draftFor(BUILT, DROP)];
      return { ok: true, value: data.drafts[0] };
    });

    view();

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(`/admin/cattle/invoices?draft=${BUILT}`),
    );
    expect(await screen.findByRole("heading", { name: "Tell them it is ready" })).toBeVisible();
  });
});
