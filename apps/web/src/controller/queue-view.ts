import { useSearchParams } from "react-router-dom";
import { AttentionReasonSchema } from "@orderflow/shared";
import type { CurrentUser } from "../model/api-client.js";
import { resolveView } from "../model/queue-view.js";

/**
 * The queue's view, attention filter and an updater, all kept in the address
 * bar so the stage pipeline and the queue pane always agree.
 */
export function useQueueView(user: CurrentUser) {
  const [params, setParams] = useSearchParams();
  const canViewAll = user.permissions.includes("payment.confirm");
  const view = resolveView(params.get("view"), canViewAll);
  const parsedReason = AttentionReasonSchema.safeParse(params.get("reason"));
  const reason = parsedReason.success ? parsedReason.data : null;
  const update = (next: Record<string, string | null>) => {
    const copy = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next)) {
      if (value) copy.set(key, value);
      else copy.delete(key);
    }
    setParams(copy, { replace: true });
  };
  return { params, view, reason, canViewAll, update };
}
