"use client";

import { Sparkle } from "@phosphor-icons/react";
import { useEffect, useState } from "react";

/**
 * Ask Hive, from the Ask box: the household assistant that can look things up
 * and draft changes across the farm, kitchen, tasks and calendar. It lives in
 * Hive, so it opens as Hive's own page in a frame over this screen
 * (`/ask?app=galaxyfarm`, Hive's src/hive/AskFrame.jsx), signed in the way the
 * rest of Hive is. Whatever was typed rides in the address fragment, which no
 * server ever sees. Needs a connection; the box's own answers do not.
 */
const HIVE = "https://hive.flyingdoublemranch.com";
const HIVE_DEV = "https://dev--fridge-board-7u23.netlify.app";

const hiveOrigin = () => (/^(dev|sandbox)--/.test(window.location.hostname) ? HIVE_DEV : HIVE);

export function AskHiveButton({ text, onOpen }: { text: string; onOpen: () => void }) {
  const [online, setOnline] = useState(false);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  if (!online || text.trim() === "") return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="inline-flex min-h-target items-center gap-2 self-start rounded-density border border-rule bg-panel px-3.5 text-sm font-medium text-ink hover:border-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
    >
      <Sparkle aria-hidden size={18} weight="fill" />
      Ask Hive about this
    </button>
  );
}

/** Hive's Ask page over the screen. `onSaved` runs when a drafted change was confirmed there. */
export function AskHiveFrame({
  text,
  onClose,
  onSaved,
}: {
  text: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const origin = hiveOrigin();
  useEffect(() => {
    const heard = (event: MessageEvent) => {
      if (event.origin !== origin) return;
      const data = event.data as { type?: string; close?: boolean; saved?: boolean } | null;
      if (data?.type !== "hive:ask") return;
      if (data.saved === true) onSaved();
      if (data.close === true) onClose();
    };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, [origin, onClose, onSaved]);
  return (
    <div className="fixed inset-0 z-[100] bg-canvas">
      <iframe
        title="Ask Hive"
        src={`${origin}/ask?app=galaxyfarm#q=${encodeURIComponent(text)}`}
        allow="microphone"
        className="h-full w-full border-0"
      />
    </div>
  );
}
