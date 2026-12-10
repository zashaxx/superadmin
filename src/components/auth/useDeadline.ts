"use client";

import { useEffect, useReducer } from "react";

// Timers can be suspended alongside a background tab. Recheck on its return.
export function useDeadline(deadline: number) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const now = Date.now();
  useEffect(() => {
    if (!Number.isFinite(deadline) || deadline <= Date.now()) {
      if (Number.isFinite(deadline)) tick();
      return;
    }
    const check = () => {
      if (Date.now() >= deadline) tick();
    };
    // Handle dates beyond setTimeout's signed 32-bit interval.
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) tick();
      else timer = setTimeout(schedule, Math.min(remaining, 2_147_483_647));
    };
    schedule();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
    };
  }, [deadline]);
  return now >= deadline;
}
