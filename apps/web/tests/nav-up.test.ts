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
    expect(parentOf("/admin/supplies")).toEqual({ href: "/admin/farm", label: "Places" });
    expect(parentOf("/admin/requests")).toEqual({ href: "/admin/business", label: "Business" });
    expect(parentOf("/admin/calendar")).toEqual({ href: "/admin", label: "Today" });
  });

  it("takes the gear's pages to Settings, and Settings to Today", () => {
    expect(parentOf("/admin/settings/trash")?.href).toBe("/admin/settings");
    expect(parentOf("/admin/housesitter")?.href).toBe("/admin/settings");
    expect(parentOf("/admin/settings")?.href).toBe("/admin");
  });

  it("needs nothing on a room's landing; the Log falls back to Today when nothing opened it", () => {
    for (const room of ["/admin", "/admin/animals", "/admin/farm", "/admin/business"]) {
      expect(parentOf(room)).toBeUndefined();
    }
    expect(parentOf("/admin/log")?.href).toBe("/admin");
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

  it("sends a record back to the page it was opened from, when that is another family", () => {
    const customer = "/admin/customers/01ARZ3NDEKTSV4RRFFQ69G5FAV";
    expect(parentOf("/admin/cattle/green-75", customer)).toEqual({
      href: customer,
      label: "Customer",
    });
    expect(parentOf("/admin/cattle/green-75", "/admin/business")).toEqual({
      href: "/admin/business",
      label: "Business",
    });
  });

  it("sends a cow opened from a herd row back to her herd, not to Today", () => {
    expect(parentOf("/admin/cattle/andromeda", "/admin")).toEqual({
      href: "/admin/cattle",
      label: "Cattle",
    });
    expect(parentOf("/admin/cattle/andromeda", "/admin/animals")).toEqual({
      href: "/admin/animals",
      label: "Animals",
    });
  });

  it("falls back to the parent so Back never loops or strands", () => {
    // Two cows that lead to each other: same family, so the parent wins.
    expect(parentOf("/admin/cattle/a", "/admin/cattle/b")?.href).toBe("/admin/cattle");
    // Itself, the Log, outside the admin, or nothing at all.
    expect(parentOf("/admin/cattle/a", "/admin/cattle/a")?.href).toBe("/admin/cattle");
    expect(parentOf("/admin/cattle/a", "/admin/log")?.href).toBe("/admin/cattle");
    expect(parentOf("/admin/cattle/a", "/login")?.href).toBe("/admin/cattle");
    expect(parentOf("/admin/cattle/a")?.href).toBe("/admin/cattle");
    // A listed page (a tab) always goes to its room, wherever it was opened from.
    expect(parentOf("/admin/cattle/health", "/admin/customers/x")?.href).toBe("/admin/animals");
  });

  it("takes the map to Pastures, and the equipment goals and buying to the fleet", () => {
    expect(parentOf("/admin/map")).toEqual({ href: "/admin/pastures", label: "Pastures & pens" });
    expect(parentOf("/admin/equipment/roadmap")).toEqual({
      href: "/admin/equipment",
      label: "Equipment",
    });
    expect(parentOf("/admin/equipment/candidates")).toEqual({
      href: "/admin/equipment",
      label: "Equipment",
    });
  });

  it("takes chores to Today when opened directly, and to Settings when opened from the gear", () => {
    expect(parentOf("/admin/chores")).toEqual({ href: "/admin", label: "Today" });
    expect(parentOf("/admin/chores", "/admin")).toEqual({ href: "/admin", label: "Today" });
    expect(parentOf("/admin/chores", "/admin/settings")).toEqual({
      href: "/admin/settings",
      label: "Settings",
    });
    expect(parentOf("/admin/chores", "/admin/settings/farm")).toEqual({
      href: "/admin/settings",
      label: "Settings",
    });
  });

  it("keeps a long name short", () => {
    expect(backLabel("A very long name for a page that keeps on going", "Back")).toHaveLength(32);
    expect(backLabel(undefined, "Back")).toBe("Back");
  });
});
