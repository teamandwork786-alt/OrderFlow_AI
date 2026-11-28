import { OfflineNote, useIsOnline } from "./offline-note.js";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useDeliveryCharge, useProducts } from "../controller/storefront.js";
import { useManualOrder } from "../controller/orders.js";
import {
  addMinor,
  formatMinor,
  formatPkr,
  multiplyMinor,
  parseMoney
} from "../model/money.js";

interface Line {
  key: number;
  product_id: string;
  quantity: number;
}

/** Entering a phone or WhatsApp order (FR-01). Prices come from the server. */
export function ManualOrderForm() {
  const products = useProducts();
  const delivery = useDeliveryCharge();
  const manual = useManualOrder();
  const [formKey, setFormKey] = useState(0);
  const available = (products.data ?? []).filter(
    (product) => product.availability === "AVAILABLE" && !product.is_held
  );

  if (manual.created) {
    return (
      <section className="detail-pane" aria-labelledby="manual-done">
        <h2 id="manual-done">Order created</h2>
        <p className="status-message" role="status">
          {manual.created.order_number} was created and is waiting for payment.
          It will join the work queue once payment is verified.
        </p>
        <div className="admin-actions">
          <Link
            className="button button-primary"
            to={`/orders/${manual.created.id}`}
          >
            Open {manual.created.order_number}
          </Link>
          <button
            className="button button-outline"
            type="button"
            onClick={() => {
              manual.clearCreated();
              manual.reset();
              setFormKey((key) => key + 1);
            }}
          >
            Enter another order
          </button>
        </div>
      </section>
    );
  }

  return (
    <ManualOrderFields
      key={formKey}
      products={available}
      deliveryMinor={delivery.data ?? 0n}
      manual={manual}
      loading={products.isPending}
    />
  );
}

function ManualOrderFields({
  products,
  deliveryMinor,
  manual,
  loading
}: {
  products: NonNullable<ReturnType<typeof useProducts>["data"]>;
  deliveryMinor: bigint;
  manual: ReturnType<typeof useManualOrder>;
  loading: boolean;
}) {
  const online = useIsOnline();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [reference, setReference] = useState("");
  const [lines, setLines] = useState<Line[]>([
    { key: 0, product_id: "", quantity: 1 }
  ]);
  const [nextKey, setNextKey] = useState(1);

  const priced = lines.map((line) => {
    const product = products.find((entry) => entry.id === line.product_id);
    return {
      line,
      product,
      lineMinor: product
        ? multiplyMinor(parseMoney(product.price), line.quantity)
        : 0n
    };
  });
  const subtotal = priced.reduce(
    (sum, entry) => addMinor(sum, entry.lineMinor),
    0n
  );
  const total = addMinor(subtotal, deliveryMinor);
  const chosen = priced.filter((entry) => entry.product);
  const ready = chosen.length === lines.length && lines.length > 0;

  const setLine = (key: number, change: Partial<Line>) =>
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...change } : line))
    );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    manual.mutate({
      expected_total: formatMinor(total),
      recipient_name: name.trim(),
      phone: phone.trim(),
      ...(email.trim() ? { email: email.trim() } : {}),
      delivery_address: address.trim(),
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(reference.trim() ? { external_reference: reference.trim() } : {}),
      items: lines.map((line) => ({
        product_id: line.product_id,
        quantity: line.quantity
      }))
    });
  };

  const problem = manual.error as
    (Error & { code?: string; currentTotal?: string }) | null;

  return (
    <section className="detail-pane" aria-labelledby="manual-heading">
      <Link className="detail-back" to="/orders">
        Back to the queue
      </Link>
      <h2 id="manual-heading">New manual order</h2>
      <p className="hint">
        For orders taken by phone or WhatsApp. The server works out prices; the
        total below is what the customer is told.
      </p>
      <form
        className="admin-form"
        onSubmit={submit}
        aria-label="New manual order"
      >
        <div className="admin-fields">
          <label htmlFor="mo-name">
            Customer name
            <input
              id="mo-name"
              value={name}
              maxLength={200}
              required
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label htmlFor="mo-phone">
            Phone
            <input
              id="mo-phone"
              type="tel"
              inputMode="tel"
              value={phone}
              required
              pattern="\+?[0-9]{10,15}"
              title="10 to 15 digits, with an optional + at the start"
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <label htmlFor="mo-email">
            Email (optional, for a confirmation email)
            <input
              id="mo-email"
              type="email"
              value={email}
              maxLength={320}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label htmlFor="mo-reference">
            Reference (optional, for example the chat or call)
            <input
              id="mo-reference"
              value={reference}
              maxLength={100}
              onChange={(e) => setReference(e.target.value)}
            />
          </label>
          <label htmlFor="mo-address" className="admin-wide">
            Delivery address
            <textarea
              id="mo-address"
              value={address}
              rows={3}
              minLength={8}
              maxLength={500}
              required
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
          <label htmlFor="mo-note" className="admin-wide">
            Order note (optional)
            <input
              id="mo-note"
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </div>

        <h3>Items</h3>
        {loading && (
          <p className="status-message" role="status">
            Loading products…
          </p>
        )}
        {priced.map(({ line, lineMinor, product }, index) => (
          <div className="manual-line" key={line.key}>
            <label htmlFor={`mo-product-${line.key}`}>
              Product {index + 1}
              <select
                id={`mo-product-${line.key}`}
                value={line.product_id}
                required
                onChange={(e) =>
                  setLine(line.key, { product_id: e.target.value })
                }
              >
                <option value="">Choose a product</option>
                {products.map((entry) => (
                  <option
                    key={entry.id}
                    value={entry.id}
                    disabled={lines.some(
                      (other) =>
                        other.key !== line.key && other.product_id === entry.id
                    )}
                  >
                    {entry.title} ({formatPkr(parseMoney(entry.price))})
                  </option>
                ))}
              </select>
            </label>
            <label htmlFor={`mo-qty-${line.key}`}>
              Quantity
              <input
                id={`mo-qty-${line.key}`}
                type="number"
                min={1}
                max={20}
                value={line.quantity}
                required
                onChange={(e) =>
                  setLine(line.key, {
                    quantity: Math.min(
                      20,
                      Math.max(1, Number(e.target.value) || 1)
                    )
                  })
                }
              />
            </label>
            <p className="manual-line-total">
              {product ? formatPkr(lineMinor) : ""}
            </p>
            {lines.length > 1 && (
              <button
                className="button button-outline"
                type="button"
                onClick={() =>
                  setLines((current) =>
                    current.filter((entry) => entry.key !== line.key)
                  )
                }
              >
                Remove item {index + 1}
              </button>
            )}
          </div>
        ))}
        {lines.length < 30 && (
          <button
            className="button button-outline"
            type="button"
            onClick={() => {
              setLines((current) => [
                ...current,
                { key: nextKey, product_id: "", quantity: 1 }
              ]);
              setNextKey((key) => key + 1);
            }}
          >
            Add another item
          </button>
        )}

        <p className="detail-totals" data-testid="manual-total">
          Subtotal {formatPkr(subtotal)}. Delivery {formatPkr(deliveryMinor)}.{" "}
          <strong>Total {formatPkr(total)}</strong>
        </p>

        <div className="admin-actions">
          <button
            className="button button-primary"
            type="submit"
            disabled={!online || !ready || manual.isPending}
          >
            {manual.isPending ? "Creating…" : "Create order"}
          </button>
          <OfflineNote what="Creating an order" />
          {problem && (
            <span className="form-error" role="alert">
              {describe(problem)}
            </span>
          )}
        </div>
      </form>
    </section>
  );
}

function describe(error: Error & { code?: string; currentTotal?: string }) {
  switch (error.code) {
    case "PRICE_CHANGED":
      return "A price changed while you were typing. The total above is now up to date; check it and create the order again.";
    case "PRODUCT_UNAVAILABLE":
      return "One of the products is no longer available. Remove it or choose another.";
    case "RATE_LIMITED":
      return "Too many orders in a short time. Please try again later.";
    case "FORBIDDEN":
      return "You do not have permission to create orders.";
    default:
      return error.message || "The order could not be created.";
  }
}
