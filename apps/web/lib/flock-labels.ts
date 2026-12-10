import type { Flock } from "@galaxy-farm/module-poultry";

/**
 * What a flock picker calls each flock. A name is what people say, so it is
 * the label unless two flocks share it; then the head count tells them apart,
 * and if that still ties, the day the flock was started (Eli's barn has had two
 * flocks called the same thing). If the day ties too, the last four characters
 * of each flock's id, which never repeat, are the final word.
 */
export function flockPickerLabels(
  flocks: readonly Pick<Flock, "id" | "name" | "openingCount" | "createdAt">[],
): Map<string, string> {
  const key = (name: string) => name.trim().toLowerCase();
  const count = new Map<string, number>();
  for (const flock of flocks) count.set(key(flock.name), (count.get(key(flock.name)) ?? 0) + 1);

  const labels = new Map<string, string>();
  for (const flock of flocks) {
    if ((count.get(key(flock.name)) ?? 0) <= 1) {
      labels.set(flock.id, flock.name);
      continue;
    }
    labels.set(flock.id, `${flock.name.trim()}, ${flock.openingCount} head`);
  }
  // Same name and same head count: say when each was started.
  const taken = new Map<string, number>();
  for (const label of labels.values()) taken.set(label, (taken.get(label) ?? 0) + 1);
  for (const flock of flocks) {
    const label = labels.get(flock.id) ?? flock.name;
    if ((taken.get(label) ?? 0) <= 1) continue;
    const started = flock.createdAt.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    labels.set(flock.id, `${flock.name.trim()}, started ${started}`);
  }
  // Same name, head count and start day: the id is the one thing left that differs.
  const dated = new Map<string, number>();
  for (const label of labels.values()) dated.set(label, (dated.get(label) ?? 0) + 1);
  for (const flock of flocks) {
    const label = labels.get(flock.id) ?? flock.name;
    if ((dated.get(label) ?? 0) <= 1) continue;
    labels.set(flock.id, `${label}, #${flock.id.slice(-4).toUpperCase()}`);
  }
  return labels;
}
