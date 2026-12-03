import { describe, expect, it } from "vitest";

import { backLabel, parentOf } from "../app/(admin)/_components/nav-up.js";
import { appPageRoutes } from "../../../tools/routes.js";

/**
 * The way up (spec §8; Eli, 2026-12-01: never get stuck on a page). Every page
 * but a room's landing names the page it sits under, whatever way it was
 * reached.
 */

describe("the way up", () => {
  it("takes a record to the list it sits under", () => {
    expect(parentOf("/admin/cattle/andromeda")).toEqual({ href: "/admin/cattle", label: "Cattle" });
    expect(parentOf("/admin/breeding/01ARZ3NDEKTSV4RRFFQ69G5FAV")).toEqual({
      href: "/admin/breeding",
      label: "Plan matings",
    });
  });

  it("takes a section, and any of its tabs, to its room", () => {
    expect(parentOf("/admin/cattle")).toEqual({ href: "/admin/animals", label: "Animals" });
    expect(parentOf("/admin/cattle/health")).toEqual({ href: "/admin/animals", label: "Animals" });
    expect(parentOf("/admin/supplies")).toEqual({ href: "/admin/farm", label: "Farm" });
    expect(parentOf("/admin/requests")).toEqual({ href: "/admin/business", label: "Business" });
    expect(parentOf("/admin/calendar")).toEqual({ href: "/admin", label: "Today" });
  });

  it("takes the gear's pages to Settings, and Settings to Today", () => {
    expect(parentOf("/admin/settings/trash")?.href).toBe("/admin/settings");
    expect(parentOf("/admin/housesitter")?.href).toBe("/admin/settings");
    expect(parentOf("/admin/settings")?.href).toBe("/admin");
  });

  it("needs nothing on a room's landing or in the Log, which has its own Close", () => {
    for (const room of ["/admin", "/admin/animals", "/admin/farm", "/admin/business"]) {
      expect(parentOf(room)).toBeUndefined();
    }
    expect(parentOf("/admin/log")).toBeUndefined();
  });

  it("leaves no admin page without a way up", () => {
    const rooms = new Set(["/admin", "/admin/animals", "/admin/farm", "/admin/business"]);
    const stuck = appPageRoutes()
      .filter((route) => route.startsWith("/admin") && route !== "/admin/log")
      .filter((route) => !rooms.has(route))
      .map((route) => route.replace(/\[[^\]]+\]/g, "01ARZ3NDEKTSV4RRFFQ69G5FAV"))
      .filter((route) => parentOf(route) === undefined);
    expect(stuck).toEqual([]);
  });

  it("keeps a long name short", () => {
    expect(backLabel("A very long name for a page that keeps on going", "Back")).toHaveLength(32);
    expect(backLabel(undefined, "Back")).toBe("Back");
  });
});
