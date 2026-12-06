"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/client/api";
import type {
  Employee,
  EmployeeLocation,
  Location,
  ShiftSchedule,
} from "@/lib/domain/types";

interface AppContextData {
  appMode: string;
  timezone: string;
  today: string;
  employees: Employee[];
  locations: Location[];
  employeeLocations: EmployeeLocation[];
  shifts: ShiftSchedule[];
}

interface OperationalContextValue {
  context: AppContextData | null;
  isLoading: boolean;
  error: Error | null;
  refetchContext: () => void;
  actorId: string;
  actor: Employee | null;
  setActorId: (id: string) => void;
  isOnline: boolean;
}

const OperationalContext = createContext<OperationalContextValue | null>(null);

const ACTOR_STORAGE_KEY = "loi_demo_actor_id";

function OperationalProviderInner({ children }: { children: React.ReactNode }) {
  const [actorId, setActorIdState] = useState<string>("");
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

  useEffect(() => {
    if (!data?.employees?.length) return;
    const activeEmps = data.employees.filter((e) => e.active);
    const saved =
      typeof window !== "undefined" ? window.localStorage.getItem(ACTOR_STORAGE_KEY) : null;
    if (saved && activeEmps.some((e) => e.id === saved)) {
      setActorIdState(saved);
    } else if (activeEmps.length > 0 && !actorId) {
      setActorIdState(activeEmps[0].id);
    }
  }, [data, actorId]);

  const setActorId = (id: string) => {
    setActorIdState(id);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(ACTOR_STORAGE_KEY, id);
      document.cookie = `loi_demo_actor_id=${encodeURIComponent(id)}; path=/; SameSite=Lax`;
    }
  };

  useEffect(() => {
    if (actorId && typeof document !== "undefined") {
      document.cookie = `loi_demo_actor_id=${encodeURIComponent(actorId)}; path=/; SameSite=Lax`;
    }
  }, [actorId]);

  const actor = useMemo(
    () => data?.employees.find((e) => e.id === actorId) ?? null,
    [data, actorId]
  );

  return (
    <OperationalContext.Provider
      value={{
        context: data ?? null,
        isLoading,
        error: error as Error | null,
        refetchContext: () => void refetch(),
        actorId,
        actor,
        setActorId,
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

