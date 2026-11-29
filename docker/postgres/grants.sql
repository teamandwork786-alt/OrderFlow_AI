SELECT format(
    'GRANT CONNECT ON DATABASE %I TO orderflow_owner, orderflow_app, orderflow_ro',
    current_database()
)
\gexec

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO orderflow_app, orderflow_ro;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, orderflow_app, orderflow_ro;

GRANT SELECT, INSERT ON users TO orderflow_app;
GRANT UPDATE (name, email, updated_at) ON users TO orderflow_app;
GRANT SELECT ON roles, permissions, role_permissions TO orderflow_app;
GRANT SELECT, INSERT ON user_roles TO orderflow_app;
GRANT SELECT, INSERT ON audit_events TO orderflow_app;

REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM orderflow_app;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM orderflow_ro;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM orderflow_app, orderflow_ro;

ALTER DEFAULT PRIVILEGES FOR ROLE orderflow_owner IN SCHEMA public
    REVOKE ALL ON TABLES FROM PUBLIC, orderflow_app, orderflow_ro;
ALTER DEFAULT PRIVILEGES FOR ROLE orderflow_owner IN SCHEMA public
    REVOKE ALL ON SEQUENCES FROM PUBLIC, orderflow_app, orderflow_ro;

-- Slice 1B (0002_orders). The app role may insert orders, lines, checklist
-- rows and idempotency keys, and read products. UPDATE (updated_at) on
-- products is required by PostgreSQL for SELECT ... FOR SHARE. No UPDATE on
-- orders or order lines until the slice that needs it; never DELETE/TRUNCATE.
GRANT SELECT ON products TO orderflow_app;
GRANT UPDATE (updated_at) ON products TO orderflow_app;
GRANT SELECT, INSERT ON orders, order_items, checklist_steps, idempotency_keys TO orderflow_app;
GRANT USAGE ON SEQUENCE order_number_seq TO orderflow_app;

-- Slice 1C (0003_email_outbox). The app role inserts the stored email with
-- the order and may later update only status and error_code. Never
-- DELETE/TRUNCATE. The read-only analytics role has no access.
GRANT SELECT, INSERT ON email_outbox TO orderflow_app;
GRANT UPDATE (status, error_code) ON email_outbox TO orderflow_app;

-- Slice 1D (0004_product_images_settings). Admin and Owner create and edit
-- products through the API (SKU and id are never updated). Images may only
-- change sort_order and is_active. Settings rows are seeded by migrations;
-- the app role may change a value but never add or delete a key.
GRANT INSERT ON products TO orderflow_app;
GRANT UPDATE (title, description, category, finish, dimensions_cm, dimensions_in, badge, price_pkr, availability, updated_at) ON products TO orderflow_app;
GRANT SELECT, INSERT ON product_images TO orderflow_app;
GRANT UPDATE (sort_order, is_active) ON product_images TO orderflow_app;
GRANT SELECT ON system_settings TO orderflow_app;
GRANT UPDATE (value, updated_by, updated_at) ON system_settings TO orderflow_app;

-- Slice 1F (0006_payments). The app role records payment events and may mark
-- one reviewed. It may move an order to PAID and set the payment columns
-- (only the lifecycle module does). No DELETE or TRUNCATE anywhere. The
-- read-only analytics role has no access.
GRANT SELECT, INSERT ON payment_events TO orderflow_app;
GRANT UPDATE (reviewed_by, reviewed_at) ON payment_events TO orderflow_app;
GRANT UPDATE (lifecycle_status, order_version, payment_verified_at, payment_method, payment_reference, payment_confirmed_by) ON orders TO orderflow_app;

-- Slice 2A (0007_checklist_notes). The app role adds notes (never changes
-- them) and completes or undoes checklist steps. The epoch has no UPDATE
-- grant until Slice 4A, which is the only writer of it.
GRANT SELECT, INSERT ON order_notes TO orderflow_app;
GRANT UPDATE (is_completed, completed_at, completed_by) ON checklist_steps TO orderflow_app;

-- Slice 2B (0008_dispatch). The app role records dispatches (insert only) and
-- the dispatch and delivery columns of orders. Dispatches are never updated
-- or deleted; the read-only role has no access to the table.
GRANT SELECT, INSERT ON dispatches TO orderflow_app;
GRANT UPDATE (dispatched_at, delivered_at, delivered_by, tracking_number) ON orders TO orderflow_app;

-- Slice 2C (0009_offline). Reviews of offline sync problems are insert-only.
GRANT SELECT, INSERT ON offline_conflict_reviews TO orderflow_app;

-- Slice 3 (0010_stock_requests). Reports are inserted; only the review columns
-- change afterwards (status, who, when, note). Never deleted or truncated; the
-- read-only role has no access.
GRANT SELECT, INSERT ON product_stock_requests TO orderflow_app;
GRANT UPDATE (status, reviewed_by, reviewed_at, decision_note) ON product_stock_requests TO orderflow_app;

-- Slice 4A (0011_address_requests). The app role files and decides address
-- requests (insert, then close once) and keeps the revision history. It writes
-- the delivery address and the checklist epoch only in the apply path; the
-- address guard trigger independently refuses any other change. The pending
-- flag has no grant: a trigger derives it. No DELETE or TRUNCATE.
GRANT SELECT, INSERT ON address_change_requests, order_address_revisions TO orderflow_app;
GRANT UPDATE (status, decision_reason, decided_by, decided_at) ON address_change_requests TO orderflow_app;
GRANT UPDATE (delivery_address, checklist_epoch) ON orders TO orderflow_app;

-- Slice 4B (0012_cancellation). The app role cancels an order by writing the
-- reason and the time together with the status; a CHECK ties the three
-- together and the guard trigger makes the two new columns set-once.
GRANT UPDATE (cancellation_reason, cancelled_at) ON orders TO orderflow_app;

-- Slice 5A (0013_refunds). The app role inserts applications and their lines
-- and changes only the review and paid-outside columns afterwards. Lines are
-- never updated. No DELETE or TRUNCATE; the read-only role gets the reporting
-- view in Slice 5B, never these tables.
GRANT SELECT, INSERT ON refund_applications, refund_application_items TO orderflow_app;
GRANT UPDATE (
    status, delivery_charge_pkr, approved_amount_pkr, reviewed_by, reviewed_at, review_note,
    paid_outside_amount, paid_outside_reference, paid_outside_recorded_by, paid_outside_recorded_at
) ON refund_applications TO orderflow_app;
GRANT USAGE ON SEQUENCE refund_application_number_seq TO orderflow_app;

-- Slice 5B (0014_reporting_views). The read-only role used by the analytics
-- service reads the four reporting views and nothing else: no base table, no
-- sequence, no write of any kind.
GRANT SELECT ON report_orders_v, report_order_items_v, report_dispatches_v, report_refunds_v TO orderflow_ro;

-- Slice 5C (0015_role_revocation). The app role still has no DELETE on
-- user_roles. It may call this one function to remove one role from one user.
GRANT EXECUTE ON FUNCTION revoke_user_role(uuid, varchar) TO orderflow_app;
