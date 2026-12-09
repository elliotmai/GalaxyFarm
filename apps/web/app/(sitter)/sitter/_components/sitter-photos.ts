import type { Animal, Ulid } from "@galaxy-farm/core";

import { fileStorage } from "@/lib/storage";

/**
 * A photo address for each animal on the sitter's page that has one.
 *
 * Presigning is a local signature over the key (no request leaves the server),
 * so this is a few string operations per animal, run once after the guide is
 * read and before the page is sent. Each failure is dropped: the face falls back
 * to the coat tile and the tag, and the page never waits on storage. Nothing is
 * fetched in render and no image loads until the browser reaches it (lazy).
 */
export async function sitterPhotoUrls(
  animals: readonly Animal[],
): Promise<Readonly<Record<string, string>>> {
  const storage = fileStorage();
  if (storage === undefined) return {};
  const pairs = animals.flatMap((animal) => {
    const key = animal.photoKeys[0];
    return key === undefined ? [] : [[animal.id, key] as const];
  });
  const signed = await Promise.all(
    pairs.map(async ([id, key]) => {
      try {
        return [id, await storage.presignDownload({ key })] as const;
      } catch {
        return undefined;
      }
    }),
  );
  return Object.fromEntries(
    signed.filter((entry): entry is readonly [Ulid, string] => entry !== undefined),
  );
}
