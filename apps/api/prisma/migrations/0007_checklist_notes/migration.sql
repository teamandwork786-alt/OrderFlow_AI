-- Slice 2A: staff checklist, exception notes, Admin staff-mode switch.
-- Additive. The orders guard trigger function is replaced with the same rules
-- plus "the checklist epoch only increases".

ALTER TABLE orders
    ADD COLUMN checklist_epoch integer NOT NULL DEFAULT 0,
    ADD CONSTRAINT orders_checklist_epoch_nonnegative CHECK (checklist_epoch >= 0);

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

CREATE TABLE order_notes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id uuid NOT NULL REFERENCES orders(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    author_id uuid NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    body varchar(500) NOT NULL,
    created_at timestamptz(6) NOT NULL DEFAULT now(),
    CONSTRAINT order_notes_body_not_blank CHECK (length(btrim(body)) > 0)
);
CREATE INDEX order_notes_order_created_idx ON order_notes (order_id, created_at);

-- Append-only for everyone, including the owner role (scenario 18).
CREATE TRIGGER order_notes_append_only
    BEFORE UPDATE OR DELETE ON order_notes
    FOR EACH ROW EXECUTE FUNCTION reject_modification();
CREATE TRIGGER order_notes_no_truncate
    BEFORE TRUNCATE ON order_notes
    FOR EACH STATEMENT EXECUTE FUNCTION reject_modification();

-- Timeline lookups read audit events by the order they mention.
CREATE INDEX audit_events_order_id_idx
    ON audit_events ((details ->> 'order_id'), created_at)
    WHERE details ? 'order_id';

INSERT INTO system_settings (key, value)
VALUES ('admin_can_perform_staff_tasks', 'false'::jsonb)
ON CONFLICT (key) DO NOTHING;
