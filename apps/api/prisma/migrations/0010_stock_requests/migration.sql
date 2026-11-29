-- Slice 3: stock availability requests (FR-15).
-- Additive. A staff report holds a product from new orders until an Owner or
-- Admin decides or the hold lapses. The hold is evaluated on read; nothing
-- here, and no job, ever expires a row on a timer.

CREATE TABLE product_stock_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id uuid NOT NULL REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    order_id uuid REFERENCES orders(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    requested_by uuid NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    reason varchar(200),
    status varchar(10) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'APPROVED', 'DECLINED', 'EXPIRED')),
    expires_at timestamptz(6) NOT NULL,
    reviewed_by uuid REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    reviewed_at timestamptz(6),
    decision_note varchar(200),
    created_at timestamptz(6) NOT NULL DEFAULT now(),
    CONSTRAINT product_stock_requests_expiry_after_creation CHECK (expires_at > created_at),
    -- Open or lapsed requests carry no review; a review names who and when;
    -- a decline carries its note.
    CONSTRAINT product_stock_requests_review_fields CHECK (
        (status IN ('PENDING', 'EXPIRED')
            AND reviewed_by IS NULL AND reviewed_at IS NULL AND decision_note IS NULL)
        OR (status = 'APPROVED' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
        OR (status = 'DECLINED' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
            AND decision_note IS NOT NULL AND length(btrim(decision_note)) > 0)
    )
);

-- One open request per product (FR-15: STOCK_REQUEST_EXISTS).
CREATE UNIQUE INDEX product_stock_requests_one_pending
    ON product_stock_requests (product_id) WHERE status = 'PENDING';
CREATE INDEX product_stock_requests_status_created_idx
    ON product_stock_requests (status, created_at DESC);

-- Status moves only from PENDING, never back; everything else is set once.
CREATE FUNCTION product_stock_requests_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id
        OR NEW.product_id IS DISTINCT FROM OLD.product_id
        OR NEW.order_id IS DISTINCT FROM OLD.order_id
        OR NEW.requested_by IS DISTINCT FROM OLD.requested_by
        OR NEW.reason IS DISTINCT FROM OLD.reason
        OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
        OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'product_stock_requests: this column is set once';
    END IF;
    IF OLD.status <> 'PENDING' THEN
        RAISE EXCEPTION 'product_stock_requests: only a pending request can change';
    END IF;
    IF NEW.status = 'PENDING' THEN
        RAISE EXCEPTION 'product_stock_requests: only a pending request can change';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER product_stock_requests_guard_update
    BEFORE UPDATE ON product_stock_requests
    FOR EACH ROW EXECUTE FUNCTION product_stock_requests_guard();
CREATE TRIGGER product_stock_requests_append_only
    BEFORE DELETE ON product_stock_requests
    FOR EACH ROW EXECUTE FUNCTION reject_modification();
CREATE TRIGGER product_stock_requests_no_truncate
    BEFORE TRUNCATE ON product_stock_requests
    FOR EACH STATEMENT EXECUTE FUNCTION reject_modification();

-- How long a report holds a product, in hours (Owner or Admin may change it).
INSERT INTO system_settings (key, value)
VALUES ('stock_hold_hours', '4'::jsonb)
ON CONFLICT (key) DO NOTHING;
