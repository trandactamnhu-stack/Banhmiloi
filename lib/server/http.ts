import crypto from "crypto";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: NO_STORE_HEADERS,
  });
}

export function jsonError(
  code: "VALIDATION" | "UNAUTHORIZED" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "INTERNAL",
  message: string,
  status: number,
  extra?: Record<string, unknown>
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...extra,
      },
    },
    {
      status,
      headers: NO_STORE_HEADERS,
    }
  );
}

export function handleApiError(err: unknown) {
  if (err instanceof ZodError) {
    const first = err.errors[0];
    return jsonError(
      "VALIDATION",
      first ? `${first.path.join(".")}: ${first.message}` : "Dữ liệu không hợp lệ",
      400,
      { issues: err.errors.map((e) => ({ path: e.path.join("."), message: e.message })) }
    );
  }

  if (err instanceof ApiHttpError) {
    return jsonError(err.code, err.message, err.status, err.extra);
  }

  // Never leak stack traces or secrets in API responses (Section 11.1)
  console.error("[API_ERROR]", err instanceof Error ? err.message : "Unknown error");
  return jsonError("INTERNAL", "Đã có lỗi xảy ra trên hệ thống. Vui lòng thử lại.", 500);
}

export class ApiHttpError extends Error {
  constructor(
    public code: "VALIDATION" | "UNAUTHORIZED" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "INTERNAL",
    message: string,
    public status: number,
    public extra?: Record<string, unknown>
  ) {
    super(message);
  }
}

export function hashPayload(payload: unknown): string {
  const canonical = JSON.stringify(payload ?? {});
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

