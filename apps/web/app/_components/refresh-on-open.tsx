"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Re-asks the server once, right after the app opens.
 *
 * The household and kiosk screens open from the document cached on the device
 * (see `app/sw.ts`), so anything the server rendered into it, such as the
 * office board, may be from the last visit. One quiet refresh brings those
 * pieces up to date without holding the screen back; everything else already
 * comes from the local store.
 */
export function RefreshOnOpen() {
  const router = useRouter();
  useEffect(() => {
    router.refresh();
  }, [router]);
  return null;
}
