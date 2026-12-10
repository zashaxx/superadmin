"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import App from "../App";
import { AdminProvider } from "../state/AdminContext";

export default function HospitalRoot({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 8000, retry: 1, refetchOnWindowFocus: true },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AdminProvider>
        <App>{children}</App>
      </AdminProvider>
    </QueryClientProvider>
  );
}
