import { describe, expect, it, vi } from "vitest";

import type { Database } from "@galaxy-farm/infra-db";
import type { FileStorage, OutboxEntry, Ulid } from "@galaxy-farm/core";

import { photoKeysToPurge, removePurgedPhotos } from "@/lib/photos/purge-objects";

/**
 * Deleting a photo for good removes its file too. Made-up ids throughout.
 */

const FARM = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const OTHER_FARM = "01ARZ3NDEKTSV4RRFFQ69G5FP2" as Ulid;
const PHOTO = "01ARZ3NDEKTSV4RRFFQ69G5PH1" as Ulid;
const SECOND = "01ARZ3NDEKTSV4RRFFQ69G5PH2" as Ulid;
const THIRD = "01ARZ3NDEKTSV4RRFFQ69G5PH3" as Ulid;

const entry = (id: string, recordId: Ulid, entity = "attachments", operation = "purge") =>
  ({
    id,
    operation,
    patch: { entity, recordId, changes: [] },
    queuedAt: new Date(),
    deviceId: "phone",
    attempts: 0,
  }) as unknown as OutboxEntry;

function fakeDb(rows: { id: string; key: string }[]) {
  const where = vi.fn(async () => rows);
  const db = { select: () => ({ from: () => ({ where }) }) } as unknown as Database;
  return { db, where };
}

describe("photoKeysToPurge", () => {
  it("asks nothing when no photo is being deleted for good", async () => {
    const { db, where } = fakeDb([]);
    const keys = await photoKeysToPurge(db, FARM, [
      entry("e1", PHOTO, "animals"),
      entry("e2", PHOTO, "attachments", "update"),
    ]);
    expect(keys.size).toBe(0);
    expect(where).not.toHaveBeenCalled();
  });

  it("keeps only a key that is this farm's and names the photo itself", async () => {
    const { db } = fakeDb([
      { id: PHOTO, key: `${FARM}/animals/A1/${PHOTO}.jpg` },
      { id: SECOND, key: `${OTHER_FARM}/animals/A1/${SECOND}.jpg` },
      { id: THIRD, key: `${FARM}/animals/A1/${PHOTO}.jpg` },
    ]);
    const keys = await photoKeysToPurge(db, FARM, [
      entry("e1", PHOTO),
      entry("e2", SECOND),
      entry("e3", THIRD),
    ]);
    expect([...keys]).toEqual([[PHOTO, `${FARM}/animals/A1/${PHOTO}.jpg`]]);
  });
});

describe("removePurgedPhotos", () => {
  const storage = () =>
    ({ delete: vi.fn(async () => undefined) }) as unknown as FileStorage & {
      delete: ReturnType<typeof vi.fn>;
    };

  it("deletes the file only for a purge the server accepted", async () => {
    const files = storage();
    const keys = new Map([
      [PHOTO, "k1"],
      [SECOND, "k2"],
    ]);
    await removePurgedPhotos(
      files,
      keys,
      [entry("e1", PHOTO), entry("e2", SECOND)],
      ["e1" as Ulid],
    );
    expect(files.delete).toHaveBeenCalledTimes(1);
    expect(files.delete).toHaveBeenCalledWith("k1");
  });

  it("does not fail the push when a file will not delete", async () => {
    const files = storage();
    files.delete.mockRejectedValueOnce(new Error("R2 delete failed: 500"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(
      removePurgedPhotos(files, new Map([[PHOTO, "k1"]]), [entry("e1", PHOTO)], ["e1" as Ulid]),
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("does nothing without file storage", async () => {
    await expect(
      removePurgedPhotos(undefined, new Map([[PHOTO, "k1"]]), [entry("e1", PHOTO)], ["e1" as Ulid]),
    ).resolves.toBeUndefined();
  });
});
