import { useEffect, useState, type FormEvent } from "react";
import {
  useSettings,
  useUpdateAdminStaffMode,
  useUpdateOfflineOverride,
  useUpdateSettings
} from "../controller/admin.js";
import { useCurrentUser } from "../controller/auth.js";
import { OfflineNote, useIsOnline } from "./offline-note.js";

/** Operations settings. Later slices add their switches to this page. */
export function SettingsSection() {
  const settings = useSettings();
  const update = useUpdateSettings();
  const online = useIsOnline();
  const [charge, setCharge] = useState("");
  const [sla, setSla] = useState("");
  const [holdHours, setHoldHours] = useState("");
  const [reason, setReason] = useState("");

  const data = settings.data;
  useEffect(() => {
    if (!data) return;
    setCharge(data.delivery_charge_pkr);
    setSla(String(data.sla_unstarted_hours));
    setHoldHours(String(data.stock_hold_hours));
  }, [data]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    update.mutate(
      {
        delivery_charge_pkr: charge,
        sla_unstarted_hours: Number(sla),
        stock_hold_hours: Number(holdHours),
        reason
      },
      { onSuccess: () => setReason("") }
    );
  };

  return (
    <section className="card" aria-labelledby="settings-heading">
      <h2 id="settings-heading">Settings</h2>
      <p className="hint">
        Every change needs a reason and is recorded with the old and new value.
      </p>
      {settings.isPending && (
        <p className="status-message" role="status">
          Loading settings…
        </p>
      )}
      {settings.isError && !data && (
        <p className="form-error" role="alert">
          Settings could not be loaded. Refresh the page to try again.
        </p>
      )}
      {data && (
        <form
          className="admin-form"
          onSubmit={submit}
          aria-label="Operations settings"
        >
          <div className="admin-fields">
            <label htmlFor="setting-delivery">
              Delivery charge (PKR)
              <input
                id="setting-delivery"
                value={charge}
                inputMode="decimal"
                pattern="[0-9]{1,10}(\.[0-9]{1,2})?"
                title="An amount such as 150 or 150.00"
                required
                onChange={(event) => setCharge(event.target.value)}
              />
            </label>
            <label htmlFor="setting-sla">
              Hours before an unstarted order is overdue
              <input
                id="setting-sla"
                type="number"
                min={1}
                max={720}
                value={sla}
                required
                onChange={(event) => setSla(event.target.value)}
              />
            </label>
            <label htmlFor="setting-stock-hold">
              Hours a stock report holds a product
              <input
                id="setting-stock-hold"
                type="number"
                min={1}
                max={72}
                value={holdHours}
                required
                onChange={(event) => setHoldHours(event.target.value)}
              />
            </label>
            <label htmlFor="setting-reason" className="admin-wide">
              Reason for the change
              <input
                id="setting-reason"
                value={reason}
                maxLength={200}
                required
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
          </div>
          <div className="admin-actions">
            <button
              className="button button-primary"
              type="submit"
              disabled={!online || update.isPending}
            >
              {update.isPending ? "Saving…" : "Save settings"}
            </button>
            <OfflineNote what="Changing settings" />
            {update.isError && (
              <span className="form-error" role="alert">
                {update.error.message}
              </span>
            )}
            {update.isSuccess && <span role="status">Settings saved.</span>}
          </div>
        </form>
      )}
      {data && (
        <AdminStaffModeSwitch enabled={data.admin_can_perform_staff_tasks} />
      )}
      {data && (
        <OfflineOverrideSwitch enabled={data.allow_offline_dispatch_override} />
      )}
    </section>
  );
}

/**
 * Owner-only switch (settings.owner). When on, Admin accounts may complete
 * checklist steps. Every change needs a reason and is audited.
 */
function AdminStaffModeSwitch({ enabled }: { enabled: boolean }) {
  const isOwner = useCurrentUser().data?.permissions.includes("settings.owner");
  const change = useUpdateAdminStaffMode();
  const online = useIsOnline();
  const [reason, setReason] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    change.mutate(
      { enabled: !enabled, reason: reason.trim() },
      { onSuccess: () => setReason("") }
    );
  };
  return (
    <form
      className="admin-form admin-staff-mode"
      onSubmit={submit}
      aria-label="Admin staff mode"
    >
      <h3>Admin staff mode</h3>
      <p className="hint" role="status">
        Admin accounts can complete checklist steps: {enabled ? "On" : "Off"}.
      </p>
      {isOwner ? (
        <>
          <label htmlFor="staff-mode-reason">
            Reason for changing Admin staff mode
            <input
              id="staff-mode-reason"
              value={reason}
              maxLength={200}
              required
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <div className="admin-actions">
            <button
              className="button button-outline"
              type="submit"
              disabled={!online || change.isPending || reason.trim() === ""}
            >
              {enabled
                ? "Turn off Admin staff mode"
                : "Turn on Admin staff mode"}
            </button>
            <OfflineNote what="Changing this switch" />
            {change.isError && (
              <span className="form-error" role="alert">
                {change.error.message}
              </span>
            )}
          </div>
        </>
      ) : (
        <p className="hint">Only the Owner can change this.</p>
      )}
    </form>
  );
}

/**
 * Owner-only switch (settings.owner), online only. Admin does not see it.
 * When on, Owner and Admin may queue a dispatch while offline; the server
 * checks the switch again when the queue is sent.
 */
function OfflineOverrideSwitch({ enabled }: { enabled: boolean }) {
  const isOwner = useCurrentUser().data?.permissions.includes("settings.owner");
  const change = useUpdateOfflineOverride();
  const online = useIsOnline();
  const [reason, setReason] = useState("");
  if (!isOwner) return null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    change.mutate(
      { enabled: !enabled, reason: reason.trim() },
      { onSuccess: () => setReason("") }
    );
  };
  return (
    <form
      className="admin-form offline-override"
      onSubmit={submit}
      aria-label="Offline dispatch override"
    >
      <h3>Offline dispatch override</h3>
      <p className="hint" role="status">
        Owner and Admin can queue a dispatch while offline:{" "}
        {enabled ? "On" : "Off"}.
      </p>
      <p className="hint" data-testid="override-warning">
        Warning: if two devices both dispatch the same order offline, the first
        to synchronise wins and the second is rejected, but a second physical
        parcel may already have left.
      </p>
      <label htmlFor="override-reason">
        Reason for changing the offline dispatch override
        <input
          id="override-reason"
          value={reason}
          maxLength={200}
          required
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      <div className="admin-actions">
        <button
          className="button button-outline"
          type="submit"
          disabled={!online || change.isPending || reason.trim() === ""}
        >
          {enabled
            ? "Turn off offline dispatch override"
            : "Turn on offline dispatch override"}
        </button>
        <OfflineNote what="Changing the override" />
        {change.isError && (
          <span className="form-error" role="alert">
            {change.error.message}
          </span>
        )}
      </div>
    </form>
  );
}
