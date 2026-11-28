import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { offlineController, useOffline } from "../controller/offline.js";
import type { CurrentUser } from "../model/api-client.js";
import { OFFLINE_OVERRIDE_BANNER } from "../model/offline-sync.js";

/** Owner and Admin, with the override on as last known, may queue a dispatch. */
export function mayQueueOfflineDispatch(
  user: CurrentUser | undefined
): boolean {
  if (!user) return false;
  return (
    (user.roles.includes("owner") || user.roles.includes("admin")) &&
    user.permissions.includes("dispatch.create") &&
    user.flags.allow_offline_dispatch_override
  );
}

/**
 * Connection state for staff pages (FR-07): a banner while offline with the
 * time of the last synchronisation, the override banner for Owner and Admin,
 * the count of queued actions, and what the last sync refused.
 */
export function OfflineStatus({ user }: { user: CurrentUser }) {
  const client = useQueryClient();
  const isStaff = user.permissions.includes("orders.read");
  useEffect(() => {
    if (isStaff) offlineController.attach(client, user);
  }, [client, isStaff, user]);
  const state = useOffline();
  if (!isStaff) return null;

  const pending = state.queue.length;
  const rejected = state.report?.rejected ?? [];
  return (
    <div className="offline-status">
      {!state.online && (
        <p
          className="offline-banner"
          role="status"
          data-testid="offline-banner"
        >
          You are offline. Orders show what was last synchronized
          {state.syncedAt ? (
            <>
              {" "}
              at{" "}
              <time dateTime={state.syncedAt}>
                {formatTime(state.syncedAt)}
              </time>
            </>
          ) : null}
          . Checklist actions are saved on this device and sent when the
          connection returns.
        </p>
      )}
      {!state.online && mayQueueOfflineDispatch(user) && (
        <p
          className="offline-banner offline-banner-override"
          role="status"
          data-testid="offline-override-banner"
        >
          {OFFLINE_OVERRIDE_BANNER}
        </p>
      )}
      {pending > 0 && (
        <p
          className="offline-pending"
          role="status"
          data-testid="offline-pending"
        >
          {state.syncing
            ? "Sending offline actions…"
            : `${pending} offline ${pending === 1 ? "action is" : "actions are"} waiting to be sent.`}
        </p>
      )}
      {rejected.length > 0 && (
        <div
          className="offline-report"
          role="alert"
          data-testid="offline-report"
        >
          <p>
            <strong>Some offline actions were not applied.</strong> Owner or
            Admin can review them under Admin &amp; Health.
          </p>
          <ul>
            {rejected.map((item) => (
              <li key={item.request_id} data-testid="offline-rejected-item">
                {item.order_number || "An order"}: {item.message}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="button button-outline"
            onClick={() => offlineController.dismissReport()}
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString();
}
