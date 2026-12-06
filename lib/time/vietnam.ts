export const DEFAULT_TIMEZONE = process.env.APP_TIMEZONE || "Asia/Ho_Chi_Minh";

/**
 * Returns YYYY-MM-DD in Asia/Ho_Chi_Minh (UTC+7).
 */
export function getBusinessDateVN(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: DEFAULT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date);
}

/**
 * Returns HH:MM in Asia/Ho_Chi_Minh.
 */
export function formatTimeVN(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: DEFAULT_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

/**
 * Returns DD/MM/YYYY HH:MM in Asia/Ho_Chi_Minh.
 */
export function formatDateTimeVN(date: Date | string | null | undefined): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: DEFAULT_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

/**
 * Converts a local business date (YYYY-MM-DD) + local time (HH:MM or HH:MM:SS) in UTC+7
 * into a UTC Date object.
 */
export function localDateTimeToUtc(businessDate: string, localTime: string): Date {
  const normalizedTime = localTime.length === 5 ? `${localTime}:00` : localTime;
  return new Date(`${businessDate}T${normalizedTime}+07:00`);
}

/**
 * Adds days to a YYYY-MM-DD string safely.
 */
export function addDaysToBusinessDate(businessDate: string, days: number): string {
  const d = new Date(`${businessDate}T00:00:00+07:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return getBusinessDateVN(d);
}

export interface ShiftScheduleLike {
  id: string;
  name: string;
  start_local: string;
  end_local: string;
  active: boolean;
  sort_order: number;
}

/**
 * Computes policy deadline according to Section 7.1:
 * - URGENT: null (hiển thị "Cần xử lý ngay", không tự gán hạn số phút giả)
 * - HIGH: end of current shift (if shift configured)
 * - MEDIUM: start of next active shift (same day if later, otherwise first active shift next day)
 */
export function computePolicyDeadline(params: {
  priority: "URGENT" | "HIGH" | "MEDIUM";
  businessDate: string | null;
  shiftId: string | null;
  shifts: ShiftScheduleLike[];
}): string | null {
  const { priority, businessDate, shiftId, shifts } = params;
  if (priority === "URGENT") return null;
  if (!businessDate || !shiftId) return null;

  const activeShifts = [...shifts]
    .filter((s) => s.active)
    .sort((a, b) => a.start_local.localeCompare(b.start_local));

  if (activeShifts.length === 0) return null;

  const currentIdx = activeShifts.findIndex((s) => s.id === shiftId);
  if (currentIdx === -1) return null;

  const currentShift = activeShifts[currentIdx];

  if (priority === "HIGH") {
    // End of current shift (handle overnight shift if end < start)
    const endDate =
      currentShift.end_local < currentShift.start_local
        ? addDaysToBusinessDate(businessDate, 1)
        : businessDate;
    return localDateTimeToUtc(endDate, currentShift.end_local).toISOString();
  }

  // MEDIUM: before start of next active shift
  if (currentIdx + 1 < activeShifts.length) {
    const nextShift = activeShifts[currentIdx + 1];
    return localDateTimeToUtc(businessDate, nextShift.start_local).toISOString();
  }

  // Next active shift is the first shift of the following day
  const tomorrow = addDaysToBusinessDate(businessDate, 1);
  return localDateTimeToUtc(tomorrow, activeShifts[0].start_local).toISOString();
}

