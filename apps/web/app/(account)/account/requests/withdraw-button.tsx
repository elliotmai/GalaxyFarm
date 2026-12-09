"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Button, useConfirmDelete, useToast } from "@galaxy-farm/ui";

import { cancelRequest } from "./_actions";

export function WithdrawButton({ id, label }: { readonly id: string; readonly label: string }) {
  const router = useRouter();
  const { show } = useToast();
  const confirm = useConfirmDelete();
  const [busy, startTransition] = useTransition();

  async function withdraw() {
    // Withdrawing marks the request withdrawn; it does not go to Trash, so the
    // copy says what actually happens and that the customer can ask again.
    const ok = await confirm({
      tier: "standard",
      recordName: label,
      entity: "request",
      dependents: [],
      action: "Withdraw",
      consequence: "The farm will stop looking at it.",
      undoHint: "This cannot be undone here. You can send a new request any time.",
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await cancelRequest(id);
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      show({ message: "Request withdrawn", tone: "success" });
      router.refresh();
    });
  }

  return (
    <Button variant="ghost" busy={busy} onClick={() => void withdraw()}>
      Withdraw
    </Button>
  );
}
