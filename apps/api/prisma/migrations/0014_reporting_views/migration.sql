-- Slice 5B: reporting views (FR-12, D-13, D-17).
-- Additive. The analytics service connects as orderflow_ro, which can read
-- only these views. Each view lists exactly the columns a report needs and
-- leaves out everything personal: no address, phone, email, order note,
-- public token, payment reference, audit data, settings or idempotency keys.
-- The views are owned by orderflow_owner, so they read the base tables with
-- the owner's rights; security_barrier keeps any later query condition from
-- being pushed below the view's own filter.

-- One row per order. Lifecycle status, totals and the three timestamps.
CREATE VIEW report_orders_v WITH (security_barrier = true) AS
SELECT
    o.id AS order_id,
    o.order_number,
    o.lifecycle_status,
    o.subtotal_pkr,
    o.delivery_charge_pkr,
    o.total_pkr,
    o.payment_verified_at,
    o.dispatched_at,
    o.delivered_at,
    (o.lifecycle_status = 'CANCELLED') AS is_cancelled,
    o.created_at
FROM orders o;

-- One row per order line: product, SKU and quantity for units sold.
CREATE VIEW report_order_items_v WITH (security_barrier = true) AS
SELECT
    i.order_id,
    i.product_title,
    i.product_sku,
    i.quantity
FROM order_items i;

-- One row per succeeded dispatch, with whether it was applied from the offline
-- queue. The dispatch time is the order's own timestamp (server clock).
CREATE VIEW report_dispatches_v WITH (security_barrier = true) AS
SELECT
    d.order_id,
    o.dispatched_at,
    d.is_offline
FROM dispatches d
JOIN orders o ON o.id = d.order_id;

-- One row per requested line of a refund application. The customer and the
-- reviewer appear by account name only. The paid-outside columns are the
-- typed record that money was paid outside OrderFlow; the reference is
-- already guaranteed by a CHECK not to look like an account number.
CREATE VIEW report_refunds_v WITH (security_barrier = true) AS
SELECT
    a.id AS application_id,
    a.application_number,
    a.created_at AS applied_at,
    o.order_number,
    cu.name AS customer_name,
    ri.product_title,
    ri.product_sku,
    ri.quantity,
    a.reason,
    a.status,
    ru.name AS reviewer_name,
    a.reviewed_at,
    a.delivery_charge_pkr,
    a.approved_amount_pkr,
    a.paid_outside_amount,
    a.paid_outside_reference,
    a.paid_outside_recorded_at
FROM refund_applications a
JOIN orders o ON o.id = a.order_id
LEFT JOIN users cu ON cu.id = a.customer_user_id
LEFT JOIN users ru ON ru.id = a.reviewed_by
JOIN refund_application_items ri ON ri.application_id = a.id;
