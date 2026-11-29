import { useState, type FormEvent } from "react";
import type { CustomerOrder } from "@orderflow/shared";
import { useAddressRequest } from "../controller/address.js";

const ERROR_TEXT: Record<string, string> = {
  ADDRESS_REQUEST_EXISTS:
    "You already have a request waiting for a decision on this order.",
  ADDRESS_REQUEST_WINDOW_CLOSED:
    "The time for changing the address online has passed.",
  INVALID_LIFECYCLE: "This order can no longer take an address change.",
  ADDRESS_UNCHANGED: "That is the address already on the order."
};

function when(value: string): string {
  return new Date(value).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

/**
 * "Report a wrong address" (FR-04). The customer cannot edit the address in
 * place: they ask, and the shop decides. The server holds the rules; this
 * card only reflects what `address_change_allowed` and `address_request` say.
 */
export function AddressChangeCard({ order }: { order: CustomerOrder }) {
  const submit = useAddressRequest(order.order_number);
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState("");
  const request = order.address_request;
  const beforeDispatch =
    order.lifecycle_status === "PENDING_PAYMENT" ||
    order.lifecycle_status === "PAID" ||
    order.lifecycle_status === "PREPARING";

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (address.trim().length < 8) return;
    submit.mutate(address, {
      onSuccess: () => {
        setOpen(false);
        setAddress("");
      }
    });
  };
  const problem = submit.error as (Error & { code?: string }) | null;

  return (
    <section
      className="sf-address-change"
      aria-labelledby="address-change-heading"
      data-testid="address-change"
    >
      <h2 id="address-change-heading">Wrong address?</h2>
      {request?.status === "OPEN" && (
        <div role="status" data-testid="address-request-open">
          <p>
            <strong>Address change requested.</strong> We are checking it and
            will update this page.
          </p>
          <p className="sf-muted">
            You asked on {when(request.created_at)} for:
          </p>
          <p>{request.proposed_address}</p>
        </div>
      )}
      {request?.status === "APPLIED" && (
        <p role="status" data-testid="address-request-applied">
          Your address was updated
          {request.decided_at ? ` on ${when(request.decided_at)}` : ""}.
        </p>
      )}
      {request?.status === "DECLINED" && (
        <p role="status" data-testid="address-request-declined">
          Your address change was not accepted.
          {request.decision_reason ? ` Reason: ${request.decision_reason}` : ""}
        </p>
      )}
      {request?.status === "VOID" && (
        <p role="status">The address request was closed with the order.</p>
      )}
      {order.address_change_allowed && !open && (
        <p>
          <button
            type="button"
            className="sf-button sf-button-outline"
            onClick={() => setOpen(true)}
          >
            Report a wrong address
          </button>
        </p>
      )}
      {order.address_change_allowed && open && (
        <form onSubmit={onSubmit} aria-label="Report a wrong address">
          <p className="sf-muted">
            Type the full correct address. The shop will review it before
            anything changes.
          </p>
          <label htmlFor="proposed-address">
            Correct delivery address
            <textarea
              id="proposed-address"
              rows={3}
              maxLength={500}
              required
              minLength={8}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
          </label>
          {problem && (
            <p className="form-error" role="alert">
              {(problem.code && ERROR_TEXT[problem.code]) || problem.message}
            </p>
          )}
          <p>
            <button
              type="submit"
              className="sf-button"
              disabled={submit.isPending || address.trim().length < 8}
            >
              {submit.isPending ? "Sending…" : "Send request"}
            </button>{" "}
            <button
              type="button"
              className="sf-link-button"
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
          </p>
        </form>
      )}
      {!order.address_change_allowed &&
        beforeDispatch &&
        request?.status !== "OPEN" && (
          <p className="sf-muted">
            The time for changing the address online has passed. If it is wrong,
            please contact the shop.
          </p>
        )}
    </section>
  );
}
