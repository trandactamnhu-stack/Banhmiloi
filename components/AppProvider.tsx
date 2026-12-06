"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { apiFetch } from "@/lib/client/api";
import type {
  Employee,
  EmployeeLocation,
  Location,
  ShiftSchedule,
} from "@/lib/domain/types";

interface AppContextData {
  authenticated: boolean;
  currentUser: Employee | null;
  timezone: string;
  today: string;
  employees: Employee[];
  locations: Location[];
  employeeLocations: EmployeeLocation[];
  shifts: ShiftSchedule[];
}

interface OperationalContextValue {
  context: AppContextData | null;
  authenticated: boolean;
  isLoading: boolean;
  error: Error | null;
  refetchContext: () => Promise<void>;
  actorId: string;
  actor: Employee | null;
  logout: () => Promise<void>;
  isOnline: boolean;
}

const OperationalContext = createContext<OperationalContextValue | null>(null);

function OperationalProviderInner({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [isOnline, setIsOnline] = useState<boolean>(true);

  useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const { data, isLoading, error, refetch } = useQuery<AppContextData>({
    queryKey: ["app-context"],
    queryFn: () => apiFetch<AppContextData>("/api/context"),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  const actor = data?.currentUser ?? null;
  const actorId = actor?.id ?? "";
  const authenticated = Boolean(data?.authenticated && actor);

  const refetchContext = async () => {
    await refetch();
  };

  const logout = async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    queryClient.clear();
    await refetch();
  };

  return (
    <OperationalContext.Provider
      value={{
        context: data ?? null,
        authenticated,
        isLoading,
        error: error as Error | null,
        refetchContext,
        actorId,
        actor,
        logout,
        isOnline,
      }}
    >
      {children}
    </OperationalContext.Provider>
  );
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            refetchOnWindowFocus: true,
            refetchOnReconnect: true,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <OperationalProviderInner>{children}</OperationalProviderInner>
    </QueryClientProvider>
  );
}

export function useOperationalContext() {
  const ctx = useContext(OperationalContext);
  if (!ctx) {
    throw new Error("useOperationalContext must be used within AppProvider");
  }
  return ctx;
}
