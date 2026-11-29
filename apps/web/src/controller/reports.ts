import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { REPORT_MAX_RANGE_DAYS, REPORT_TIME_ZONE } from "@orderflow/shared";
import {
  fetchDispatchPerformance,
  fetchRefundApplicants,
  type ReportRange
} from "../model/reports-api.js";

/** Today's date in Karachi as YYYY-MM-DD (the default for the date pickers). */
export function karachiToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: REPORT_TIME_ZONE
  }).format(now);
}

/** A problem with a custom range, in plain words, or null when it is usable. */
export function rangeProblem(from: string, to: string): string | null {
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  if (!DATE.test(from) || !DATE.test(to)) {
    return "Choose both a From date and a To date.";
  }
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  // Date.parse rolls 30 February over to 2 March, so compare the round trip.
  if (
    Number.isNaN(start) ||
    Number.isNaN(end) ||
    new Date(start).toISOString().slice(0, 10) !== from ||
    new Date(end).toISOString().slice(0, 10) !== to
  ) {
    return "Choose both a From date and a To date.";
  }
  if (end < start) return "The To date must not be before the From date.";
  if ((end - start) / 86_400_000 + 1 > REPORT_MAX_RANGE_DAYS) {
    return `Choose a range of at most ${REPORT_MAX_RANGE_DAYS} days.`;
  }
  return null;
}

/** "N/A" for a missing figure; otherwise days, hours and minutes. */
export function formatDuration(seconds: number | null): string {
  if (seconds === null) return "N/A";
  if (seconds < 60) return "under 1 min";
  const totalMinutes = Math.round(seconds / 60);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} d`);
  if (hours > 0) parts.push(`${hours} h`);
  if (minutes > 0 && days === 0) parts.push(`${minutes} min`);
  return parts.length > 0 ? parts.join(" ") : "0 min";
}

/** A timestamp in Karachi time, or a dash when the order has none yet. */
export function formatKarachi(value: string | null): string {
  if (value === null) return "-";
  return new Date(value).toLocaleString("en-GB", {
    timeZone: REPORT_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function excludedText(count: number): string {
  return `Excluded ${count} ${count === 1 ? "order" : "orders"} without both timestamps`;
}

export function useDispatchPerformance(range: ReportRange) {
  return useQuery({
    queryKey: ["reports", "dispatch-performance", range],
    queryFn: () => fetchDispatchPerformance(range),
    placeholderData: keepPreviousData,
    retry: false
  });
}

export function useRefundApplicants(
  range: { from: string; to: string } | null
) {
  return useQuery({
    queryKey: ["reports", "refund-applicants", range],
    queryFn: () => fetchRefundApplicants(range as { from: string; to: string }),
    enabled: range !== null,
    placeholderData: keepPreviousData,
    retry: false
  });
}
