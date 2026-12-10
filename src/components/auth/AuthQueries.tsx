"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { browserSession } from "@/lib/session/browser-session";

function freshClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, networkMode: "always" },
      mutations: { retry: false, gcTime: 0, networkMode: "always" },
    },
  });
}

export function AuthQueries({
  children,
  protectedScope = false,
}: {
  children: ReactNode;
  protectedScope?: boolean;
}) {
  const [{ client, generation }, setCache] = useState(() => ({
    client: freshClient(),
    generation: 0,
  }));
  useEffect(() => {
    if (!protectedScope) return;
    return browserSession.onInvalidation(() => {
      client.clear();
      setCache({ client: freshClient(), generation: generation + 1 });
    });
  }, [protectedScope, client, generation]);
  return (
    <QueryClientProvider key={generation} client={client}>
      {children}
    </QueryClientProvider>
  );
}
