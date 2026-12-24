"use client";

/**
 * Which build of the app this screen is running, as of when it loaded.
 *
 * Read from the client bundle, not the server, on purpose: the question it
 * answers is "is this device on the newest code?", and a page the server drew
 * would always say yes.
 */
export function BuildStamp() {
  return (
    <p className="text-center text-sm text-muted tabular-nums">
      App build {process.env.NEXT_PUBLIC_BUILD ?? "local"}
    </p>
  );
}
