/** The whiteboard's ink, shared by the board (browser) and the office store (server): no server imports here. */

/** One pen stroke: a color, a width and points in a unit square (0 to 1 each way). */
export interface InkStroke {
  readonly c: string;
  readonly w: number;
  readonly p: readonly (readonly [number, number])[];
}

export const INK_COLORS = ["#1b1b1b", "#1d4f91", "#b3261e"] as const;
export const INK_MAX_STROKES = 600;
export const INK_MAX_POINTS = 20_000;

/** Whatever came off the wire, cleaned: only strokes this board could have drawn. */
export function cleanInk(input: unknown): InkStroke[] | undefined {
  if (!Array.isArray(input) || input.length > INK_MAX_STROKES) return undefined;
  const out: InkStroke[] = [];
  let points = 0;
  for (const raw of input as unknown[]) {
    if (typeof raw !== "object" || raw === null) return undefined;
    const { c, w, p } = raw as { c?: unknown; w?: unknown; p?: unknown };
    if (typeof c !== "string" || !(INK_COLORS as readonly string[]).includes(c)) return undefined;
    if (typeof w !== "number" || !(w >= 0.5 && w <= 24)) return undefined;
    if (!Array.isArray(p) || p.length === 0) return undefined;
    points += p.length;
    if (points > INK_MAX_POINTS) return undefined;
    const line: [number, number][] = [];
    for (const point of p as unknown[]) {
      if (!Array.isArray(point) || point.length !== 2) return undefined;
      const [x, y] = point as unknown[];
      if (typeof x !== "number" || typeof y !== "number") return undefined;
      if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return undefined;
      line.push([Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
    }
    out.push({ c, w, p: line });
  }
  return out;
}
