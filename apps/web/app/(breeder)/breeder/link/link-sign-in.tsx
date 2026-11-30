"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { openBreederLink } from "@/app/(breeder)/breeder/_actions";

export function LinkSignIn() {
  const router = useRouter();
  const [state, setState] = useState<"opening" | "refused" | "none">("opening");

  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("t") ?? "";
    if (token === "") {
      setState("none");
      return;
    }
    void openBreederLink(token).then((result) => {
      if (result.ok) {
        // The token leaves the address bar, so it is not in the history.
        window.history.replaceState(null, "", "/breeder/link");
        router.replace("/breeder");
      } else {
        setState("refused");
      }
    });
  }, [router]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <h1 className="text-ink">Breeding group</h1>
      <p className="text-density text-muted">
        {state === "opening"
          ? "Opening…"
          : state === "refused"
            ? "This link no longer works. Ask for a new one."
            : "Open the link you were sent to get in."}
      </p>
    </div>
  );
}
