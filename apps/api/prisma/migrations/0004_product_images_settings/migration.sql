-- Slice 1D: product photos and the first system settings. Additive only.

CREATE TABLE product_images (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id uuid NOT NULL REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    file_name varchar(60) NOT NULL,
    content_type varchar(20) NOT NULL,
    byte_size integer NOT NULL,
    sort_order integer NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    created_by uuid NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    created_at timestamptz(6) NOT NULL DEFAULT now(),
    CONSTRAINT product_images_file_name_key UNIQUE (file_name),
    CONSTRAINT product_images_file_name_format CHECK (
        file_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
    ),
    CONSTRAINT product_images_content_type_check CHECK (
        content_type IN ('image/jpeg', 'image/png', 'image/webp')
    ),
    CONSTRAINT product_images_byte_size_check CHECK (byte_size > 0 AND byte_size <= 5242880)
);

CREATE INDEX product_images_product_active_idx
    ON product_images (product_id, is_active, sort_order, created_at);

-- Only sort_order and is_active may change; files and rows are never deleted.
-- A product has at most ten active images. The product row is locked first so
-- two uploads at the same moment are serialized and cannot both pass the count.
CREATE FUNCTION product_images_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    active_count integer;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.id IS DISTINCT FROM OLD.id
            OR NEW.product_id IS DISTINCT FROM OLD.product_id
            OR NEW.file_name IS DISTINCT FROM OLD.file_name
            OR NEW.content_type IS DISTINCT FROM OLD.content_type
            OR NEW.byte_size IS DISTINCT FROM OLD.byte_size
            OR NEW.created_by IS DISTINCT FROM OLD.created_by
            OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
            RAISE EXCEPTION 'product_images immutable columns cannot change'
                USING ERRCODE = '23514';
        END IF;
        IF NOT (NEW.is_active AND NOT OLD.is_active) THEN
            RETURN NEW;
        END IF;
    ELSIF NOT NEW.is_active THEN
        RETURN NEW;
    END IF;

    PERFORM 1 FROM products WHERE id = NEW.product_id FOR UPDATE;
    SELECT count(*) INTO active_count
      FROM product_images
     WHERE product_id = NEW.product_id AND is_active AND id <> NEW.id;
    IF active_count >= 10 THEN
        RAISE EXCEPTION 'a product has at most 10 active images' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER product_images_guard
    BEFORE INSERT OR UPDATE ON product_images
    FOR EACH ROW EXECUTE FUNCTION product_images_guard();

CREATE TABLE system_settings (
    key varchar(60) PRIMARY KEY,
    value jsonb NOT NULL,
    updated_by uuid REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    updated_at timestamptz(6) NOT NULL DEFAULT now()
);

-- Each later slice seeds the keys it introduces in its own migration.
INSERT INTO system_settings (key, value) VALUES
    ('delivery_charge_pkr', '"0.00"'::jsonb),
    ('sla_unstarted_hours', '24'::jsonb);
