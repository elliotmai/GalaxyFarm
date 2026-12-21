"use client";

import type { SaleLot } from "@galaxy-farm/module-cattle";
import { useEffect, useRef, useState } from "react";

type Link = SaleLot["links"][number];

/** The player page a Vimeo or YouTube link embeds as, if it is one. */
function embedUrl(raw: string): string | undefined {
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^www\./, "");
    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const id = /(\d{6,})/.exec(url.pathname)?.[1];
      return id === undefined ? undefined : `https://player.vimeo.com/video/${id}`;
    }
    if (host === "youtu.be") return `https://www.youtube.com/embed/${url.pathname.slice(1)}`;
    if (host === "youtube.com" || host === "m.youtube.com") {
      const id = url.searchParams.get("v");
      return id === null ? undefined : `https://www.youtube.com/embed/${id}`;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

const isStream = (raw: string) => /\.m3u8(\?|$)/i.test(raw);

/** Our own copy's address, when the link has one saved. */
function useSavedUrl(lotId: string, link: Link): string | undefined {
  const [url, setUrl] = useState<string | undefined>();
  useEffect(() => {
    if (link.savedKey === undefined) return;
    let live = true;
    void fetch(`/api/storage/saved?lotId=${lotId}&url=${encodeURIComponent(link.url)}`)
      .then((r) => (r.ok ? r.json() : undefined))
      .then((body: { state?: string; url?: string } | undefined) => {
        if (live && body?.state === "saved") setUrl(body.url);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [lotId, link.url, link.savedKey]);
  return url;
}

function Stream({ src, label }: { src: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (video === null) return;
    if (video.canPlayType("application/vnd.apple.mpegurl") !== "") {
      video.src = src;
      return;
    }
    let stop: (() => void) | undefined;
    void import("hls.js").then(({ default: Hls }) => {
      if (!Hls.isSupported()) return;
      const hls = new Hls();
      hls.loadSource(src);
      hls.attachMedia(video);
      // crud-guard: allow-unconfirmed — tears down the video player, destroys no record
      stop = () => hls.destroy();
    });
    return () => stop?.();
  }, [src]);
  return (
    <video
      ref={ref}
      controls
      playsInline
      preload="metadata"
      aria-label={label}
      className="aspect-video w-full bg-black"
    />
  );
}

function Item({ lotId, link }: { lotId: string; link: Link }) {
  const saved = useSavedUrl(lotId, link);
  const label = link.label ?? "Video";
  const src = saved ?? link.url;
  const embed = embedUrl(link.url);
  if (link.kind === "photo") {
    return <img src={src} alt={link.label ?? "Lot picture"} loading="lazy" className="w-full" />;
  }
  if (link.kind !== "video") return null;
  if (saved === undefined && embed !== undefined) {
    return (
      <iframe
        src={embed}
        title={label}
        loading="lazy"
        allow="fullscreen; picture-in-picture"
        allowFullScreen
        className="aspect-video w-full border-0 bg-black"
      />
    );
  }
  if (saved === undefined && isStream(link.url)) return <Stream src={link.url} label={label} />;
  return (
    <video
      src={src}
      controls
      playsInline
      preload="metadata"
      aria-label={label}
      className="aspect-video w-full bg-black"
    />
  );
}

/** The lot's pictures and videos played right on its sheet, not behind a link. */
export function LotMedia({ lot }: { lot: SaleLot }) {
  const shown = lot.links.filter((l) => l.kind === "photo" || l.kind === "video");
  if (shown.length === 0) return null;
  return (
    <section aria-label="Pictures and videos" className="flex flex-col gap-3">
      {shown.map((link) => (
        <Item key={link.url} lotId={lot.id} link={link} />
      ))}
    </section>
  );
}
