-- Slice 2B: dispatch and delivery.
-- Additive. Adds the tracking number to orders (set once, only on a dispatched
-- order), the dispatches table with its precondition trigger, and a lock on
-- the checklist once an order has left preparation.

ALTER TABLE orders
    ADD COLUMN tracking_number varchar(30),
    ADD CONSTRAINT orders_tracking_format CHECK (
        tracking_number IS NULL OR tracking_number ~ '^[A-Za-z0-9-]{6,30}$'
    ),
    ADD CONSTRAINT orders_tracking_needs_dispatch CHECK (
        tracking_number IS NULL OR dispatched_at IS NOT NULL
    );

-- Search by tracking number is an exact, case-sensitive match.
CREATE INDEX orders_tracking_number_idx ON orders (tracking_number)
    WHERE tracking_number IS NOT NULL;

-- Same function as 0007 plus: tracking_number is set once.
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
       OR (OLD.payment_confirmed_by IS NOT NULL AND NEW.payment_confirmed_by IS DISTINCT FROM OLD.payment_confirmed_by) THEN
        RAISE EXCEPTION 'orders: this timestamp is set-once and cannot be changed';
    END IF;
    IF NEW.checklist_epoch < OLD.checklist_epoch THEN
        RAISE EXCEPTION 'orders: checklist_epoch only increases';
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

-- Only succeeded dispatches exist, so one row per order is "one succeeded
-- dispatch per order". Slice 2C adds the offline columns.
CREATE TABLE dispatches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id uuid NOT NULL REFERENCES orders(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    tracking_number varchar(30) NOT NULL,
    courier_name varchar(50),
    dispatched_by uuid NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    created_at timestamptz(6) NOT NULL DEFAULT now(),
    CONSTRAINT dispatches_tracking_format CHECK (tracking_number ~ '^[A-Za-z0-9-]{6,30}$'),
    CONSTRAINT dispatches_one_per_order UNIQUE (order_id)
);

CREATE FUNCTION dispatches_check_preconditions() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    current_status text;
    completed integer;
BEGIN
    SELECT lifecycle_status INTO current_status FROM orders WHERE id = NEW.order_id;
    IF current_status IS DISTINCT FROM 'PREPARING' THEN
        RAISE EXCEPTION 'dispatch requires the order to be preparing';
    END IF;
    SELECT count(*) INTO completed
      FROM checklist_steps WHERE order_id = NEW.order_id AND is_completed;
    IF completed <> 5 THEN
        RAISE EXCEPTION 'dispatch requires all five checklist steps to be complete';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER dispatches_preconditions
    BEFORE INSERT ON dispatches
    FOR EACH ROW EXECUTE FUNCTION dispatches_check_preconditions();

CREATE TRIGGER dispatches_append_only
    BEFORE UPDATE OR DELETE ON dispatches
    FOR EACH ROW EXECUTE FUNCTION reject_modification();
CREATE TRIGGER dispatches_no_truncate
    BEFORE TRUNCATE ON dispatches
    FOR EACH STATEMENT EXECUTE FUNCTION reject_modification();

-- The checklist is locked once an order has left preparation.
CREATE FUNCTION checklist_steps_lock_after_dispatch() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    current_status text;
BEGIN
    SELECT lifecycle_status INTO current_status FROM orders WHERE id = NEW.order_id;
    IF current_status IN ('DISPATCHED', 'DELIVERED', 'CANCELLED') THEN
        RAISE EXCEPTION 'checklist is locked for an order that is %', current_status;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER checklist_steps_locked
    BEFORE UPDATE ON checklist_steps
    FOR EACH ROW EXECUTE FUNCTION checklist_steps_lock_after_dispatch();
