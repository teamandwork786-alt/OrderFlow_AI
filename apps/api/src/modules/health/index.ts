import type { AdminHealth } from "@orderflow/shared";
import { config } from "../../config.js";
import { prisma } from "../../db/prisma.js";
import { countOpenAddressRequests } from "../address-requests/index.js";
import { countFailedEmails24h } from "../email/index.js";
import { countUnreviewedOfflineIssues } from "../offline-sync/index.js";
import { paymentActivity } from "../payments/index.js";
import {
  getAdminStaffMode,
  getOfflineDispatchOverride
} from "../settings/index.js";
import { stockRequestCounts } from "../stock-requests/index.js";

/**
 * The status panel behind `GET /admin/health` (PRD FR-14). Every figure comes
 * from the module that owns it; this module only gathers them. It holds no
 * secrets and returns no customer data: counts, times and switch states.
 */
export async function getAdminHealth(options: {
  paymentAdapter: "mock" | undefined;
}): Promise<AdminHealth> {
  let databaseState: AdminHealth["database_state"] = "ok";
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    databaseState = "unavailable";
  }
  const [
    payments,
    unreviewedOffline,
    openAddress,
    stock,
    failedEmails,
    override,
    staffMode
  ] = await Promise.all([
    paymentActivity(),
    countUnreviewedOfflineIssues(),
    countOpenAddressRequests(),
    stockRequestCounts(),
    countFailedEmails24h(),
    getOfflineDispatchOverride(),
    getAdminStaffMode()
  ]);
  return {
    checked_at: new Date().toISOString(),
    database_state: databaseState,
    last_payment_event_at: payments.last_event_at
      ? payments.last_event_at.toISOString()
      : null,
    rejected_payment_events_24h: payments.rejected_24h,
    unreviewed_offline_issues: unreviewedOffline,
    open_address_requests: openAddress,
    active_stock_holds: stock.active_holds,
    pending_stock_requests: stock.pending_requests,
    failed_emails_24h: failedEmails,
    allow_offline_dispatch_override: override,
    admin_can_perform_staff_tasks: staffMode,
    payment_adapter: options.paymentAdapter ?? "none",
    email_adapter: config.EMAIL_ADAPTER
  };
}
