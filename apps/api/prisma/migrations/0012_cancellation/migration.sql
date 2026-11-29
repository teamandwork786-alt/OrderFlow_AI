-- Slice 4B: cancellation before dispatch (FR-09).
-- Additive. An Owner or Admin cancels an order that has not been dispatched.
-- The reason and the time are kept on the order; both are set once and only
-- together with the CANCELLED status. Replaces the orders guard function.

ALTER TABLE orders
    ADD COLUMN cancellation_reason varchar(200),
    ADD COLUMN cancelled_at timestamptz(6);

-- No earlier code could cancel an order, so only hand-made fixtures can be
-- CANCELLED already. Give them the required fields so the CHECK below holds.
UPDATE orders
   SET cancelled_at = created_at,
       cancellation_reason = 'Cancelled before cancellation reasons were recorded'
 WHERE lifecycle_status = 'CANCELLED' AND cancelled_at IS NULL;

ALTER TABLE orders
    ADD CONSTRAINT orders_cancellation_fields CHECK (
        (lifecycle_status = 'CANCELLED'
            AND cancelled_at IS NOT NULL
            AND cancellation_reason IS NOT NULL
            AND length(btrim(cancellation_reason)) > 0)
        OR (lifecycle_status <> 'CANCELLED'
            AND cancelled_at IS NULL
            AND cancellation_reason IS NULL)
    );

-- Same function as 0011 plus one rule: the cancellation fields are set once.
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
       OR (OLD.tracking_number IS NOT NULL AND NEW.tracking_number IS DISTINCT FROM OLD.tracking_number)
       OR (OLD.payment_method IS NOT NULL AND NEW.payment_method IS DISTINCT FROM OLD.payment_method)
       OR (OLD.payment_reference IS NOT NULL AND NEW.payment_reference IS DISTINCT FROM OLD.payment_reference)
       OR (OLD.payment_confirmed_by IS NOT NULL AND NEW.payment_confirmed_by IS DISTINCT FROM OLD.payment_confirmed_by)
       OR (OLD.cancelled_at IS NOT NULL AND NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at)
       OR (OLD.cancellation_reason IS NOT NULL AND NEW.cancellation_reason IS DISTINCT FROM OLD.cancellation_reason) THEN
        RAISE EXCEPTION 'orders: this timestamp is set-once and cannot be changed';
    END IF;
    IF NEW.checklist_epoch < OLD.checklist_epoch THEN
        RAISE EXCEPTION 'orders: checklist_epoch only increases';
    END IF;
    IF NEW.delivery_address IS DISTINCT FROM OLD.delivery_address THEN
        IF OLD.lifecycle_status NOT IN ('PENDING_PAYMENT', 'PAID', 'PREPARING')
           OR NOT EXISTS (
                SELECT 1 FROM address_change_requests r
                 WHERE r.order_id = OLD.id AND r.status = 'OPEN'
                   AND r.proposed_address = NEW.delivery_address) THEN
            RAISE EXCEPTION 'orders: the delivery address changes only by applying an open address change request';
        END IF;
    END IF;
    IF NEW.has_pending_address_request IS DISTINCT FROM OLD.has_pending_address_request
       AND pg_trigger_depth() < 2 THEN
        RAISE EXCEPTION 'orders: has_pending_address_request is derived from address_change_requests';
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
