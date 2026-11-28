import { Link, useNavigate, useParams } from "react-router-dom";
import { usePageTitle } from "../controller/page.js";
import { useDemoGatewayPay } from "../controller/payments.js";
import { useMyOrder } from "../controller/storefront.js";
import { formatPkr, parseMoney } from "../model/money.js";
import { StorefrontShell } from "./storefront-shell.js";

/**
 * The demo payment page. It stands in for a provider's hosted checkout while
 * PAYMENT_ADAPTER=mock: no card is taken and no money moves. The button sends
 * a signed event for the exact order total through the same handler a real
 * provider webhook would use.
 */
export function PayPage() {
  const { orderNumber = "" } = useParams();
  usePageTitle(`Pay for order ${orderNumber} · Ghar ki Ronak`);
  const order = useMyOrder(orderNumber);
  const pay = useDemoGatewayPay(orderNumber);
  const navigate = useNavigate();

  const notFound =
    order.isError && (order.error as { status?: number }).status === 404;
  const data = order.data;
  const payable = data?.lifecycle_status === "PENDING_PAYMENT";
  const unavailable = (pay.error as { status?: number } | null)?.status === 404;

  return (
    <StorefrontShell>
      <main className="sf-wrap sf-narrow">
        <h1 className="sf-page-title">Pay for order {orderNumber}</h1>
        <p className="pill pill-quiet" data-testid="demo-banner">
          Demo payment page. No real money moves and no card is taken.
        </p>
        {order.isPending && (
          <p className="sf-muted" role="status">
            Loading your order…
          </p>
        )}
        {notFound && (
          <p className="form-error" role="alert">
            We could not find that order in your account.
          </p>
        )}
        {order.isError && !notFound && (
          <p className="form-error" role="alert">
            This order could not be loaded. Refresh to try again.
          </p>
        )}
        {data && !payable && (
          <p role="status">
            This order is not awaiting payment, so there is nothing to pay.
          </p>
        )}
        {data && payable && (
          <>
            <p>
              Amount due:{" "}
              <strong>{formatPkr(parseMoney(data.total_pkr))}</strong>
            </p>
            {pay.isError && (
              <p className="form-error" role="alert">
                {unavailable
                  ? "Online payment is not available right now. Please contact the shop."
                  : "The payment could not be completed. Please try again."}
              </p>
            )}
            {pay.data?.status === "REJECTED" && (
              <p className="form-error" role="alert">
                The payment was not accepted. Please contact the shop.
              </p>
            )}
            <button
              type="button"
              className="sf-button"
              disabled={pay.isPending}
              onClick={() =>
                pay.mutate(undefined, {
                  onSuccess: (outcome) => {
                    if (outcome.status === "APPLIED") {
                      void navigate(`/my-orders/${orderNumber}`);
                    }
                  }
                })
              }
            >
              {pay.isPending ? "Processing…" : "Simulate successful payment"}
            </button>
          </>
        )}
        <p>
          <Link
            className="sf-button sf-button-outline"
            to={`/my-orders/${orderNumber}`}
          >
            Back to my order
          </Link>
        </p>
      </main>
    </StorefrontShell>
  );
}
