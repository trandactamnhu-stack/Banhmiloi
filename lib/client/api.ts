"use client";

export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, unknown>
  ) {
    super(message);
  }
}

export function createRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function apiFetch<T>(
  url: string,
  options?: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    actorId?: string | null;
  }
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (options?.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options?.actorId) {
    headers["x-actor-id"] = options.actorId;
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method: options?.method ?? "GET",
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ApiClientError(
      0,
      "NETWORK_ERROR",
      "Mất kết nối mạng. Thao tác chưa được lưu — vui lòng kiểm tra mạng và thử lại."
    );
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const errObj = data?.error;
    throw new ApiClientError(
      res.status,
      errObj?.code || "UNKNOWN",
      errObj?.message || `Lỗi máy chủ (${res.status})`,
      errObj
    );
  }

  return data as T;
}

