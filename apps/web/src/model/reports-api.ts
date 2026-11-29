import {
  DispatchPerformanceReportSchema,
  RefundApplicantsReportSchema,
  type DispatchPerformanceReport,
  type RefundApplicantsReport,
  type ReportBucket
} from "@orderflow/shared";
import { apiBaseUrl, createApiError } from "./api-client.js";

export interface ReportRange {
  preset: "today" | "custom";
  from: string;
  to: string;
  bucket: ReportBucket;
}

export async function fetchDispatchPerformance(
  range: ReportRange
): Promise<DispatchPerformanceReport> {
  const query = new URLSearchParams({
    preset: range.preset,
    bucket: range.bucket
  });
  if (range.preset === "custom") {
    query.set("from", range.from);
    query.set("to", range.to);
  }
  const response = await fetch(
    `${apiBaseUrl}/api/v1/reports/dispatch-performance?${query.toString()}`,
    { credentials: "include" }
  );
  if (!response.ok) throw await createApiError(response);
  return DispatchPerformanceReportSchema.parse(await response.json());
}

export async function fetchRefundApplicants(input: {
  from: string;
  to: string;
}): Promise<RefundApplicantsReport> {
  const query = new URLSearchParams({ from: input.from, to: input.to });
  const response = await fetch(
    `${apiBaseUrl}/api/v1/reports/refund-applicants?${query.toString()}`,
    { credentials: "include" }
  );
  if (!response.ok) throw await createApiError(response);
  return RefundApplicantsReportSchema.parse(await response.json());
}
