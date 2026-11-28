-- Slice 1F: payment verification. Additive only (the orders guard trigger
-- function is replaced with the same rules plus set-once payment columns).

CREATE TABLE payment_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    provider varchar(30) NOT NULL,
    provider_event_id varchar(100) NOT NULL,
    order_id uuid REFERENCES orders(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    amount numeric(12, 2),
    currency varchar(3) NOT NULL,
    signature_valid boolean NOT NULL DEFAULT true,
    status varchar(10) NOT NULL,
    reason varchar(30),
    received_at timestamptz(6) NOT NULL DEFAULT now(),
    reviewed_by uuid REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    reviewed_at timestamptz(6),
    CONSTRAINT payment_events_provider_event_key UNIQUE (provider, provider_event_id),
    CONSTRAINT payment_events_status_check CHECK (status IN ('APPLIED', 'REJECTED')),
    CONSTRAINT payment_events_reason_check CHECK (
        reason IS NULL
        OR reason IN ('AMOUNT_MISMATCH', 'CURRENCY_MISMATCH', 'ORDER_NOT_PAYABLE', 'UNKNOWN_ORDER')
    ),
    -- An applied event has an order and no reason; a rejected one has a reason.
    -- Only an unknown order may be missing its order link.
    CONSTRAINT payment_events_status_reason CHECK (
        (status = 'APPLIED' AND reason IS NULL AND order_id IS NOT NULL)
        OR (status = 'REJECTED' AND reason IS NOT NULL
            AND (order_id IS NOT NULL OR reason = 'UNKNOWN_ORDER'))
    ),
    CONSTRAINT payment_events_amount_nonnegative CHECK (amount IS NULL OR amount >= 0),
    CONSTRAINT payment_events_currency_format CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT payment_events_signature_valid CHECK (signature_valid),
    CONSTRAINT payment_events_review_pair CHECK ((reviewed_by IS NULL) = (reviewed_at IS NULL))
);

CREATE INDEX payment_events_order_received_idx ON payment_events (order_id, received_at DESC);
CREATE INDEX payment_events_issue_idx ON payment_events (reason, reviewed_at)
    WHERE status = 'REJECTED';

CREATE FUNCTION payment_events_guard_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.provider IS DISTINCT FROM OLD.provider
       OR NEW.provider_event_id IS DISTINCT FROM OLD.provider_event_id
       OR NEW.order_id IS DISTINCT FROM OLD.order_id
       OR NEW.amount IS DISTINCT FROM OLD.amount
       OR NEW.currency IS DISTINCT FROM OLD.currency
       OR NEW.signature_valid IS DISTINCT FROM OLD.signature_valid
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.reason IS DISTINCT FROM OLD.reason
       OR NEW.received_at IS DISTINCT FROM OLD.received_at THEN
        RAISE EXCEPTION 'payment_events: this column is immutable and cannot be changed';
    END IF;
    IF OLD.reviewed_at IS NOT NULL
       AND (NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
            OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by) THEN
        RAISE EXCEPTION 'payment_events: the review is set-once and cannot be changed';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER payment_events_guard_update_trigger
    BEFORE UPDATE ON payment_events
    FOR EACH ROW EXECUTE FUNCTION payment_events_guard_update();

ALTER TABLE orders
    ADD COLUMN payment_method varchar(20),
    ADD COLUMN payment_reference varchar(100),
    ADD COLUMN payment_confirmed_by uuid
        REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE orders
    ADD CONSTRAINT orders_payment_method_check CHECK (
        payment_method IS NULL
        OR payment_method IN ('BANK_TRANSFER', 'RAAST', 'MOBILE_WALLET', 'CASH')
    ),
    -- A manual confirmation sets all three; a gateway payment sets none. Either
    -- way they only exist once the payment has been verified.
    ADD CONSTRAINT orders_payment_columns CHECK (
        (payment_method IS NULL AND payment_reference IS NULL AND payment_confirmed_by IS NULL)
        OR (payment_method IS NOT NULL AND payment_reference IS NOT NULL
            AND payment_confirmed_by IS NOT NULL AND payment_verified_at IS NOT NULL)
    );

CREATE OR REPLACE FUNCTION orders_guard_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.order_number IS DISTINCT FROM OLD.order_number
       OR NEW.public_token IS DISTINCT FROM OLD.public_token
       OR NEW.customer_user_id IS DISTINCT FROM OLD.customer_user_id
       OR NEW.source IS DISTINCT FROM OLD.source
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'orders: this column is set-once and cannot be changed';
    END IF;
    IF (OLD.payment_verified_at IS NOT NULL AND NEW.payment_verified_at IS DISTINCT FROM OLD.payment_verified_at)
       OR (OLD.dispatched_at IS NOT NULL AND NEW.dispatched_at IS DISTINCT FROM OLD.dispatched_at)
       OR (OLD.delivered_at IS NOT NULL AND NEW.delivered_at IS DISTINCT FROM OLD.delivered_at)
       OR (OLD.delivered_by IS NOT NULL AND NEW.delivered_by IS DISTINCT FROM OLD.delivered_by)
       OR (OLD.payment_method IS NOT NULL AND NEW.payment_method IS DISTINCT FROM OLD.payment_method)
       OR (OLD.payment_reference IS NOT NULL AND NEW.payment_reference IS DISTINCT FROM OLD.payment_reference)
       OR (OLD.payment_confirmed_by IS NOT NULL AND NEW.payment_confirmed_by IS DISTINCT FROM OLD.payment_confirmed_by) THEN
        RAISE EXCEPTION 'orders: this timestamp is set-once and cannot be changed';
    END IF;
    IF NEW.lifecycle_status IS DISTINCT FROM OLD.lifecycle_status
       AND NOT ((OLD.lifecycle_status, NEW.lifecycle_status) IN (
            ('PENDING_PAYMENT', 'PAID'),
            ('PENDING_PAYMENT', 'CANCELLED'),
            ('PAID', 'PREPARING'),
            ('PAID', 'CANCELLED'),
            ('PREPARING', 'PAID'),
            ('PREPARING', 'DISPATCHED'),
            ('PREPARING', 'CANCELLED'),
            ('DISPATCHED', 'DELIVERED')
       )) THEN
        RAISE EXCEPTION 'orders: lifecycle transition % to % is not allowed',
            OLD.lifecycle_status, NEW.lifecycle_status;
    END IF;
    RETURN NEW;
END;
$$;
