"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { buttonClass, StatusChip } from "@galaxy-farm/ui";

import { openBreederLink } from "@/app/(breeder)/breeder/_actions";

export function LinkSignIn() {
  const router = useRouter();
  const [state, setState] = useState<"opening" | "refused" | "none">("opening");

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const token = params.get("t") ?? "";
    // The office tablet's link lands on the office screen; every other link
    // on the breeder's page. Only these two places, whatever the hash says.
    const landing = params.get("to") === "office" ? "/breeder/office" : "/breeder";
    if (token === "") {
      setState("none");
      return;
    }
    void openBreederLink(token).then((result) => {
      if (result.ok) {
        // The token leaves the address bar, so it is not in the history.
        window.history.replaceState(null, "", "/breeder/link");
        router.replace(landing);
      } else {
        setState("refused");
      }
    });
  }, [router]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-density text-center">
      <h1 className="text-ink">Breeding group</h1>
      <StatusChip
        kind={state === "refused" ? "danger" : state === "opening" ? "info" : "neutral"}
        label={
          state === "opening" ? "Opening" : state === "refused" ? "Link not working" : "No link"
        }
      />
      <p className="max-w-[45ch] text-density text-muted">
        {state === "opening"
          ? "Opening…"
          : state === "refused"
            ? "This link no longer works. Ask for a new one."
            : "Open the link you were sent to get in, or ask for a new one."}
      </p>
      {state === "none" ? (
        // A phone already let in can land here with the token gone from the
        // address (a reload after an update). A full load, not a client one:
        // this page may be the one kept from the build before.
        <a href="/breeder" className={buttonClass("secondary")}>
          Already opened it here? Go to the breeding page
        </a>
      ) : null}
    </div>
  );
}
