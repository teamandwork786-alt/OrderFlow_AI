import { Router } from "express";
import {
  DispatchPerformanceQuerySchema,
  RefundApplicantsQuerySchema
} from "@orderflow/shared";
import { requirePermission } from "../middleware/require-permission.js";
import { requireSession } from "../middleware/require-session.js";
import {
  getDispatchPerformance,
  getRefundApplicants
} from "../../modules/reports/index.js";

/**
 * Report routes (PRD FR-12). Read-only: each checks `report.view`, validates
 * the query, and lets the reports module ask the analytics service.
 */
export function createReportsRouter(): Router {
  const router = Router();

  router.get(
    "/reports/dispatch-performance",
    requireSession,
    requirePermission("report.view"),
    async (request, response) => {
      const query = DispatchPerformanceQuerySchema.parse(request.query);
      const report = await getDispatchPerformance(
        query,
        response.locals.correlationId
      );
      response.setHeader("Cache-Control", "no-store").json(report);
    }
  );

  router.get(
    "/reports/refund-applicants",
    requireSession,
    requirePermission("report.view"),
    async (request, response) => {
      const query = RefundApplicantsQuerySchema.parse(request.query);
      const report = await getRefundApplicants(
        query,
        response.locals.correlationId
      );
      response.setHeader("Cache-Control", "no-store").json(report);
    }
  );

  return router;
}
