"use client";

import { useEffect, useMemo, useRef } from "react";

import { ageInMonths, type Animal, type Ulid, type Zone } from "@galaxy-farm/core";
import { TAG_SWATCH, coatTone } from "@galaxy-farm/ui";

import type { Resident } from "@/lib/places";
import { drawnPlace } from "@/lib/today-jobs";

import { planView } from "./place-plan";

/**
 * The herd, alive on the plan of the place (Flying Double M Ranch).
 *
 * A canvas laid over the SVG plan, never instead of it: the SVG stays the
 * buttons, the labels and the screen-reader text, so nothing the plan did is
 * lost. This layer only draws who is out there. Stock drifts about inside its
 * own pen, calves are drawn smaller than the cows, hens stay to their coop,
 * and the light follows the real clock (dusk, night, first light).
 *
 * Quiet by design: nothing on the canvas can be tapped, it is drawn once and
 * still when the person asked for less motion, and it stops when the tab is
 * hidden.
 */

/** Months a cattle or horse animal is drawn as a calf or foal. */
const CALF_MONTHS = 10;

type Kind = "cow" | "calf" | "horse" | "foal" | "hen";
/** What an animal looks like on the plan, read off her own record. */
export interface Look {
  /** Her coat's main color, the marks' color, and how they lie. */
  readonly coat: string;
  readonly marks: string;
  readonly pattern: "solid" | "two" | "face" | "roan" | "brindle" | "spots" | "points";
  /** The colors of her ear tags: one, or two when she carries a second. */
  readonly tags: readonly string[];
  /** A bull is drawn heavier; a steer and a cow are not. */
  readonly bull: boolean;
  readonly horned: boolean;
}

interface Wanted {
  readonly kind: Kind;
  readonly id: string;
  readonly look?: Look | undefined;
}

/** Her coat, her tags and her build, with a stable made-up coat when none is on file. */
export function lookOf(animal: Animal | undefined, id: string): Look {
  const tone = coatTone(animal?.color, animal?.name ?? id);
  const tags = [animal?.tagColor, animal?.secondTagColor]
    .filter((color) => color !== undefined)
    .map((color) => TAG_SWATCH[color!].bg);
  return {
    coat: tone.bg,
    marks: tone.second,
    pattern: tone.pattern,
    tags,
    bull: animal?.sex === "male" && animal.species === "cattle",
    horned: animal?.horns === "horned",
  };
}

interface Dot {
  kind: Kind;
  /** The animal this is, so a heat ring lands on the right one. */
  id: string;
  look: Look | undefined;
  /** The way she is facing, in radians. */
  ang: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  wait: number;
  shape: number;
}

interface Shape {
  readonly id: Ulid;
  readonly corners: readonly { readonly x: number; readonly y: number }[];
  readonly box: { x0: number; y0: number; x1: number; y1: number };
}

/** Half the body's length, in plan units (the plan is 320 wide). */
const SIZE: Record<Kind, number> = { cow: 5.2, calf: 3.2, horse: 6.2, foal: 3.8, hen: 1.7 };

function inside(shape: Shape, x: number, y: number): boolean {
  let hit = false;
  const c = shape.corners;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const a = c[i]!;
    const b = c[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

function pointIn(shape: Shape, rand: () => number): { x: number; y: number } {
  const { x0, y0, x1, y1 } = shape.box;
  for (let tries = 0; tries < 40; tries += 1) {
    const x = x0 + rand() * (x1 - x0);
    const y = y0 + rand() * (y1 - y0);
    if (inside(shape, x, y)) return { x, y };
  }
  const first = shape.corners[0]!;
  return { x: first.x, y: first.y };
}

/** Small seeded generator, so the same herd settles in the same places each visit. */
function seeded(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let n = Math.imul(t ^ (t >>> 15), 1 | t);
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (text: string) => [...text].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) | 0, 7);

/** 0 in full day, 1 in the dead of night, eased through dawn and dusk. */
export function darkness(hour: number): number {
  if (hour >= 8 && hour <= 17.5) return 0;
  if (hour > 17.5 && hour < 20) return (hour - 17.5) / 2.5;
  if (hour >= 20 || hour < 5) return 1;
  if (hour >= 5 && hour < 6.5) return 1 - ((hour - 5) / 1.5) * 0.6;
  return 0.4 * (1 - (hour - 6.5) / 1.5);
}

/** Who to draw in each place: stock one dot each, a flock one dot per bird (to 10). */
export function dotsFor(
  residents: ReadonlyMap<Ulid, readonly Resident[]>,
  animalById: ReadonlyMap<string, Animal>,
  zones: readonly Zone[],
  now: Date,
): Map<Ulid, Wanted[]> {
  const out = new Map<Ulid, Wanted[]>();
  for (const [placeId, list] of residents) {
    const at = drawnPlace(placeId, zones);
    if (at === undefined) continue;
    const kinds: Wanted[] = out.get(at) ?? [];
    for (const resident of list) {
      if (resident.group === "chickens") {
        const birds = resident.selectable ? 1 : Number(resident.badge) || 0;
        for (let i = 0; i < Math.min(10, birds); i += 1)
          kinds.push({ kind: "hen", id: `${resident.id}:${i}` });
        continue;
      }
      if (resident.group !== "cattle" && resident.group !== "horses") continue;
      const months = ageInMonths(animalById.get(resident.id) ?? {}, now);
      const young = months !== undefined && months < CALF_MONTHS;
      const look = lookOf(animalById.get(resident.id), resident.id);
      if (resident.group === "cattle")
        kinds.push({ kind: young ? "calf" : "cow", id: resident.id, look });
      else kinds.push({ kind: young ? "foal" : "horse", id: resident.id, look });
    }
    out.set(at, kinds);
  }
  return out;
}

const HEN_COATS = ["#a65b3a", "#e8dfcc", "#6b4a36"] as const;

/** A short tick of the coat's marks over the body, clipped to it, in the animal's own frame. */
function marksOver(ctx: CanvasRenderingContext2D, look: Look, half: number, thick: number) {
  ctx.fillStyle = look.marks;
  ctx.strokeStyle = look.marks;
  switch (look.pattern) {
    case "two":
    case "spots":
      ctx.beginPath();
      ctx.ellipse(-half * 0.35, -thick * 0.25, half * 0.3, thick * 0.4, 0, 0, 6.3);
      ctx.ellipse(half * 0.2, thick * 0.35, half * 0.22, thick * 0.3, 0, 0, 6.3);
      ctx.fill();
      break;
    case "roan":
      for (let i = 0; i < 7; i += 1) {
        ctx.fillRect(
          -half * 0.8 + i * half * 0.25,
          ((i * 7) % 5) * thick * 0.35 - thick * 0.6,
          0.5,
          0.5,
        );
      }
      break;
    case "brindle":
      ctx.lineWidth = 0.45;
      ctx.beginPath();
      for (let i = 0; i < 5; i += 1) {
        ctx.moveTo(-half * 0.7 + i * half * 0.3, -thick * 0.8);
        ctx.lineTo(-half * 0.55 + i * half * 0.3, thick * 0.8);
      }
      ctx.stroke();
      break;
    default:
      break;
  }
}

/**
 * One animal, as the mockup drew her: faces the way she walks, her own coat
 * (and its marks) for a body, a head, a tail, an ear tag in the real tag color
 * (split when she carries two), a bull heavier than a cow and a calf small.
 * Horses are longer with a neck and a mane; hens have a comb.
 */
function drawAnimal(
  ctx: CanvasRenderingContext2D,
  dot: Dot,
  dark: number,
  ink: string,
  heat: string,
  inHeat: ReadonlySet<string> | undefined,
) {
  const size = SIZE[dot.kind] * (dot.look?.bull ? 1.15 : 1);
  const thick = size * 0.56;
  // A soft shadow first, so each animal sits on the ground.
  ctx.globalAlpha = 0.18 * (1 - dark * 0.6);
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.ellipse(dot.x + 0.6, dot.y + thick * 0.9, size * 0.95, thick * 0.45, 0, 0, 6.3);
  ctx.fill();
  ctx.globalAlpha = 1;

  if (inHeat?.has(dot.id) === true) {
    const phase = (performance.now() / 1400) % 1;
    ctx.strokeStyle = heat;
    ctx.lineWidth = 0.7;
    ctx.globalAlpha = 1 - phase;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, size * 1.1 + phase * size * 1.2, 0, 6.3);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, size * 1.05, 0, 6.3);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(dot.x, dot.y);
  ctx.rotate(dot.ang);

  if (dot.kind === "hen") {
    const coat = HEN_COATS[Math.abs(hash(dot.id)) % HEN_COATS.length]!;
    ctx.fillStyle = coat;
    ctx.beginPath();
    ctx.ellipse(0, 0, size, size * 0.78, 0, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "#c23b2e";
    ctx.fillRect(size * 0.55, -size * 0.5, size * 0.45, size * 0.45);
    ctx.restore();
    return;
  }

  const look = dot.look;
  const coat = look?.coat ?? ink;
  const horse = dot.kind === "horse" || dot.kind === "foal";
  const body = horse ? thick * 0.92 : thick;

  // Tail first, so the body covers its root.
  ctx.strokeStyle = horse ? (look?.coat ?? ink) : coat;
  ctx.lineWidth = horse ? 1.1 : 0.7;
  ctx.beginPath();
  ctx.moveTo(-size * 0.92, 0);
  ctx.lineTo(-size * (horse ? 1.38 : 1.3), size * 0.26);
  ctx.stroke();

  // Body, clipped marks over it.
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.ellipse(0, 0, size, body, 0, 0, 6.3);
  ctx.fill();
  if (look !== undefined && look.pattern !== "solid" && look.pattern !== "face") {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, size, body, 0, 0, 6.3);
    ctx.clip();
    marksOver(ctx, look, size, body);
    ctx.restore();
  }

  // Head: longer on a horse, with a neck; a white face on a baldie.
  const headAt = size * (horse ? 1.18 : 1.02);
  ctx.fillStyle = look?.pattern === "face" ? look.marks : coat;
  ctx.beginPath();
  ctx.ellipse(headAt, 0, size * (horse ? 0.42 : 0.4), thick * (horse ? 0.42 : 0.58), 0, 0, 6.3);
  ctx.fill();
  if (horse) {
    ctx.strokeStyle = look?.coat ?? ink;
    ctx.lineWidth = body * 0.8;
    ctx.beginPath();
    ctx.moveTo(size * 0.55, 0);
    ctx.lineTo(headAt, 0);
    ctx.stroke();
    // A mane along the neck, a shade darker than the coat.
    ctx.strokeStyle = "rgba(20, 14, 10, 0.55)";
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(size * 0.3, -body * 0.55);
    ctx.lineTo(headAt - size * 0.1, -body * 0.45);
    ctx.stroke();
  } else {
    // A lighter muzzle.
    ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
    ctx.beginPath();
    ctx.ellipse(headAt + size * 0.22, 0, size * 0.2, thick * 0.36, 0, 0, 6.3);
    ctx.fill();
    if (look?.horned === true) {
      ctx.strokeStyle = "#efe6d2";
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(headAt - size * 0.12, -thick * 0.5);
      ctx.lineTo(headAt - size * 0.3, -thick * 1.05);
      ctx.moveTo(headAt - size * 0.12, thick * 0.5);
      ctx.lineTo(headAt - size * 0.3, thick * 1.05);
      ctx.stroke();
    }
  }

  // The ear tag, in its real color; two tags split across the middle.
  const tags = look?.tags ?? [];
  if (tags.length > 0) {
    const r = Math.max(1.25, size * 0.3);
    const ex = headAt - size * 0.18;
    const ey = -thick * 0.62;
    ctx.lineWidth = 0.35;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
    ctx.fillStyle = tags[0]!;
    ctx.beginPath();
    ctx.arc(ex, ey, r, tags.length > 1 ? Math.PI : 0, tags.length > 1 ? 2 * Math.PI : 6.3);
    ctx.fill();
    if (tags.length > 1) {
      ctx.fillStyle = tags[1]!;
      ctx.beginPath();
      ctx.arc(ex, ey, r, 0, Math.PI);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(ex, ey, r, 0, 6.3);
    ctx.stroke();
  }
  ctx.restore();
}

export function LiveHerd({
  zones,
  residents,
  animalById,
  now,
  height,
  hour,
  inHeat,
  className = "",
}: {
  readonly zones: readonly Zone[];
  readonly residents: ReadonlyMap<Ulid, readonly Resident[]>;
  readonly animalById: ReadonlyMap<string, Animal>;
  readonly now: Date;
  /** The plan's own height, against a width of 320: must match the PlacePlan under it. */
  readonly height: number;
  /** Hour of the day to show the light for. Defaults to the device clock. */
  readonly hour?: number | undefined;
  /** Cows with a heat sighted in the last day: each gets a slow ring. */
  readonly inHeat?: ReadonlySet<string> | undefined;
  readonly className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const hourRef = useRef(hour ?? now.getHours() + now.getMinutes() / 60);
  hourRef.current = hour ?? now.getHours() + now.getMinutes() / 60;

  const heatRef = useRef(inHeat);
  heatRef.current = inHeat;

  const plan = useMemo(() => planView(zones, height), [zones, height]);
  const wanted = useMemo(
    () => dotsFor(residents, animalById, zones, now),
    [residents, animalById, zones, now],
  );

  useEffect(() => {
    const canvas = ref.current;
    // A browser without a canvas or a resize watcher (a test run) just gets the plan.
    if (canvas === null || plan === undefined || typeof ResizeObserver === "undefined") return;
    const ctx = canvas.getContext("2d");
    if (ctx === null) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const shapes = new Map<Ulid, Shape>();
    for (const shape of plan.shapes) {
      if (shape.type === "area") continue;
      const xs = shape.corners.map((c) => c.x);
      const ys = shape.corners.map((c) => c.y);
      shapes.set(shape.id, {
        id: shape.id,
        corners: shape.corners,
        box: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) },
      });
    }
    const dots: Dot[] = [];
    for (const [id, kinds] of wanted) {
      const shape = shapes.get(id);
      if (shape === undefined) continue;
      const rand = seeded(hash(id));
      for (const { kind, id: animal, look } of kinds) {
        const at = pointIn(shape, rand);
        const to = pointIn(shape, rand);
        dots.push({
          kind,
          id: animal,
          look,
          ang: rand() * 6.28,
          ...at,
          tx: to.x,
          ty: to.y,
          wait: rand() * 3,
          shape: 0,
        });
      }
    }

    const css = getComputedStyle(canvas);
    const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    const ink = token("--gf-text", "#1f1a14");
    const heat = token("--gf-heat", "#9c3412");
    const night = token("--gf-action", "#1b3a5c");

    // Drawn at twice the pixels, so the plan can ease in on a pen and stay sharp.
    const ratio = Math.min(window.devicePixelRatio || 1, 2) * 2;
    const resize = () => {
      canvas.width = Math.max(1, Math.round(canvas.offsetWidth * ratio));
      canvas.height = Math.max(1, Math.round(canvas.offsetHeight * ratio));
    };
    resize();
    const watch = new ResizeObserver(resize);
    watch.observe(canvas);

    const draw = () => {
      const scale = canvas.width / plan.width;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, plan.width, plan.height);
      const dark = darkness(hourRef.current);
      if (dark > 0.02) {
        // Night falls on the ground only, never on the page around the plan.
        ctx.globalAlpha = dark * 0.17;
        ctx.fillStyle = night;
        for (const shape of shapes.values()) {
          ctx.beginPath();
          shape.corners.forEach((c, i) => (i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y)));
          ctx.closePath();
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      for (const dot of dots) drawAnimal(ctx, dot, dark, ink, heat, heatRef.current);
    };

    let frame = 0;
    let last = performance.now();
    const step = (time: number) => {
      const dt = Math.min(0.05, (time - last) / 1000);
      last = time;
      for (const dot of dots) {
        if (dot.wait > 0) {
          dot.wait -= dt;
          continue;
        }
        const dx = dot.tx - dot.x;
        const dy = dot.ty - dot.y;
        const gap = Math.hypot(dx, dy);
        const speed = dot.kind === "hen" ? 7 : dot.kind === "calf" || dot.kind === "foal" ? 6 : 4;
        if (gap < 0.8) {
          dot.wait = 1.5 + Math.random() * 5;
          // Pick the next spot inside the same place the animal started in.
          const home = [...shapes.values()].find((s) => inside(s, dot.x, dot.y));
          if (home !== undefined) {
            const to = pointIn(home, Math.random);
            dot.tx = to.x;
            dot.ty = to.y;
          }
        } else {
          // Turns toward where she is going, rather than snapping round.
          let turn = Math.atan2(dy, dx) - dot.ang;
          turn = Math.atan2(Math.sin(turn), Math.cos(turn));
          dot.ang += turn * Math.min(1, dt * 4);
          dot.x += Math.cos(dot.ang) * speed * dt;
          dot.y += Math.sin(dot.ang) * speed * dt;
        }
      }
      draw();
      frame = requestAnimationFrame(step);
    };
    draw();
    if (!still) frame = requestAnimationFrame(step);
    const onVisible = () => {
      cancelAnimationFrame(frame);
      if (document.visibilityState === "visible" && !still) {
        last = performance.now();
        frame = requestAnimationFrame(step);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [plan, wanted]);

  if (plan === undefined) return null;
  return (
    <canvas
      ref={ref}
      aria-hidden
      data-live-herd
      style={{ aspectRatio: `${plan.width} / ${plan.height}` }}
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    />
  );
}
