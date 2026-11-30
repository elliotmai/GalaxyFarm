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
    const ok = await confirm({
      tier: "standard",
      recordName: label,
      entity: "request",
      dependents: [],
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
