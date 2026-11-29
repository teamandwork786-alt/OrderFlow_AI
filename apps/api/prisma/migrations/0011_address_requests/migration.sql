-- Slice 4A: customer address change requests (FR-04).
-- Additive. A customer proposes a corrected address within the submission
-- window; an Owner or Admin applies or declines it. While a request is OPEN the
-- order is hidden from staff and neither the checklist nor dispatch may run.
-- Replaces the dispatch precondition function and the orders guard function.

ALTER TABLE orders
    ADD COLUMN has_pending_address_request boolean NOT NULL DEFAULT false;

CREATE TABLE address_change_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id uuid NOT NULL REFERENCES orders(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    requested_by uuid NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    proposed_address varchar(500) NOT NULL,
    status varchar(10) NOT NULL DEFAULT 'OPEN',
    decision_reason varchar(200),
    decided_by uuid REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    decided_at timestamptz(6),
    created_at timestamptz(6) NOT NULL DEFAULT now(),
    CONSTRAINT address_change_requests_status_check
        CHECK (status IN ('OPEN', 'APPLIED', 'DECLINED', 'VOID')),
    CONSTRAINT address_change_requests_address_not_blank
        CHECK (length(btrim(proposed_address)) > 0),
    -- An open request carries no decision; every closed one names who and when;
    -- a decline carries its reason.
    CONSTRAINT address_change_requests_decision_fields CHECK (
        (status = 'OPEN'
            AND decided_by IS NULL AND decided_at IS NULL AND decision_reason IS NULL)
        OR (status IN ('APPLIED', 'VOID')
            AND decided_by IS NOT NULL AND decided_at IS NOT NULL)
        OR (status = 'DECLINED'
            AND decided_by IS NOT NULL AND decided_at IS NOT NULL
            AND decision_reason IS NOT NULL AND length(btrim(decision_reason)) > 0)
    )
);

-- One open request per order (ADDRESS_REQUEST_EXISTS).
CREATE UNIQUE INDEX address_change_requests_one_open
    ON address_change_requests (order_id) WHERE status = 'OPEN';
CREATE INDEX address_change_requests_order_idx
    ON address_change_requests (order_id, created_at DESC);
CREATE INDEX address_change_requests_status_created_idx
    ON address_change_requests (status, created_at);

-- The proposed address and who asked never change; status leaves OPEN once.
CREATE FUNCTION address_change_requests_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id
        OR NEW.order_id IS DISTINCT FROM OLD.order_id
        OR NEW.requested_by IS DISTINCT FROM OLD.requested_by
        OR NEW.proposed_address IS DISTINCT FROM OLD.proposed_address
        OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'address_change_requests: this column is set once';
    END IF;
    IF OLD.status <> 'OPEN' OR NEW.status = 'OPEN' THEN
        RAISE EXCEPTION 'address_change_requests: only an open request can be decided';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER address_change_requests_guard_update
    BEFORE UPDATE ON address_change_requests
    FOR EACH ROW EXECUTE FUNCTION address_change_requests_guard();
CREATE TRIGGER address_change_requests_no_delete
    BEFORE DELETE ON address_change_requests
    FOR EACH ROW EXECUTE FUNCTION reject_modification();
CREATE TRIGGER address_change_requests_no_truncate
    BEFORE TRUNCATE ON address_change_requests
    FOR EACH STATEMENT EXECUTE FUNCTION reject_modification();

-- A request can only be filed for an order before dispatch, inside the window
-- (the server clock decides). The window governs filing only; an open request
-- stays open until it is decided.
CREATE FUNCTION address_change_requests_check_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    order_status text;
    order_created timestamptz;
    window_hours integer;
BEGIN
    IF NEW.status <> 'OPEN' THEN
        RAISE EXCEPTION 'address_change_requests: a new request starts open';
    END IF;
    SELECT lifecycle_status, created_at INTO order_status, order_created
      FROM orders WHERE id = NEW.order_id;
    IF order_status IS NULL OR order_status NOT IN ('PENDING_PAYMENT', 'PAID', 'PREPARING') THEN
        RAISE EXCEPTION 'address_change_requests: the order can no longer take an address change';
    END IF;
    SELECT (value #>> '{}')::integer INTO window_hours
      FROM system_settings WHERE key = 'address_change_window_hours';
    IF window_hours IS NULL THEN
        RAISE EXCEPTION 'address_change_requests: the address change window is not configured';
    END IF;
    IF now() >= order_created + make_interval(hours => window_hours) THEN
        RAISE EXCEPTION 'address_change_requests: the submission window has closed';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER address_change_requests_check_insert_trigger
    BEFORE INSERT ON address_change_requests
    FOR EACH ROW EXECUTE FUNCTION address_change_requests_check_insert();

-- The flag on orders is derived, never written by application code. It runs
-- with the owner's rights, so the app role needs no UPDATE grant on the column,
-- and it does not touch order_version.
CREATE FUNCTION address_change_requests_sync_flag() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    UPDATE orders
       SET has_pending_address_request = EXISTS (
            SELECT 1 FROM address_change_requests
             WHERE order_id = NEW.order_id AND status = 'OPEN')
     WHERE id = NEW.order_id;
    RETURN NULL;
END;
$$;

CREATE TRIGGER address_change_requests_sync_flag_trigger
    AFTER INSERT OR UPDATE ON address_change_requests
    FOR EACH ROW EXECUTE FUNCTION address_change_requests_sync_flag();

-- Previous addresses, kept for good. Append-only, even for the owner role.
CREATE TABLE order_address_revisions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id uuid NOT NULL REFERENCES orders(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    request_id uuid NOT NULL REFERENCES address_change_requests(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    previous_address varchar(500) NOT NULL,
    changed_by uuid NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    created_at timestamptz(6) NOT NULL DEFAULT now(),
    CONSTRAINT order_address_revisions_one_per_request UNIQUE (request_id)
);
CREATE INDEX order_address_revisions_order_idx
    ON order_address_revisions (order_id, created_at);

CREATE TRIGGER order_address_revisions_append_only
    BEFORE UPDATE OR DELETE ON order_address_revisions
    FOR EACH ROW EXECUTE FUNCTION reject_modification();
CREATE TRIGGER order_address_revisions_no_truncate
    BEFORE TRUNCATE ON order_address_revisions
    FOR EACH STATEMENT EXECUTE FUNCTION reject_modification();

-- Same function as 0008 plus two rules: the delivery address changes only to
-- the proposed address of an open request (on an order not yet dispatched),
-- and the pending flag changes only from inside the sync trigger.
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

-- Replaces the 0008 function: the same two rules plus "no open address request".
CREATE OR REPLACE FUNCTION dispatches_check_preconditions() RETURNS trigger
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
    IF EXISTS (
        SELECT 1 FROM address_change_requests
         WHERE order_id = NEW.order_id AND status = 'OPEN') THEN
        RAISE EXCEPTION 'dispatch is blocked while an address change request is open';
    END IF;
    RETURN NEW;
END;
$$;

-- How many hours after the order is placed a customer may still file a request.
INSERT INTO system_settings (key, value)
VALUES ('address_change_window_hours', '4'::jsonb)
ON CONFLICT (key) DO NOTHING;
