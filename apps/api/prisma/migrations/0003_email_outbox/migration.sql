-- Slice 1C: the mock email outbox. Additive only.
-- One row per order, inserted inside the order transaction. The adapter only
-- updates status and error_code afterwards (architecture 10.13).

CREATE TABLE email_outbox (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id uuid NOT NULL REFERENCES orders(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    to_address varchar(320) NOT NULL,
    subject varchar(200) NOT NULL,
    body_text text NOT NULL,
    status varchar(10) NOT NULL DEFAULT 'STORED',
    error_code varchar(50),
    created_at timestamptz(6) NOT NULL DEFAULT now(),
    CONSTRAINT email_outbox_order_id_key UNIQUE (order_id),
    CONSTRAINT email_outbox_status_check CHECK (status IN ('STORED', 'FAILED')),
    CONSTRAINT email_outbox_error_code_check CHECK (
        (status = 'FAILED' AND error_code IS NOT NULL)
        OR (status = 'STORED' AND error_code IS NULL)
    )
);

CREATE INDEX email_outbox_created_at_idx ON email_outbox (created_at DESC, id DESC);

CREATE FUNCTION email_outbox_guard_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id
        OR NEW.order_id IS DISTINCT FROM OLD.order_id
        OR NEW.to_address IS DISTINCT FROM OLD.to_address
        OR NEW.subject IS DISTINCT FROM OLD.subject
        OR NEW.body_text IS DISTINCT FROM OLD.body_text
        OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'email_outbox content is immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'FAILED' AND NEW.status IS DISTINCT FROM 'FAILED' THEN
        RAISE EXCEPTION 'email_outbox FAILED is final' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER email_outbox_guard_update
    BEFORE UPDATE ON email_outbox
    FOR EACH ROW EXECUTE FUNCTION email_outbox_guard_update();
