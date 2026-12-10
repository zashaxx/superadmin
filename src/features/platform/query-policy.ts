const operational = new Set(["bookings", "trips", "safety-incidents"]);

export function platformQueryPolicy(resource: string) {
  const live = operational.has(resource);
  return {
    staleTime: live ? 15_000 : 300_000,
    refetchInterval: live ? 15_000 : false,
    // TanStack's focus manager pauses intervals for hidden browser tabs.
    refetchIntervalInBackground: false,
  } as const;
}
