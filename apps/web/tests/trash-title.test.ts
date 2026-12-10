import { describe, expect, it } from "vitest";

import { isBackupRow, trashDay, trashTitle } from "@/lib/trash-title";

const NOW = new Date(2026, 11, 10, 9);

describe("trashTitle", () => {
  it("uses the thing's own name when it has one", () => {
    expect(trashTitle({ name: "Andromeda" }, "animals", "Animals", undefined, NOW)).toBe(
      "Andromeda",
    );
    expect(trashTitle({ tagNumber: "51R" }, "animals", "Animals", undefined, NOW)).toBe("Tag 51R");
  });

  it("says what it is and who it is about, with its own day", () => {
    const record = { type: "vaccination", date: new Date(2026, 11, 10, 12) };
    expect(trashTitle(record, "healthRecords", "Health records", "Andromeda", NOW)).toBe(
      "Vaccination for Andromeda, Dec 10",
    );
    expect(trashTitle({}, "herdHistoryEvents", "Herd history", "51R", NOW)).toBe(
      "History entry for 51R",
    );
  });

  it("falls back to the kind and the day it was deleted", () => {
    const record = { deletedAt: new Date(2026, 11, 7, 12) };
    expect(trashTitle(record, "eggLogs", "Egg collections", undefined, NOW)).toBe(
      "Egg collections, deleted Dec 7",
    );
  });
});

describe("trashDay", () => {
  it("adds the year only when it is not this one", () => {
    expect(trashDay(new Date(2026, 11, 7), NOW)).toBe("Dec 7");
    expect(trashDay(new Date(2025, 11, 7), NOW)).toBe("Dec 7, 2025");
  });
});

describe("isBackupRow", () => {
  it("spots the rows a data fix left behind", () => {
    expect(
      isBackupRow({ deletedReason: "Same cow as 51R (merged; backup bak_animal_merge3_1)" }),
    ).toBe(true);
    expect(isBackupRow({ deletedReason: "Removed from the breeding log" })).toBe(false);
    expect(isBackupRow({})).toBe(false);
  });
});
