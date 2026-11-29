# Slice 3: Stock availability requests

Plan: `plan.md` section 4 (Slice 3). Migration: `0010_stock_requests`. Depends on: 2C.
Mode: HITL (stock holds). Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).

## Goal

Staff report a product as out of stock. The product stays listed but cannot be ordered while the report waits for review, for at most `stock_hold_hours` (default 4). Owner or Admin approve (the product becomes "Out of stock") or decline with a note (the hold is lifted). Paid orders that contain a held or out-of-stock product show under the Needs attention group `STOCK_ISSUE`.

## Database (`0010_stock_requests`)

| Object | Rule |
|---|---|
| `product_stock_requests` | `id`, `product_id` (FK restrict), `order_id` (nullable FK), `requested_by`, `reason` (200), `status` (`PENDING`, `APPROVED`, `DECLINED`, `EXPIRED`), `expires_at`, `reviewed_by`, `reviewed_at`, `decision_note` (200), `created_at` |
| One open request per product | Partial unique index `product_stock_requests_one_pending` on `(product_id) WHERE status = 'PENDING'` |
| CHECKs | `expires_at > created_at`; open or expired rows carry no review fields; an approval names who and when; a decline also carries a non-blank note |
| Guard trigger | Status moves only from `PENDING` and never back; every other column is set once. DELETE and TRUNCATE are refused for every role (the existing `reject_modification()`) |
| `stock_hold_hours` | Seeded `4` in `system_settings` |
| Grants | App role: `SELECT, INSERT` and `UPDATE (status, reviewed_by, reviewed_at, decision_note)`. The read-only role has no access |

The permissions `product.stock.report` and `product.stock.review` were already seeded by `0001_identity`; nothing was added.

## Backend

| Item | Where |
|---|---|
| Hold decisions: `isHeld`, `heldProductIds`, `stockStates`, `STOCK_ISSUE_SQL` | `apps/api/src/modules/stock/index.ts` (imports no other module; the storefront and `POST /orders` already called it) |
| Report, list, approve, decline | `apps/api/src/modules/stock-requests/index.ts` |
| `POST /api/v1/products/:id/out-of-stock-requests` | `product.stock.report`, CSRF, `request_id` |
| `GET /api/v1/admin/out-of-stock-requests` | `product.stock.review`; `view=pending` (default) or `reviewed` |
| `POST /api/v1/admin/out-of-stock-requests/:id/approve` and `/decline` | `product.stock.review`, CSRF; decline needs a note |
| `STOCK_ISSUE` group | `orders/staff.ts`, Owner and Admin only; also in each order row's `attention_reasons` |
| Order detail lines | `product_id` and `stock_state` (`OK`, `HELD`, `OUT_OF_STOCK`) |
| `stock_hold_hours` | In `/settings`, and in `PATCH /settings/operations` (integer 1 to 72, reason required, audited) |
| Audit events | `STOCK_REPORTED`, `STOCK_REQUEST_EXPIRED`, `STOCK_REQUEST_APPROVED`, `STOCK_REQUEST_DECLINED`: ids only, never the reason or the note |

Behaviour worth knowing:
- A hold is active only while the request is `PENDING` and `expires_at` is in the future, judged by the database clock when reading. There is no timer, cron or worker.
- Report locks the product row `FOR UPDATE`; order creation reads products `FOR SHARE`. An order that commits first is kept; once the report commits no new order can include the product.
- A report on a product with a lapsed pending request first closes it as `EXPIRED` (audited) in the same transaction, then starts a new hold. A still-active request is `409 STOCK_REQUEST_EXISTS`.
- A product that is already `OUT_OF_STOCK` is `409 ALREADY_OUT_OF_STOCK`.
- An optional `order_id` must be an order the caller may see (staff scope applies, so staff get 404 for unpaid orders) and must contain the product (`422 ORDER_PRODUCT_MISMATCH`).
- The same `request_id` and body replays the stored result; a different body under it is `409 IDEMPOTENCY_CONFLICT`.
- Review takes the product lock first, then the request lock. A request that is no longer pending is `409 REQUEST_NOT_PENDING`. A lapsed request that was never closed can still be approved or declined and records its real decision.
- Approving sets `products.availability = 'OUT_OF_STOCK'` through the `products` module. Marking the product back in stock is the existing product edit.
- Customers see only `is_held`; the reporter, reason and note never reach the storefront.

## Frontend

| Place | Notes |
|---|---|
| Order detail > Items > Stock column | `Report out of stock` (with `product.stock.report`, on a paid or preparing order) opens a small form with an optional reason and **Send report**. After sending, the line shows "Held: report waiting for review"; an approved product shows "Out of stock" |
| Admin & Health > Products | `Report out of stock` on each available product |
| Admin & Health > Stock requests | Needs review and Reviewed lists. Each item shows product, reporter, order, reason and the hold state. **Approve: mark out of stock** or **Decline** (a note is required before the button is enabled) |
| Admin & Health > Settings | "Hours a stock report holds a product" (1 to 72) |
| Storefront, quick view, bag | Held: "Checking availability, temporarily unavailable". Out of stock: "Out of stock". Add to bag is disabled in both cases |
| Needs attention | The existing "Stock issue" chip now carries a count |

## Scenarios owned

55, 56, 57, 58 and 59.

## Tests

| ID | Covers |
|---|---|
| 3-S01 to S07 | One pending request per product; CHECK rules; set-once and status guard; no delete or truncate; grants; order link; seeded setting and migration recorded |
| 3-A01 to A15 | Who may report; hold effects and refusal at checkout; replay and conflict; expiry by time (clock moved by inserting a lapsed request); approve; decline; lapsed review; validation; request list; `STOCK_ISSUE` membership and clearing; order lines; checkout versus report serialization (4 rounds); `stock_hold_hours`; audit without free text; storefront exposes nothing else |
| 3-U01 to U03 | Fixed storefront wording |
| 3-E01 to E09 | Browser: report from an order line, storefront shows the hold with Add to bag disabled, Owner sees the group and declines with a required note, ordering works again, a second report approved by keyboard, product out of stock, back in stock, staff have no Stock requests page, 375 and 768 px |
