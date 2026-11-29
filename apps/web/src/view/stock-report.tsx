import { useState, type FormEvent } from "react";
import { useReportOutOfStock } from "../controller/stock.js";
import { OfflineNote, useIsOnline } from "./offline-note.js";

const EXISTS_TEXT = "A report for this product is already waiting for review.";

/**
 * "Report out of stock" for one product (FR-15). Used on an order line and in
 * the product list. Sending the report holds the product from new orders until
 * an Owner or Admin decides or the hold ends; the form says so.
 */
export function StockReport({
  productId,
  title,
  orderId
}: {
  productId: string;
  title: string;
  orderId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const report = useReportOutOfStock();
  const online = useIsOnline();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    report.mutate({ requestId, productId, orderId, reason });
  };
  const close = () => {
    setOpen(false);
    setReason("");
    setRequestId(crypto.randomUUID());
    report.reset();
  };

  if (report.isSuccess) {
    return (
      <p className="hint" role="status" data-testid="stock-reported">
        Reported. {title} is on hold for new orders until an Owner or Admin
        decides.
      </p>
    );
  }
  if (!open) {
    return (
      <>
        <button
          type="button"
          className="button button-outline"
          disabled={!online}
          aria-label={`Report out of stock: ${title}`}
          onClick={() => setOpen(true)}
        >
          Report out of stock
        </button>
        <OfflineNote what="Reporting a product" />
      </>
    );
  }
  const code = (report.error as { code?: string } | null)?.code;
  return (
    <form
      className="admin-form stock-report"
      onSubmit={submit}
      aria-label={`Report out of stock: ${title}`}
    >
      <p className="hint">
        The product stays listed but cannot be ordered while the report waits
        for review.
      </p>
      <label htmlFor={`stock-reason-${productId}-${orderId ?? "list"}`}>
        Reason (optional)
        <input
          id={`stock-reason-${productId}-${orderId ?? "list"}`}
          value={reason}
          maxLength={200}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      <div className="admin-actions">
        <button
          type="submit"
          className="button button-primary"
          disabled={!online || report.isPending}
        >
          {report.isPending ? "Sending…" : "Send report"}
        </button>
        <button type="button" className="button button-outline" onClick={close}>
          Cancel
        </button>
        {report.isError && (
          <span className="form-error" role="alert">
            {code === "STOCK_REQUEST_EXISTS"
              ? EXISTS_TEXT
              : report.error.message}
          </span>
        )}
      </div>
    </form>
  );
}
