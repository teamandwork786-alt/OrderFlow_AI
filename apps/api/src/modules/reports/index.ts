import {
  DispatchPerformanceReportSchema,
  RefundApplicantsReportSchema,
  type DispatchPerformanceQuery,
  type DispatchPerformanceReport,
  type RefundApplicantsQuery,
  type RefundApplicantsReport
} from "@orderflow/shared";
import type { ZodType } from "zod";
import { config } from "../../config.js";
import { DomainError } from "../errors/domain-error.js";
import { logger } from "../../observability/logger.js";

const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Reports (PRD FR-12, architecture 10.9). This module holds no report logic and
 * no SQL: the route has already checked `report.view`, and this forwards the
 * validated query to the analytics service with the internal secret and the
 * request's correlation id. The browser's cookies and headers are never sent.
 * The answer is checked against the shared schema before it is returned.
 */
async function forward<T>(
  path: string,
  params: Record<string, string>,
  schema: ZodType<T>,
  correlationId: string
): Promise<T> {
  const base = config.ANALYTICS_URL;
  const secret = config.INTERNAL_SERVICE_SECRET;
  if (!base || !secret) {
    throw new DomainError(
      "REPORTS_UNAVAILABLE",
      "Reports are not available right now.",
      503
    );
  }
  const url = new URL(`/internal/reports/${path}`, base);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "X-Internal-Secret": secret,
        "X-Correlation-Id": correlationId
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch {
    logger.warn(
      { correlation_id: correlationId },
      "analytics service did not answer"
    );
    throw new DomainError(
      "REPORTS_UNAVAILABLE",
      "Reports are not available right now.",
      503
    );
  }

  if (!upstream.ok) {
    logger.error(
      { correlation_id: correlationId, upstream_status: upstream.status },
      "analytics service refused or failed"
    );
    throw new DomainError(
      "REPORT_SERVICE_ERROR",
      "The report could not be built.",
      502
    );
  }
  const parsed = schema.safeParse(await upstream.json().catch(() => null));
  if (!parsed.success) {
    logger.error(
      { correlation_id: correlationId },
      "analytics service sent an unexpected answer"
    );
    throw new DomainError(
      "REPORT_SERVICE_ERROR",
      "The report could not be built.",
      502
    );
  }
  return parsed.data;
}

export function getDispatchPerformance(
  query: DispatchPerformanceQuery,
  correlationId: string
): Promise<DispatchPerformanceReport> {
  const params: Record<string, string> = {
    preset: query.preset,
    bucket: query.bucket
  };
  if (query.preset === "custom" && query.from && query.to) {
    params.from = query.from;
    params.to = query.to;
  }
  return forward(
    "dispatch-performance",
    params,
    DispatchPerformanceReportSchema,
    correlationId
  );
}

export function getRefundApplicants(
  query: RefundApplicantsQuery,
  correlationId: string
): Promise<RefundApplicantsReport> {
  return forward(
    "refund-applicants",
    { from: query.from, to: query.to },
    RefundApplicantsReportSchema,
    correlationId
  );
}
