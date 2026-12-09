import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FALLBACK_FARM_NAME, type Ulid } from "@galaxy-farm/core";

const FARM = process.env.NEXT_PUBLIC_FARM_NAME ?? FALLBACK_FARM_NAME;

/**
 * A record that is not on this device is a page with no entity, and its tab
 * title must say so. The server's metadata title ("Show calf", "Pet",
 * "Animal") is the kind of page, not the answer, so the not-found screens set
 * "Not found" while they are showing it and put the title back when they go.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;

vi.mock("@/lib/branding", () => ({
  useFarmName: (_propertyId: string, fallback: string) => fallback,
}));

import { NotFoundTitle } from "@/lib/not-found-title";

afterEach(() => {
  document.title = "";
});

describe("NotFoundTitle", () => {
  it("names the page Not found with the farm name, as the root template does", () => {
    document.title = `Show calf · ${FARM}`;
    render(<NotFoundTitle propertyId={PROPERTY} />);
    expect(document.title).toBe(`Not found · ${FARM}`);
  });

  it("puts the previous title back when the record turns up and the screen moves on", () => {
    document.title = `Pet · ${FARM}`;
    const { unmount } = render(<NotFoundTitle propertyId={PROPERTY} />);
    expect(document.title).toBe(`Not found · ${FARM}`);
    unmount();
    expect(document.title).toBe(`Pet · ${FARM}`);
  });
});
