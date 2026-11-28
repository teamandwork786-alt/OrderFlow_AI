-- Slice 1E: staff order search and manual orders. Additive only.

ALTER TABLE orders
    ADD COLUMN external_reference varchar(100),
    ADD COLUMN phone_normalized varchar(20)
        GENERATED ALWAYS AS (regexp_replace(recipient_phone, '[^0-9]', '', 'g')) STORED;

-- A reference to the phone or WhatsApp conversation only makes sense for a
-- manual order; storefront orders never carry one.
ALTER TABLE orders
    ADD CONSTRAINT orders_external_reference_source
    CHECK (external_reference IS NULL OR source = 'MANUAL');

-- Exact phone search (full normalized number only).
CREATE INDEX orders_phone_normalized_idx ON orders (phone_normalized);

-- Queue filters by lifecycle and sorts Pending by payment time, oldest first.
CREATE INDEX orders_queue_idx ON orders (lifecycle_status, payment_verified_at);

-- Order-number prefix search ("OF-0001").
CREATE INDEX orders_number_prefix_idx ON orders (order_number text_pattern_ops);
