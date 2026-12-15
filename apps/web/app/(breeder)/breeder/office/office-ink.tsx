"use client";

import { ArrowCounterClockwise, Eraser, PencilSimple, Trash } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

import { saveOfficeInk } from "@/app/(breeder)/breeder/_actions";
import { INK_COLORS, type InkStroke } from "@/lib/office-ink";

/**
 * The whiteboard's drawing surface, for a tablet stylus (Eli, 2026-12-15).
 *
 * Strokes live in a unit square so they fit any screen. Pen, three marker
 * colors, a stroke eraser, undo and a clear that asks first. Every change is
 * saved behind the pen a moment after it stops, and the board comes back as it
 * was. Once a stylus has touched the board, fingers and palms are ignored.
 */

const PAPER = "#fffdf8";
const PEN_WIDTH = 3;
const SAVE_AFTER_MS = 700;
const HISTORY = 30;
const COLOR_NAMES = ["Black", "Blue", "Red"] as const;

const BTN =
  "inline-flex min-h-12 min-w-12 items-center justify-center gap-1.5 border border-edge bg-panel px-3 text-base font-semibold text-ink hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:opacity-40";

type Point = readonly [number, number];

/** Distance from a point to a segment, all in pixels. */
function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t =
    len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

export function OfficeInk({ initial }: { readonly initial: readonly InkStroke[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [strokes, setStrokes] = useState<readonly InkStroke[]>(initial);
  const strokesRef = useRef(strokes);
  const history = useRef<(readonly InkStroke[])[]>([]);
  const live = useRef<{ stroke: InkStroke; points: Point[] } | undefined>(undefined);
  const erasing = useRef(false);
  const penSeen = useRef(false);
  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  const [color, setColor] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
  const [saved, setSaved] = useState<"saved" | "saving" | "failed">("saved");
  const timer = useRef<number | undefined>(undefined);
  const [, bump] = useState(0);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const ctx = canvas.getContext("2d");
    if (ctx === null) return;
    const { width, height } = canvas;
    const scale = width / Math.max(1, canvas.clientWidth);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, width, height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const all =
      live.current === undefined
        ? strokesRef.current
        : [...strokesRef.current, live.current.stroke];
    for (const stroke of all) {
      ctx.strokeStyle = stroke.c;
      ctx.fillStyle = stroke.c;
      ctx.lineWidth = stroke.w * scale;
      const first = stroke.p[0];
      if (first === undefined) continue;
      if (stroke.p.length === 1) {
        ctx.beginPath();
        ctx.arc(first[0] * width, first[1] * height, (stroke.w * scale) / 2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(first[0] * width, first[1] * height);
      for (const point of stroke.p.slice(1)) ctx.lineTo(point[0] * width, point[1] * height);
      ctx.stroke();
    }
  }, []);

  // Size the canvas to its box, at the screen's own sharpness.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const fit = () => {
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      draw();
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [draw]);

  const save = useCallback((next: readonly InkStroke[]) => {
    setSaved("saving");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      void saveOfficeInk({ strokes: next })
        .then((result) => setSaved(result.ok ? "saved" : "failed"))
        .catch(() => setSaved("failed"));
    }, SAVE_AFTER_MS);
  }, []);

  // A stroke still waiting to be saved goes out when the board is left.
  useEffect(
    () => () => {
      if (timer.current !== undefined) {
        window.clearTimeout(timer.current);
        void saveOfficeInk({ strokes: strokesRef.current });
      }
    },
    [],
  );

  /** Every change to the drawing goes through here: remembered for Undo, then saved. */
  const commit = useCallback(
    (next: readonly InkStroke[], remember: readonly InkStroke[]) => {
      history.current = [...history.current, remember].slice(-HISTORY);
      strokesRef.current = next;
      setStrokes(next);
      save(next);
      draw();
      bump((n) => n + 1);
    },
    [draw, save],
  );

  const place = (event: ReactPointerEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return [
      Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    ];
  };

  const eraseAt = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const at: Point = [event.clientX - rect.left, event.clientY - rect.top];
    const px = (point: Point): Point => [point[0] * rect.width, point[1] * rect.height];
    const reach = 14;
    const kept = strokesRef.current.filter((stroke) => {
      const line = stroke.p.map(px);
      if (line.length === 1) return Math.hypot(line[0]![0] - at[0], line[0]![1] - at[1]) > reach;
      return !line.some((point, i) => i > 0 && distanceToSegment(at, line[i - 1]!, point) <= reach);
    });
    if (kept.length === strokesRef.current.length) return;
    // One undo step for the whole sweep of the eraser.
    if (!erasing.current) {
      erasing.current = true;
      history.current = [...history.current, strokesRef.current].slice(-HISTORY);
    }
    strokesRef.current = kept;
    setStrokes(kept);
    save(kept);
    draw();
  };

  const onDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === "pen") penSeen.current = true;
    // Palm rejection: with a stylus in use, a finger is a hand resting on the glass.
    if (event.pointerType === "touch" && penSeen.current) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    setConfirmClear(false);
    if (tool === "eraser") {
      eraseAt(event);
      live.current = undefined;
      erasing.current = erasing.current || false;
      // Mark that this pointer is sweeping, so moves keep erasing.
      live.current = { stroke: { c: INK_COLORS[0], w: 0, p: [] }, points: [] };
      return;
    }
    const point = place(event);
    live.current = {
      stroke: { c: INK_COLORS[color] ?? INK_COLORS[0], w: PEN_WIDTH, p: [point] },
      points: [point],
    };
    draw();
  };

  const onMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const current = live.current;
    if (current === undefined) return;
    if (tool === "eraser") {
      eraseAt(event);
      return;
    }
    const batch =
      typeof event.nativeEvent.getCoalescedEvents === "function"
        ? event.nativeEvent.getCoalescedEvents()
        : [];
    const rect = event.currentTarget.getBoundingClientRect();
    const sources = batch.length > 0 ? batch : [event.nativeEvent];
    for (const source of sources) {
      current.points.push([
        Math.min(1, Math.max(0, (source.clientX - rect.left) / rect.width)),
        Math.min(1, Math.max(0, (source.clientY - rect.top) / rect.height)),
      ]);
    }
    current.stroke = { ...current.stroke, p: current.points };
    draw();
  };

  const onUp = () => {
    const current = live.current;
    live.current = undefined;
    if (tool === "eraser") {
      erasing.current = false;
      bump((n) => n + 1);
      return;
    }
    if (current === undefined) return;
    commit([...strokesRef.current, current.stroke], strokesRef.current);
  };

  const undo = () => {
    const back = history.current[history.current.length - 1];
    if (back === undefined) return;
    history.current = history.current.slice(0, -1);
    strokesRef.current = back;
    setStrokes(back);
    save(back);
    draw();
    bump((n) => n + 1);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5" role="toolbar" aria-label="Pen">
        <button
          type="button"
          className={`${BTN} ${tool === "pen" ? "!border-action !bg-action/15" : ""}`}
          aria-pressed={tool === "pen"}
          onClick={() => setTool("pen")}
        >
          <PencilSimple aria-hidden size={22} weight="bold" />
          Pen
        </button>
        <button
          type="button"
          className={`${BTN} ${tool === "eraser" ? "!border-action !bg-action/15" : ""}`}
          aria-pressed={tool === "eraser"}
          onClick={() => setTool("eraser")}
        >
          <Eraser aria-hidden size={22} weight="bold" />
          Erase
        </button>
        {INK_COLORS.map((hex, index) => (
          <button
            key={hex}
            type="button"
            className={`${BTN} ${tool === "pen" && color === index ? "!border-action" : ""}`}
            aria-label={`${COLOR_NAMES[index]} ink`}
            aria-pressed={color === index}
            onClick={() => {
              setColor(index);
              setTool("pen");
            }}
          >
            <span
              aria-hidden
              className="block size-6 rounded-full border border-edge"
              style={{ background: hex }}
            />
          </button>
        ))}
        <button
          type="button"
          className={BTN}
          disabled={history.current.length === 0}
          onClick={undo}
        >
          <ArrowCounterClockwise aria-hidden size={22} weight="bold" />
          Undo
        </button>
        {confirmClear ? (
          <>
            <button
              type="button"
              className={`${BTN} !border-danger !text-danger`}
              onClick={() => {
                setConfirmClear(false);
                if (strokesRef.current.length > 0) commit([], strokesRef.current);
              }}
            >
              Yes, clear it
            </button>
            <button type="button" className={BTN} onClick={() => setConfirmClear(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button
            type="button"
            className={BTN}
            disabled={strokes.length === 0}
            onClick={() => setConfirmClear(true)}
          >
            <Trash aria-hidden size={22} weight="bold" />
            Clear
          </button>
        )}
        <span
          role="status"
          className={`ml-auto text-base ${saved === "failed" ? "font-semibold text-danger" : "text-muted"}`}
        >
          {saved === "saving" ? "Saving…" : saved === "failed" ? "Not saved. Draw again." : "Saved"}
        </span>
      </div>
      <canvas
        ref={canvasRef}
        aria-label="Whiteboard drawing"
        className="min-h-[18rem] w-full flex-1 touch-none select-none border-2 border-edge"
        style={{ background: PAPER, cursor: tool === "eraser" ? "cell" : "crosshair" }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      />
    </div>
  );
}
