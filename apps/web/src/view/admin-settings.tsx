import { useEffect, useState, type FormEvent } from "react";
import { useSettings, useUpdateSettings } from "../controller/admin.js";

/** Operations settings. Later slices add their switches to this page. */
export function SettingsSection() {
  const settings = useSettings();
  const update = useUpdateSettings();
  const [charge, setCharge] = useState("");
  const [sla, setSla] = useState("");
  const [reason, setReason] = useState("");

  const data = settings.data;
  useEffect(() => {
    if (!data) return;
    setCharge(data.delivery_charge_pkr);
    setSla(String(data.sla_unstarted_hours));
  }, [data]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    update.mutate(
      {
        delivery_charge_pkr: charge,
        sla_unstarted_hours: Number(sla),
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
              disabled={update.isPending}
            >
              {update.isPending ? "Saving…" : "Save settings"}
            </button>
            {update.isError && (
              <span className="form-error" role="alert">
                {update.error.message}
              </span>
            )}
            {update.isSuccess && <span role="status">Settings saved.</span>}
          </div>
        </form>
      )}
    </section>
  );
}
