"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function RetryEntry() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      className="button button-primary"
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {pending ? "Checking hospital…" : "Check again"}
    </button>
  );
}
