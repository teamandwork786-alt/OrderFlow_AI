-- Slice 5A: manual refund applications (FR-11, D-06, D-26).
-- Additive. A refund application is a record that staff submit and an Owner or
-- Admin reviews. Nothing here moves money or changes an order: there is no
-- payment or lifecycle column in these tables and no trigger touches orders.
-- The optional "recorded as paid outside OrderFlow" columns are set once, only
-- while the application is APPROVED_MANUALLY, and never above the order total.

CREATE SEQUENCE refund_application_number_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE refund_applications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    application_number varchar(20) NOT NULL
        DEFAULT ('RF-' || lpad(nextval('refund_application_number_seq')::text, 6, '0')),
    order_id uuid NOT NULL REFERENCES orders(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    customer_user_id uuid REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    submitted_by uuid NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    reason varchar(200) NOT NULL,
    note varchar(500),
    status varchar(20) NOT NULL DEFAULT 'SUBMITTED',
    -- Amounts are typed in by the reviewer. OrderFlow calculates nothing.
    delivery_charge_pkr numeric(12,2),
    approved_amount_pkr numeric(12,2),
    reviewed_by uuid REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    reviewed_at timestamptz(6),
    review_note varchar(200),
    paid_outside_amount numeric(12,2),
    paid_outside_reference varchar(100),
    paid_outside_recorded_by uuid REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    paid_outside_recorded_at timestamptz(6),
    created_at timestamptz(6) NOT NULL DEFAULT now(),
    CONSTRAINT refund_applications_number_key UNIQUE (application_number),
    CONSTRAINT refund_applications_status_check CHECK (
        status IN ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED_MANUALLY', 'DECLINED', 'CLOSED')
    ),
    CONSTRAINT refund_applications_reason_not_blank CHECK (length(btrim(reason)) > 0),
    CONSTRAINT refund_applications_amounts_check CHECK (
        (delivery_charge_pkr IS NULL OR delivery_charge_pkr >= 0)
        AND (approved_amount_pkr IS NULL OR approved_amount_pkr > 0)
    ),
    -- A submitted application has no review; every later status names the
    -- reviewer and the time; a decline carries its note.
    CONSTRAINT refund_applications_review_fields CHECK (
        (status = 'SUBMITTED'
            AND reviewed_by IS NULL AND reviewed_at IS NULL AND review_note IS NULL)
        OR (status <> 'SUBMITTED' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
    ),
    CONSTRAINT refund_applications_decline_note CHECK (
        status <> 'DECLINED' OR (review_note IS NOT NULL AND length(btrim(review_note)) > 0)
    ),
    -- Amounts the reviewer enters belong to an approval.
    CONSTRAINT refund_applications_amounts_need_approval CHECK (
        (delivery_charge_pkr IS NULL AND approved_amount_pkr IS NULL)
        OR status IN ('APPROVED_MANUALLY', 'CLOSED')
    ),
    -- The paid-outside record is all four fields or none, and the reference
    -- may not look like a card or account number (twelve or more digits).
    CONSTRAINT refund_applications_paid_outside_fields CHECK (
        (paid_outside_amount IS NULL AND paid_outside_reference IS NULL
            AND paid_outside_recorded_by IS NULL AND paid_outside_recorded_at IS NULL)
        OR (paid_outside_amount > 0
            AND paid_outside_reference IS NOT NULL
            AND length(btrim(paid_outside_reference)) > 0
            AND paid_outside_recorded_by IS NOT NULL
            AND paid_outside_recorded_at IS NOT NULL)
    ),
    CONSTRAINT refund_applications_reference_no_account_number CHECK (
        paid_outside_reference IS NULL
        OR paid_outside_reference !~ '[0-9]([ -]?[0-9]){11,}'
    )
);

-- One open application per order.
CREATE UNIQUE INDEX refund_applications_one_open
    ON refund_applications (order_id) WHERE status IN ('SUBMITTED', 'UNDER_REVIEW');
CREATE INDEX refund_applications_status_created_idx
    ON refund_applications (status, created_at DESC);
CREATE INDEX refund_applications_order_idx ON refund_applications (order_id);

-- The requested lines: a snapshot, written with the application, never changed.
CREATE TABLE refund_application_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id uuid NOT NULL REFERENCES refund_applications(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    order_item_id uuid NOT NULL REFERENCES order_items(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    product_title varchar(200) NOT NULL,
    product_sku varchar(50) NOT NULL,
    quantity integer NOT NULL CHECK (quantity > 0),
    unit_price_pkr numeric(12,2) NOT NULL CHECK (unit_price_pkr >= 0),
    CONSTRAINT refund_application_items_line_key UNIQUE (application_id, order_item_id)
);

-- An application may only be made for a paid order that was dispatched,
-- delivered, or cancelled after payment (D-06), and names the order's customer.
CREATE FUNCTION refund_applications_check_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    target orders%ROWTYPE;
BEGIN
    SELECT * INTO target FROM orders WHERE id = NEW.order_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'refund_applications: the order does not exist';
    END IF;
    IF target.payment_verified_at IS NULL
        OR target.lifecycle_status NOT IN ('DISPATCHED', 'DELIVERED', 'CANCELLED') THEN
        RAISE EXCEPTION 'refund_applications: only a paid order that was dispatched, delivered or cancelled can have one';
    END IF;
    IF NEW.customer_user_id IS DISTINCT FROM target.customer_user_id THEN
        RAISE EXCEPTION 'refund_applications: the customer must be the order''s customer';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER refund_applications_check_insert
    BEFORE INSERT ON refund_applications
    FOR EACH ROW EXECUTE FUNCTION refund_applications_check_insert();

-- Status graph, set-once columns, amount limits and the paid-outside rules.
CREATE FUNCTION refund_applications_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    order_total numeric(12,2);
    order_delivery numeric(12,2);
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id
        OR NEW.application_number IS DISTINCT FROM OLD.application_number
        OR NEW.order_id IS DISTINCT FROM OLD.order_id
        OR NEW.customer_user_id IS DISTINCT FROM OLD.customer_user_id
        OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
        OR NEW.reason IS DISTINCT FROM OLD.reason
        OR NEW.note IS DISTINCT FROM OLD.note
        OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'refund_applications: this column is set once';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
        IF NOT (
            (OLD.status = 'SUBMITTED' AND NEW.status IN ('UNDER_REVIEW', 'APPROVED_MANUALLY', 'DECLINED'))
            OR (OLD.status = 'UNDER_REVIEW' AND NEW.status IN ('APPROVED_MANUALLY', 'DECLINED'))
            OR (OLD.status IN ('APPROVED_MANUALLY', 'DECLINED') AND NEW.status = 'CLOSED')
        ) THEN
            RAISE EXCEPTION 'refund_applications: status cannot move from % to %', OLD.status, NEW.status;
        END IF;
    END IF;

    SELECT total_pkr, delivery_charge_pkr INTO order_total, order_delivery
      FROM orders WHERE id = NEW.order_id;

    -- Reviewer-entered amounts are set once, with the approval.
    IF OLD.approved_amount_pkr IS NOT NULL
        AND NEW.approved_amount_pkr IS DISTINCT FROM OLD.approved_amount_pkr THEN
        RAISE EXCEPTION 'refund_applications: the approved amount is set once';
    END IF;
    IF OLD.delivery_charge_pkr IS NOT NULL
        AND NEW.delivery_charge_pkr IS DISTINCT FROM OLD.delivery_charge_pkr THEN
        RAISE EXCEPTION 'refund_applications: the delivery charge amount is set once';
    END IF;
    IF NEW.approved_amount_pkr IS NOT NULL AND NEW.approved_amount_pkr > order_total THEN
        RAISE EXCEPTION 'refund_applications: the approved amount is above the order total';
    END IF;
    IF NEW.delivery_charge_pkr IS NOT NULL AND NEW.delivery_charge_pkr > order_delivery THEN
        RAISE EXCEPTION 'refund_applications: the delivery charge amount is above the order delivery charge';
    END IF;

    -- Paid outside OrderFlow: once, only while APPROVED_MANUALLY, at most the total.
    IF OLD.paid_outside_amount IS NOT NULL THEN
        IF NEW.paid_outside_amount IS DISTINCT FROM OLD.paid_outside_amount
            OR NEW.paid_outside_reference IS DISTINCT FROM OLD.paid_outside_reference
            OR NEW.paid_outside_recorded_by IS DISTINCT FROM OLD.paid_outside_recorded_by
            OR NEW.paid_outside_recorded_at IS DISTINCT FROM OLD.paid_outside_recorded_at THEN
            RAISE EXCEPTION 'refund_applications: the paid-outside record is set once';
        END IF;
    ELSIF NEW.paid_outside_amount IS NOT NULL THEN
        IF OLD.status <> 'APPROVED_MANUALLY' OR NEW.status <> 'APPROVED_MANUALLY' THEN
            RAISE EXCEPTION 'refund_applications: a paid-outside record needs an application in APPROVED_MANUALLY';
        END IF;
        IF NEW.paid_outside_amount > order_total THEN
            RAISE EXCEPTION 'refund_applications: the paid-outside amount is above the order total';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER refund_applications_guard_update
    BEFORE UPDATE ON refund_applications
    FOR EACH ROW EXECUTE FUNCTION refund_applications_guard();
CREATE TRIGGER refund_applications_append_only
    BEFORE DELETE ON refund_applications
    FOR EACH ROW EXECUTE FUNCTION reject_modification();
CREATE TRIGGER refund_applications_no_truncate
    BEFORE TRUNCATE ON refund_applications
    FOR EACH STATEMENT EXECUTE FUNCTION reject_modification();

-- A requested line belongs to the application's order and asks for no more
-- than was ordered.
CREATE FUNCTION refund_application_items_check() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    ordered integer;
    line_order uuid;
    app_order uuid;
BEGIN
    SELECT quantity, order_id INTO ordered, line_order
      FROM order_items WHERE id = NEW.order_item_id;
    SELECT order_id INTO app_order FROM refund_applications WHERE id = NEW.application_id;
    IF line_order IS DISTINCT FROM app_order THEN
        RAISE EXCEPTION 'refund_application_items: the line is not on the application''s order';
    END IF;
    IF NEW.quantity > ordered THEN
        RAISE EXCEPTION 'refund_application_items: the quantity is above the quantity ordered';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER refund_application_items_check
    BEFORE INSERT ON refund_application_items
    FOR EACH ROW EXECUTE FUNCTION refund_application_items_check();
CREATE TRIGGER refund_application_items_append_only
    BEFORE UPDATE OR DELETE ON refund_application_items
    FOR EACH ROW EXECUTE FUNCTION reject_modification();
CREATE TRIGGER refund_application_items_no_truncate
    BEFORE TRUNCATE ON refund_application_items
    FOR EACH STATEMENT EXECUTE FUNCTION reject_modification();
