"use client";

import { useEffect, useMemo, useRef } from "react";

import { ageInMonths, type Animal, type Ulid, type Zone } from "@galaxy-farm/core";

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
interface Wanted {
  readonly kind: Kind;
  readonly id: string;
}

interface Dot {
  kind: Kind;
  /** The animal this is, so a heat ring lands on the right one. */
  id: string;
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

const SIZE: Record<Kind, number> = { cow: 3.5, calf: 1.9, horse: 4, foal: 2.3, hen: 1.15 };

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
      if (resident.group === "cattle")
        kinds.push({ kind: young ? "calf" : "cow", id: resident.id });
      else kinds.push({ kind: young ? "foal" : "horse", id: resident.id });
    }
    out.set(at, kinds);
  }
  return out;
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
      for (const { kind, id: animal } of kinds) {
        const at = pointIn(shape, rand);
        const to = pointIn(shape, rand);
        dots.push({ kind, id: animal, ...at, tx: to.x, ty: to.y, wait: rand() * 3, shape: 0 });
      }
    }

    const css = getComputedStyle(canvas);
    const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    const ink = token("--gf-text", "#1f1a14");
    const calm = token("--gf-calm", "#4a6250");
    const heat = token("--gf-heat", "#9c3412");
    const panel = token("--gf-panel", "#fffcf6");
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
      for (const dot of dots) {
        const size = SIZE[dot.kind];
        // A soft shadow first, so each animal sits on the ground.
        ctx.globalAlpha = 0.18 * (1 - dark * 0.6);
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.ellipse(dot.x + 0.6, dot.y + size * 0.55, size * 0.95, size * 0.45, 0, 0, 6.3);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle =
          dot.kind === "hen" ? heat : dot.kind === "horse" || dot.kind === "foal" ? calm : ink;
        ctx.beginPath();
        ctx.ellipse(dot.x, dot.y, size, size * 0.74, 0, 0, 6.3);
        ctx.fill();
        ctx.strokeStyle = panel;
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }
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
          dot.x += (dx / gap) * speed * dt;
          dot.y += (dy / gap) * speed * dt;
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
