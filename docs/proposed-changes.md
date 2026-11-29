# Proposed changes

Append-only. Agents record conflicts here; humans decide. Nothing in this file has been applied to `PRD.md`, `docs/architecture.md` or `AGENTS.md`.

## 2026-11-27: Slice 1B `0002_orders` columns (conflict between context note and plan)

Found while preparing Slice 1B. Decision recorded: human approved decision D1 of the Slice 1B plan on 2026-11-27.

| Item | Detail |
|---|---|
| Documents | `docs/SLICE_1B_CONTEXT_AND_UI.md` (section A, `orders`, `idempotency_keys`) against `plan.md` section 6 and AGENTS 8.5 (additive, created by the slice that first uses the table or column). |
| Conflict | The context note lists `external_reference`, `has_pending_address_request`, `checklist_epoch`, `phone_normalized`, an `endpoint` column on `idempotency_keys`, and payment and cancellation columns in `0002_orders`. Their first use is a later slice (4A address requests and epoch, 1F payment and cancellation, 1E phone search). |
| Option A (taken) | Follow `plan.md` and AGENTS 8.5: create only what Slice 1B uses; each later slice adds its columns in its own migration. |
| Option B | Create all listed columns now. Rejected: breaks the per-slice additive rule and ships unused schema. |
| Effect | `0002_orders` has no `has_pending_address_request`, `checklist_epoch`, `phone_normalized`, `external_reference`, payment or cancellation columns, and `idempotency_keys` has no `endpoint` column (the key is the actor and the request id, and the route has a single owner in 1B). Slice 1B tests do not need them. |
| Follow-up for the human | If the context note is kept as a reference, mark section A as "indicative; `plan.md` section 6 governs". |

## 2026-11-28: Slice 1E gaps found while implementing the staff queue

Found by the AI agent while building Slice 1E. Nothing below has been applied to `PRD.md`, `docs/architecture.md` or `AGENTS.md`. Each item needs a human decision.

| Item | Detail |
|---|---|
| Tracking search before tracking exists | `plan.md` lists search by tracking number under Slice 1E, but `orders.tracking_number` is created by Slice 2B (dispatch). Taken for now: Slice 1E searches order number prefix, customer name and exact phone; the tracking clause is added in Slice 2B together with the column, and the rows return `tracking_number: null` until then. Decision needed: confirm, or move the column into `0005_order_search`. |
| Confirmation email for manual orders | PRD FR-01 requires an email only for customer orders and says the confirmation is sent after commit. It does not say whether a manual order with an optional email gets one. Taken for now: a manual order stores one `email_outbox` row only when staff typed an email; none otherwise. Decision needed: confirm, or never email manual orders. |
| Response of the manual create | PRD FR-01 does not define the staff response body. Taken for now: `{ id, order_number, lifecycle_status, total_pkr }`, because a staff profile cannot read a `PENDING_PAYMENT` order back through the scoped queue. Decision needed: confirm. |
| Order-created rate limit for staff | The 10 per hour per user limit applies to manual orders too. A busy Intake user on the phone may reach it. Decision needed: keep, or raise it for `orders.create` holders. |
| Cancelled orders and staff scope | architecture 10.16 lets staff open a cancelled order "they already worked". Taken for now: a cancelled order is visible to a staff user who completed at least one checklist step on it, and to nobody else outside Owner and Admin. Decision needed: confirm this reading. |

## 2026-11-28: Slice 1F gaps found while implementing payment verification

Found by the AI agent while building Slice 1F. Nothing below has been applied to `PRD.md`, `docs/architecture.md` or `AGENTS.md`. Each item needs a human decision.

| Item | Detail |
|---|---|
| Name of the customer pay link field | The customer order view needs a place to pay. `payment_url` would be the natural name, but test 1B-A19 (and AGENTS 5.9) keep any field containing `payment` out of the customer view. Taken for now: `checkout_url`. Decision needed: keep the name, or change the 1B-A19 rule. |
| Definition of `PAYMENT_ISSUE` | PRD scenario 54 names only an event for a cancelled or already-paid order. Taken for now: also an unpaid order whose latest event was rejected (wrong amount or currency) and not reviewed. Reviewing the event clears it. Shown to Owner and Admin only. Decision needed: confirm or narrow to scenario 54. |
| Who sees the payment reference | Taken for now: method for every staff profile, reference and the list of events for Owner and Admin only. PRD does not say. |
| Webhook response codes | Taken for now: 401 for a bad signature, 400 for a signed but malformed body, 200 for every stored outcome including rejections (so a provider does not retry them), 429 after repeated failures. PRD names only the 401 case. |
| Failure throttle | Taken for now: 10 failed webhook requests per address per minute (`BAD_SIGNATURE_LIMIT_PER_MINUTE`). Both bad signatures and malformed bodies count. A real provider sending from one address could be blocked by a burst of bad requests. Decision needed: value, and whether to count malformed bodies. |
| Demo pay on an unpayable order | The demo pay action answers 409 without recording an event if the order is not awaiting payment, while the webhook records such an event as a payment issue. Taken for now: the demo page is for customers, so a double click is not an issue to review. |
| Checkout destination | The plan says the customer pays through the mock gateway. Checkout still ends on My order (existing tests rely on it) and shows a Pay now link to `/pay/<order number>`. Decision needed: redirect straight to the pay page after checkout. |
| Gateway method value | A gateway payment stores no method (the database allows only the four manual methods) and is shown as `GATEWAY`. Decision needed: keep, or add a fifth stored value. |



## 2026-11-28: Slice 2A gaps found while implementing the staff workspace

Found by the AI agent while building Slice 2A. Nothing below has been applied to `PRD.md`, `docs/architecture.md` or `AGENTS.md`. Each item needs a human decision.

| Item | Detail |
|---|---|
| Needs attention endpoint and filter | PRD FR-03 names the groups but no route. Taken for now: `GET /orders/attention` returns the groups the caller may see with counts, and `GET /orders?reason=` filters the queue and ignores `view`. Decision needed: confirm, or fold the counts into the list response. |
| Definition of `SLA_OVERDUE` | Taken for now: order is `PAID`, no checklist step is done, and `payment_verified_at` is older than `sla_unstarted_hours`. Visible to every profile that can see the order. Decision needed: confirm, or also count `PREPARING` orders that stall. |
| Timeline content | PRD does not list timeline entries. Taken for now: order placed, payment verified (gateway or manual), checklist steps completed and undone, notes (with their text). Dispatch, delivery, cancellation and refunds are added by their slices. Payment rejection and review entries are shown to Owner and Admin only. Decision needed: confirm. |
| Who may undo a step | Taken for now: anyone holding the permission for that step may undo the latest completed step, not only the person who completed it. Decision needed: confirm, or restrict to the same user. |
| Four-item navigation | The plan says Slice 2A has a four-item staff navigation, but Refund Applications (5A) and Reports (5B) pages do not exist yet. Taken for now: only entries for pages that exist are shown. Decision needed: confirm, or add the two entries early as disabled placeholders. |
| Note text in the timeline | Notes are free text typed by staff and appear in the timeline for every profile that can open the order. Staff are told in the form that notes are permanent. Decision needed: confirm, or show only "Note added" in the timeline. |


## 2026-11-28: Slice 2B gaps found while implementing dispatch and delivery

Found by the AI agent while building Slice 2B. Nothing below has been applied to `PRD.md`, `docs/architecture.md` or `AGENTS.md`. Each item needs a human decision.

| Item | Detail |
|---|---|
| `orders.tracking_number` column | The PRD data model lists tracking only on `dispatches`, but the architecture searches `orders.tracking_number` and the customer views need it. Taken for now: a set-once `orders.tracking_number` written by the `lifecycle` module together with `dispatched_at`, plus the same value on the `dispatches` row. Decision needed: confirm, or search and read through a join on `dispatches` instead. |
| Earlier test 1B-A19 | It forbade the word "tracking" in the customer order view. `plan.md` requires the tracking number in My order, so the word was removed from that test's list and a null check before dispatch was added. Decision needed: confirm this change to a Slice 1B test. |
| Customer order view fields | The architecture says the customer view carries the five timestamps and the tracking number. 1B shipped neither; Slice 2B adds only `tracking_number`. Decision needed: add the timestamps (and which), or keep the view minimal. |
| Where the delivery note goes | PRD FR-08 allows a note of 200 characters but not where it is kept, and says corrections are exception notes. Taken for now: the note is stored as an append-only exception note by the user who confirmed delivery. Decision needed: confirm. |
| Error codes | The architecture names `VERSION_CONFLICT`; Slice 1F already used `ORDER_VERSION_CONFLICT`, and 2B keeps it. The 409 carries `current_version`, not the full current state (the client reloads the order). `INVALID_TRACKING` is a 400 from the service; an over-long courier name or note is the generic `VALIDATION_FAILED` 400. Decision needed: confirm the codes. |
| Delivery repeat | A repeat on a delivered order returns the existing result even with a stale `expected_version`, because the PRD says repeats are harmless. Decision needed: confirm. |
| Extra database guard | The database also refuses any checklist change once an order is dispatched, delivered or cancelled. The PRD asks for the lock in the service only. Decision needed: confirm, or drop the trigger. |
| Dispatch capability without queue access | `cap_dispatch` carries only `dispatch.create`. A user holding only that capability cannot open the queue, so the capability is meant to be added to a staff profile. Decision needed: confirm how capability profiles are assigned in the Phase 1 demo. |


## 2026-11-28: Slice 2C gaps found while implementing offline mode

Found by the AI agent while building Slice 2C. Nothing below has been applied to `PRD.md`, `docs/architecture.md` or `AGENTS.md`. Each item needs a human decision.

| Item | Detail |
|---|---|
| Packages not used | `plan.md` lists `@tanstack/react-query-persist-client` and `@tanstack/query-async-storage-persister` for 2C. They were installed and removed again: the offline cache stores order records in its own IndexedDB database with the PRD rules (200 orders, no phone or email, 12 hours), which the generic query-cache persister cannot enforce. Only `vite-plugin-pwa` and `idb-keyval` remain. Decision needed: confirm, or amend the approved package list. |
| Alert wording and the ASCII rule | The PRD alert contains an em dash. The UI text keeps it (written as a Unicode escape in the source), while agent-written Markdown describes it in words. Decision needed: confirm the exact UI text. |
| Admin navigation | Admin & Health gained an "Offline sync issues" tab (and Products, Settings and Email outbox tabs are kept). The plan names the page but not its place. Decision needed: confirm. |
| Override flag visibility | The override flag is returned by `/me` and `/settings` only to Owner and Admin; staff always receive false. Decision needed: confirm that Admin may see the flag but not change it. |
| Cache scope | The cache holds the 200 most recently created orders the user may see (pending first, then dispatched), refreshed at start, on reconnect and every 5 minutes. The PRD gives the number but not the selection rule. Decision needed: confirm. |
| Stale queued checklist items | A queued step whose `expected_version` is stale is skipped as "already done" (and reported to the user), not failed. A queued item from before a checklist reset is rejected as `CHECKLIST_RESET`. Both are written to the audit log as `OFFLINE_ACTION_REJECTED` and shown to Owner and Admin. Decision needed: confirm which of these should create an Offline sync issue. |
| Review marker table | The audit log is immutable, so "reviewed" is recorded in the new insert-only table `offline_conflict_reviews` with an `OFFLINE_CONFLICT_REVIEWED` audit event. Decision needed: confirm. |
| Order creation limit and tests | The order creation limit (10 an hour per user) slows repeated browser test runs. Tests work around it; the limit itself is unchanged. Decision needed: none, noted for the human running the tests repeatedly (restart the API to reset it). |


## 2026-11-28: Slice 3 gaps found while implementing stock requests

Found by the AI agent while building Slice 3. Nothing below has been applied to `PRD.md`, `docs/architecture.md` or `AGENTS.md`. Each item needs a human decision.

| Item | Detail |
|---|---|
| Two modules instead of one | AGENTS 5.14 puts stock-hold logic in the `stock` module and says order creation asks it. The report and review workflow needs the staff order scope (`orders`) and the product lock (`products`), and both already import `stock`, so one module would be circular. Taken for now: `stock` holds the hold decisions only (no imports), `stock-requests` holds the workflow. Decision needed: confirm, or name another split. |
| Staff product list | FR-15 lets staff report "from the product list". The only product list is Admin & Health > Products, which needs `products.manage` (Admin and Owner). Staff profiles report from the order line. Decision needed: confirm, or add a read-only product list for staff. |
| Report limits | A report is refused with `ALREADY_OUT_OF_STOCK` when the product is already out of stock. A hidden product can still be reported. Order lines show the report button only on paid or preparing orders. Decision needed: confirm. |
| `stock_hold_hours` range | The PRD gives the default (4) but no range. Taken for now: whole hours from 1 to 72, changeable by Owner and Admin with a reason. Decision needed: confirm the range. |
| Lapsed requests in the review list | A request whose hold has ended but was never closed stays in "Needs review" with "Hold ended, still to review", can still be approved or declined, and shows `EXPIRED` only after the next report closes it. Decision needed: confirm, or list it under Reviewed. |
| Error codes | New codes: `STOCK_REQUEST_EXISTS` (PRD), `ALREADY_OUT_OF_STOCK`, `ORDER_PRODUCT_MISMATCH` (422) and `REQUEST_NOT_PENDING` (409). Decision needed: confirm the codes. |
| `STOCK_ISSUE` and cancelled orders | The group holds only `PAID` and `PREPARING` orders, as the PRD says. Cancellation (Slice 4B) removes an order from it. Decision needed: none, noted. |
| Review needs no `request_id` | Approve and decline use the request's own status for repeat safety (a second call is `REQUEST_NOT_PENDING`) and take no `request_id`. Decision needed: confirm. |


## 2026-11-28: Slice 4A gaps found while implementing address change requests

Found by the AI agent while building Slice 4A. Nothing below has been applied to `PRD.md`, `docs/architecture.md` or `AGENTS.md`. Each item needs a human decision.

| Item | Detail |
|---|---|
| Two scopes for the same order | AGENTS 5.4 gives one staff order scope. Hiding a held order from staff needs the scope to exclude it, yet the checklist, dispatch and offline sync paths must still find it to refuse with `ADDRESS_REQUEST_PENDING`. Taken for now: `staffOrderScope(actor, { includeHeld })`; reads exclude held orders, those three write paths include them and then refuse. Decision needed: confirm, or name another way. |
| Held order detail for staff | A held order opened by staff is 404, like any hidden order; the web shows "On hold" when a page that was already open meets the refusal. The PRD says the order "disappears". Decision needed: confirm the wording of the hold message. |
| Error codes | New codes: `ADDRESS_REQUEST_EXISTS` (409), `ADDRESS_REQUEST_WINDOW_CLOSED` (409), `NO_OPEN_ADDRESS_REQUEST` (409), `ADDRESS_UNCHANGED` (422), `INVALID_LIFECYCLE` (409) and `ADDRESS_REQUEST_PENDING` (409). `ORDER_VERSION_CONFLICT` and `IDEMPOTENCY_CONFLICT` already existed. Decision needed: confirm the codes. |
| `address_change_window_hours` range | The PRD gives the default (4) but no range. Taken for now: whole hours from 1 to 72, changeable by Owner and Admin with a reason. Decision needed: confirm the range. |
| Idempotency on apply and decline | Both take a `request_id` in the body as well as the request id in the path, for repeat safety and to match the other mutations. Stock review (Slice 3) uses the request status instead. Decision needed: confirm one approach for all review actions. |
| `VOID` status | The status exists in the table and is used by no code in this slice. Slice 4B sets it when an order is cancelled with an open request. Decision needed: none, noted. |
| Needs attention order | The group order now follows the PRD (payment issue, offline conflict, SLA overdue, address change, stock issue). Earlier slices listed stock issue before SLA overdue. Decision needed: none, noted; flagged because it changes the order of chips and reasons shown to staff. |
| `/help/address-change` | The plan names this route. It is a short page that lists the customer's orders that can still be corrected and links to each; the form itself lives on the order page because a request needs an order. Decision needed: confirm, or specify a different page. |
| Earlier tests changed | Three earlier tests changed because of legitimate 4A behaviour (reasons in `docs/evidence/test-evidence.md`). Decision needed: none, noted. |


## 2026-11-28: Slice 4B gaps found while implementing cancellation

Found by the AI agent while building Slice 4B. Nothing below has been applied to `PRD.md`, `docs/architecture.md` or `AGENTS.md`. Each item needs a human decision.

| Item | Detail |
|---|---|
| How staff reach a cancelled order | The PRD lets staff open a cancelled order only if they already worked on it, but gives staff no Cancelled list (Cancelled is an Owner and Admin view). Taken for now: such an order opens by its direct link (for example one an Owner shares) and shows a read-only page with the reason; it appears in no staff list or search. Decision needed: confirm, or add a "my cancelled orders" list for staff. |
| Who reads the cancellation reason | The reason is on the staff order detail for everyone who can open the order, and never in the customer view or the audit log. Decision needed: confirm, or restrict it to Owner and Admin. |
| Customers and cancelled orders | The customer sees only the status "Cancelled". No message, reason or contact line is shown. Decision needed: confirm, or supply wording for a cancelled order. |
| Cancel dialog wording | The dialog says the order is closed for good, that OrderFlow does not return any money when payment was already received, and that an open address request is closed. Decision needed: confirm the wording. |
| Error codes after cancel | A second cancel, or a dispatch, checklist step or address apply on a cancelled order, is refused with `INVALID_LIFECYCLE` (409) where the order is visible, or 404 where it is hidden from staff. No new codes were added. Decision needed: none, noted. |
| CHECK and fixture backfill | `orders_cancellation_fields` ties `CANCELLED`, the reason and the time together. Migration 0012 gives any order already `CANCELLED` (only hand-made fixtures could be) `cancelled_at = created_at` and a stated placeholder reason so the CHECK can be added. A production database has no such rows. Decision needed: none, noted. |
| `cancelled_by` | The PRD lists `cancellation_reason` and `cancelled_at` only. Who cancelled is in the audit event `ORDER_CANCELLED` (actor id), not on the order. Decision needed: confirm, or add a column. |
| Timeline events | `ORDER_CANCELLED` ("Cancelled") is shown to everyone who can open the order; `ADDRESS_CHANGE_VOIDED` only to Owner and Admin, like the other address events. Decision needed: confirm. |
| Earlier tests changed | Fixtures in eight earlier test files that wrote `CANCELLED` with a bare status update now also write the reason and time. Test 3-A09 also closes leftover pending stock requests first, because the shared test database had grown past one page of them. Reasons are in `docs/evidence/test-evidence.md`. Decision needed: none, noted. |

## 2026-11-28: Slice 5A gaps found while implementing refund applications

Found by the AI agent while building Slice 5A. Nothing below has been applied to `PRD.md`, `docs/architecture.md` or `AGENTS.md`. Each item needs a human decision.

| Item | Detail |
|---|---|
| Status graph | The PRD lists the five statuses but not the moves between them. Taken for now: `SUBMITTED` to `UNDER_REVIEW`, `APPROVED_MANUALLY` or `DECLINED`; `UNDER_REVIEW` to `APPROVED_MANUALLY` or `DECLINED`; `APPROVED_MANUALLY` or `DECLINED` to `CLOSED`; `CLOSED` is final. Decision needed: confirm, or give the graph you want (for example allow closing an application that is still under review). |
| What "paid outside" does to the status | The record never changes the status. The Owner or Admin closes the application separately. Decision needed: confirm, or close automatically when the record is made. |
| One open application per order | Only one application may be `SUBMITTED` or `UNDER_REVIEW` for an order. A second can be recorded after the first is approved, declined or closed. The PRD does not say. Decision needed: confirm. |
| No running total of lines | Each application may ask for at most the quantity ordered on each line, but earlier applications on the same order are not subtracted. OrderFlow calculates no refund. Decision needed: confirm, or require a cumulative check. |
| Typed amounts | The PRD allows "optional manually entered delivery-charge and approved amounts". They are typed by the reviewer with the approval only (approved amount above zero and at most the order total; delivery-charge amount at most the order's delivery charge), set once, and not calculated or compared with the lines. Decision needed: confirm, or allow staff to suggest an amount when submitting. |
| Who sees refund applications | Every role with `refund.read` (all staff profiles, Admin, Owner) sees every application and its order number and customer name, even for an order they could not open (for example a cancelled order they did not work on). The PRD gives staff `refund.read` without a scope. Decision needed: confirm, or limit staff to applications on orders they can open. |
| Staff and cancelled orders | Staff can start an application only from an order they can open, so for a cancelled order only if they completed a step on it. Owner and Admin can for any. Decision needed: confirm. |
| Application number | Applications carry a number `RF-000001` (a sequence), used in the screens, the timeline and the audit log, because the applicants report in Slice 5B needs an "application number". Decision needed: confirm the format. |
| Customer name | The application shows the order's recipient name. A manual order has no customer account, so the stored customer is empty for it. Decision needed: none, noted. |
| Reference check | The paid-outside reference refuses twelve or more digits in a row (spaces and dashes allowed between) as a possible card or account number, in the API, the form and the database. A longer pure-digit transaction number is refused too. Decision needed: confirm the rule, or provide a different one. |
| Audit of amounts | The paid-outside audit event keeps the amount (a number, not personal data); the review event keeps statuses only. Reasons, notes and references stay on the application. Decision needed: confirm. |
| Timeline wording | Events read "Refund application submitted", "under review", "approved manually", "declined", "closed" and "Recorded as paid outside OrderFlow". Decision needed: confirm the wording. |
| Earlier tests changed | `2C-A14` now marks leftover unreviewed rejected offline items as reviewed first, because the shared test database had grown past one page of them. Reasons are in `docs/evidence/test-evidence.md`. `1D-E05b` (catalogue browser spec) now waits for the save to finish before it checks the product is hidden. Decision needed: none, noted. |

## 2026-11-28: Slice 5B gaps found while implementing reports

Found by the AI agent while building Slice 5B. Nothing below has been applied to `PRD.md`, `docs/architecture.md` or `AGENTS.md`. Each item needs a human decision.

| Item | Detail |
|---|---|
| No product variants | The PRD's refund applicants report lists a "variant", but the data model has no product variants (a product has a title and a SKU). The report shows product title, SKU and quantity. Decision needed: confirm, or add variants to the model in a later slice. |
| Meaning of verified sales | `verified_sales_pkr` is the sum of order totals, which include the delivery charge, for non-cancelled orders whose payment was verified in the range. The PRD does not say whether delivery is part of sales. Decision needed: confirm, or use the subtotal. |
| Bucket figures | Each figure in a bucket is counted on its own timestamp (dispatch, delivery or payment time), so bucket figures can differ from the summary, whose population is "verified or dispatched in range". For example an order verified on the last day and dispatched after the range is in the summary turnaround but in no dispatch bucket. Decision needed: confirm, or tie buckets to one anchor time. |
| Delivered count | `delivered_count` counts non-cancelled orders with a delivery time in range, whether or not they are in the population. The PRD says "by own timestamps". Decision needed: confirm. |
| Offline dispatch count | Counts dispatch records marked offline whose dispatch time (the server time the order was dispatched) is in range. An offline dispatch is recorded when the queue syncs, so this is the sync time, not the time the person tapped Dispatch on the device. Decision needed: confirm, or use the device time. |
| Negative duration is normally zero | The database already refuses a dispatch time before the payment time (`orders_dispatch_after_payment`), so `negative_duration` should always be 0 in real data. The rule is still implemented and is tested on temporary tables. The breakdown also puts the impossible case "dispatched but no payment time" under `negative_duration`. Decision needed: none, noted. |
| Customer name in the refund report | The report shows the customer's account name (from the customer record), not the order's recipient name that the Refund Applications screen shows. A manual order has no customer account and shows "-". Decision needed: confirm, or show the recipient name. |
| Refund report date | The refund applicants report filters by the date the application was filed (Karachi day). The PRD does not say whether that or the review date is meant. Decision needed: confirm. |
| Range and size limits | A report covers at most 366 days, and lists at most 500 orders or 500 applications (a flag and a note say when the list is cut). The PRD gives no limits. Decision needed: confirm or change. |
| Health check is open | The analytics `/health` answers without the secret (liveness only, so Docker can check it). Everything under `/internal` needs the secret. Decision needed: confirm. |
| Optional API settings | `ANALYTICS_URL` and `INTERNAL_SERVICE_SECRET` are optional in the API so earlier setups still start; reports answer 503 until both are set. Compose requires the secret. Decision needed: confirm, or make them required everywhere. |
| Placeholder secret | `.env.example` carries a placeholder `INTERNAL_SERVICE_SECRET` long enough to pass validation, like the other example secrets. A real deployment must replace it in its own `.env`. Decision needed: none, noted. |
| Test imports across apps | The API report tests import the analytics app (`apps/analytics/src/app.ts`) to answer real requests. This is a test-only import; no production code in the API imports analytics. Decision needed: none, noted. |
| Earlier test changed | The 5A source scan `5A-A11` said no other route file may mention refunds. It now allows `reports.ts`, and checks that file declares only GET routes. Decision needed: none, noted. |
| Navigation | With Reports added, the staff navigation has its four final entries (Orders, Refund Applications, Reports, Admin & Health). This closes the earlier open item about the four-item navigation. Decision needed: none, noted. |


## 2026-11-28: Slice 5C gaps found while implementing users, roles and health

Found by the AI agent while building Slice 5C. Nothing below has been applied to `PRD.md`, `docs/architecture.md` or `AGENTS.md`. Each item needs a human decision.

| Item | Detail |
|---|---|
| Migration the plan did not list | `plan.md` says Slice 5C needs no migration. Taking a role away needs a `DELETE` on `user_roles`, which the application role does not have (AGENTS forbids `DELETE` for it). Migration `0015_role_revocation` adds the function `revoke_user_role`, the only way the application role removes a role, one pair at a time, with the last-Owner guard inside. Decision needed: accept the migration, or choose another way (for example a revoked-at column instead of deletion, which changes the table). |
| Endpoints not in the PRD table | The PRD lists no endpoint for user or role management. The slice adds `GET /admin/users`, `POST /admin/users/{id}/roles` and `POST /admin/users/{id}/roles/revoke`, plus `GET /admin/health` as the plan names it. Decision needed: confirm the shapes, or give the endpoints names in the PRD. |
| No change to your own roles | Nobody can grant or revoke a role on their own account, including the Owner. This stops a lockout by accident; a second Owner or Admin does it. The PRD does not say. Decision needed: confirm. |
| Account with no role | Removing a person's last role is allowed. The account is signed out and, at its next sign-in, becomes a customer account like any new account (the existing provisioning rule). Decision needed: confirm, or require at least one role. |
| Admin may give Admin | An Admin can grant and revoke every role except Owner, including Admin. Decision needed: confirm, or limit Admin to the other roles. |
| Owner and Admin together | A staff account may hold Owner and Admin at once, since both are staff roles. Decision needed: confirm. |
| Email on the users list | Anyone with `users.manage` sees each account's name and email on the list, never the identity subject. Names and emails are not written to logs or audit events. Decision needed: confirm this is acceptable for Admin. |
| Mock-mode demo tools | The PRD names mock-mode demo tools on Admin & Health. Not built: the plan lists only users, roles, health, settings and offline sync issues for this slice. Decision needed: confirm they are out, or add them. |
| Health landing | Admin & Health now opens on Health instead of Products (one browser test was changed for this). Decision needed: none, noted. |
| Health definitions | "Active stock holds" counts pending stock requests that have not expired; "unreviewed offline issues" counts rejected offline items without a review; "failed emails" and "rejected payment events" cover the last 24 hours. Decision needed: confirm the definitions. |

---

## Local integration findings (agent)

Found by the Claude Code agent during the local integration of the delivered slices (2026-11-29). Each delivered slice replaces this file whole; the agent appends this section again after each apply. Nothing here changes `PRD.md`, `docs/architecture.md` or `AGENTS.md`. Every item needs a human decision; none is decided by the agent. Evidence: `docs/evidence/integration/<slice>.md`.

| Found | Slice | Item | Evidence and current state | Decision needed |
|---|---|---|---|---|
| 2026-11-29T02:11+05:00 | S1E | Test 1E-A11 depended on product rows left by other test files | Failed on a fresh test database; integration fix `deb5374` makes it create its own product; assertions unchanged | Confirm the test change |
| 2026-11-29T02:26+05:00 | S2B | Dispatch confirmation title lacked the "#" of the fixed PRD text (FR-06, AGENTS 11.5) | Integration fix `8bf6b73` (and `955e2f5` re-applied it to the S2C copy): title "Dispatch order #OF-000001?"; browser assertion now checks the exact text | Confirm the wording (guide human task) |
| 2026-11-29T02:35+05:00 | S2C | Two test-isolation defects in `offline.integration.test.ts` (no user on a fresh database; a staff user with `cap_dispatch` taken as the capability-only account by other files) | 9 failures on a fresh database; integration fix `395d61d`; assertions unchanged | Confirm the test change |
| 2026-11-29T02:40+05:00 | S2C | Offline code location: AGENTS section 5 rule 6 and architecture lines 82 and 120 say only `apps/web/src/offline/**` (connectivity, cache, queue, sync) may use IndexedDB. The delivered code is in `apps/web/src/model/` (`kv-store.ts`, `offline-cache.ts`, `offline-queue.ts`, `offline-sync.ts`, `connectivity.ts`) and there is no `src/offline/` folder | Intent holds: `kv-store.ts` is the only file importing `idb-keyval` and nothing else uses IndexedDB. Not moved by the agent (layout change touching 7 files now and 3 S4A files later; prompt 04: no unnecessary layout change) | Move the files to `src/offline/`, or amend the architecture text |
| 2026-11-29T02:40+05:00 | S2C | Approved persistence packages `@tanstack/react-query-persist-client` and `@tanstack/query-async-storage-persister` are not used (also listed by the delivery above) | Agent review of the custom store against FR-07: phone never cached (`sanitizeOrder`), email not in the staff DTO, address only with `order.address.read`, 200 orders, dropped after 12 hours or on a different user, wiped on sign-out (`offlineController.wipe`), queue in its own store, failed sync keeps the queue for retry, service worker precaches only built js/css/html with no runtime caching and `/api/` excluded; unit tests 2C-W01 to W05 passed in this run | Confirm the custom store, or require the packages |
| 2026-11-29T02:47+05:00 | S2C | Browser suite load from the offline cache prefetch: on every Owner, Admin or staff sign-in `refreshCache()` fetches the detail of every visible order (up to 200, in parallel batches). With Playwright default workers (6 on this machine) and the dev servers, `orders-queue` and `payments` exceeded the 30 s test timeout (whole suite: 2 failed); API requests per whole-suite run rose from 673 (S2B) to 3322 (S2C). With `--workers=1` the same suite passed | `logs/S2C-main-attempt1/`, `logs/S2C-main/`; no code changed | Decide whether the prefetch on every sign-in is acceptable (production cost with many orders), and whether the browser suite should set `workers: 1` in `playwright.config.ts` |
| 2026-11-29T03:00+05:00 | S2C | Intermittent browser failure 2C-E03: while offline, the Owner opened Orders, typed an order number and pressed Search; the search box was empty again and the list unfiltered, so the row was not found (1 failure in 4 runs of the spec; it passed alone twice and in the next whole suite) | `logs/S2C-main-attempt2/e2e.txt` (trace outside the repository); search state lives in the URL (`order-queue.tsx`), so a later navigation to `/orders` replaced it; exact cause not isolated | Investigate the offline queue for a navigation race after the Orders link, or accept as a test timing issue |
| 2026-11-29T07:15+05:00 | S4B | Migration `0012_cancellation` contains a data backfill: `UPDATE orders SET cancelled_at = created_at, cancellation_reason = 'Cancelled before cancellation reasons were recorded' WHERE lifecycle_status = 'CANCELLED' AND cancelled_at IS NULL` (so the new CHECK holds). AGENTS section 8 says a migration that alters existing data needs explicit human approval before merge | Affected 0 rows in this integration (`orderflow_e2e` had 0 cancelled orders; disposable test databases are empty when migrated). Not applied by the agent to `orderflow` (0 cancelled) or `orderflow_test` (24 cancelled test fixtures, which it would change) | Approve the backfill (and its use of `created_at` as `cancelled_at`) before 0012 runs on any database that holds cancelled orders |
| 2026-11-29T07:31+05:00 | S5A | `apps/api/tests/sql/refunds.test.ts` depended on product rows left by other test files (file-level `SELECT id FROM products LIMIT 1`) | Whole file failed on a fresh test database; integration fix `72ccaf3` inserts its own product; assertions unchanged | Confirm the test change |
| 2026-11-29T07:59+05:00 | S5C | Issue A: migration `0015_role_revocation` adds `revoke_user_role(uuid, varchar)`, `SECURITY DEFINER`, owned by `orderflow_owner`, `SET search_path = public, pg_temp`, `EXECUTE` revoked from `PUBLIC` and granted only to `orderflow_app` (grants.sql line 114). It deletes one `user_roles` pair with the owner role's rights, so the app role can revoke roles without holding `DELETE`. AGENTS sections 5 and 9 and architecture 8.5 say the app role has no `DELETE`; `plan.md` section 6 lists no migration for 5C | Agent review and tests in this run: 5C-S01 (app role cannot DELETE or TRUNCATE `user_roles`), S02 (one pair only), S03 (read-only role and PUBLIC cannot execute), S04 (definer, owner, fixed search path), S05 and 5C-A08 (last Owner kept), S06 (customer and staff never combined), new S08 (Owner revocations serialized by the advisory lock; a mutation without the lock fails only S08), 5C-A01, A05, A07, A11 (only `users.manage`; Admin cannot touch the Owner role; nobody changes their own roles; no direct delete path). No vulnerability found: at the database level any app-role session may call the function, and authorization is enforced in the users service, as AGENTS section 9 requires | Accept the function as the single controlled exception to "no DELETE" (and add 0015 to `plan.md` section 6 and a note to architecture 8.5), or choose another design (for example a `revoked_at` column) |
| 2026-11-29T08:25+05:00 | all | AGENTS section 12 says the script `npm run db:reset` must exist; `package.json` has no `db:reset` (also absent at `pre-delivery-main`) | `node -e` listing of `package.json` scripts on final `main`; `docs/RUN_AND_ACCESS.md` section 6 explains how to start clean without it | Add a guarded `db:reset` script (destructive; `ALLOW_DESTRUCTIVE_SEED=true`, owner URL) or amend AGENTS section 12 |

### Stage tabs in the staff queue (agent, 2026-11-29) - PENDING human decision

- Reason: the user asked for To Pick, Picked, Inspected, Dispatched and Delivered tabs with live counts. PRD FR-03 (section on the queue) names the views Pending, Dispatched, Completed (plus Awaiting payment and Cancelled for Owner/Admin).
- What was built (branch `ui/order-stage-tabs`): three added API views `to_pick`, `picked`, `inspected` and `GET /api/v1/orders/stage-counts` (OpenAPI first, `orders.read`, counted inside `staffOrderScope`). `pending` and `completed` are kept unchanged because the offline cache downloads orders through `view=pending`; the UI shows `pending` as "All active" (still the default) and `completed` as "Delivered". No database change.
- Rule (gap in the request resolved by the agent): To Pick = `PAID`, or `PREPARING` with fewer than 2 steps done; Picked = `PREPARING` with 2 to 4 steps; Inspected = `PREPARING` with 5 steps; Dispatched = `DISPATCHED`; Delivered = `DELIVERED`. One rule in `packages/shared/src/order-stage.ts`; the SQL in `apps/api/src/modules/orders/stages.ts` is checked against it by test STG-A04.
- Affected: PRD FR-03 view names; plan.md (no slice owns this change; only the planner may add one). Test `dispatch.spec.ts` now opens the "Delivered" tab instead of "Completed" (label change only).
- Options: (1) accept and amend PRD FR-03 and plan.md; (2) keep the tabs but restore the PRD labels; (3) revert the merge.

### Stage tabs, second pass (agent, 2026-11-29) - PENDING human decision

- At the user's request the "All active" tab (API view `pending`) was removed from the UI: the primary tabs are exactly To Pick, Picked, Inspected, Dispatched, Delivered, each with a live count ("To Pick: 3"); To Pick is the default; Awaiting payment and Cancelled stay in a second row for Owner/Admin; `/orders?view=pending` opens To Pick.
- Rule unchanged from the first pass: an order with only step 1 done stays in To Pick (picking not complete). The request says To Pick is "0 picking steps completed" and Picked is "picking steps completed", which leaves 1 step done in no tab; the agent kept it in To Pick so the tabs stay mutually exclusive.
- A text or phone search typed on To Pick, Picked or Inspected searches all three (API view `pending`, as the former Pending tab did), and the queue says so; on the other tabs a search stays within the tab. Without this a search would miss an order in another work stage, and every browser test that opens an order by search from `/orders` would break.
- Each queue row carries its stage as text and colour. API and database unchanged in this pass.

### Sign-in reliability (agent, 2026-11-29) - PENDING human decision

Branch `fix/sign-in-reliability`. Root causes found and fixed, with evidence in `docs/evidence/test-evidence.md` (section "Sign-in reliability"):

1. The two local stacks (Docker 5173/3000/4000 and the isolated 5174/3100/4001) had different preset passwords, and nothing said which one applies. Fix: startup log of the configuration (names, never values), placeholder warning, documented precedence (shell, then `.env`, then `.env.example`) in `docs/RUN_AND_ACCESS.md` 3.1 and 3.2. The password stays an environment value (PRD 2.4); the user picked no policy, so the agent kept the safer option.
2. API: one failed OIDC discovery was cached, so every later sign-in returned 503 until the API restarted (reproduced). Fix: a failure is not kept; the next sign-in retries.
3. Browsers share cookies between ports of one host, so signing in to one local stack signed the browser out of the other (reproduced: first stack `/me` 200 then 401). Fix: new setting `SESSION_COOKIE_NAME` (default `orderflow_session`, unchanged for Docker); the per-attempt state cookies are named after it.
4. A second sign-in tab overwrote the single state cookie and broke the first tab. Fix: one state cookie per attempt; expired pending sign-ins are pruned.
5. Unknown, expired or used provider pages answered 500 with no detail in the log. Fix: 400 neutral page with a reference and a "Back to OrderFlow" link; the log names the error.
6. A failed callback left the browser on a raw JSON page, and an issuer `error=` answer was a `VALIDATION_FAILED` without audit. Fix: a browser (Accept prefers HTML) is sent with 303 to `/admin/sign-in` or `/sign-in` with `sign_in_error` and `ref`; API clients still get the same JSON error. Issuer errors are audited as `SIGN_IN_FAILED` / `ISSUER_ERROR` and answered `OIDC_SIGN_IN_NOT_COMPLETED`. OpenAPI updated first (`SignInFailureRedirect`).
7. The API waited 5 minutes for a started sign-in, the provider 60. Fix: `SIGN_IN_TIMEOUT_MINUTES` (default 10) used by both.
8. Docker only: Compose did not pass `AUTH_RATE_LIMIT_PER_15_MIN` to the API, so the `.env.example` value (200, meant to cover repeated demo and test sign-ins) never applied and the code default 20 per IP per 15 minutes did; on one machine every user is one IP. After 20 sign-ins the browser got a bare "Too many requests" page (reproduced: 429 `20-in-15min` during the Docker browser run). Fix: Compose passes the setting (default 20 when unset); a browser over the limit is sent to its sign-in page with `TOO_MANY_SIGN_IN_ATTEMPTS`, API clients get 429 JSON. The limit itself is unchanged in code. Test SIGNIN-K04 checks that Compose gives API and provider the same sign-in settings.

Decisions needed:

- **Approved by the user in this session, to be recorded in `plan.md` by the planner:** customer accounts created on the sign-in page are now kept by the mock provider across restarts and rebuilds (file named by `MOCK_OIDC_ACCOUNT_STORE`, scrypt hashes, mode 0600, Compose volume `mock-oidc-data`). This changes the 1A addendum of 27 Nov 2026 ("remain in the mock issuer's in-memory store"). OrderFlow itself still stores no password (PRD 1.3).
- **Approved by the user in this session:** Orders opens on each profile's own work list (picker To Pick, inspector Picked, dispatch-only staff Inspected; Owner, Admin and Full staff To Pick) and marks those tabs "Your work". Extends the stage-tab change above (PRD FR-03 deviation).
- **New settings** (all optional with defaults; `.env.example` not edited): `SESSION_COOKIE_NAME`, `SIGN_IN_TIMEOUT_MINUTES`, `MOCK_OIDC_ACCOUNT_STORE`; `WEB_ORIGIN` is now required by the mock provider (Compose passes it). Confirm, and add them to `.env.example` and architecture section 13 if wanted.
- **Proposed slice, not built (user: "not now"):** Owner-only creation of Admin and Staff accounts. Today there is no way to onboard new staff: a new account's first sign-in makes it a customer, and a customer can never get a staff role. Recommended design: the Owner enters name, email and role; OrderFlow pre-creates the user with that role and asks the identity provider for a one-time "set your password" link; OrderFlow never sees a password (keeps PRD 1.3 and AGENTS 3.2). Needs a slice in `plan.md`.
- **Known limitation, unchanged:** API sessions and pending sign-ins are kept in memory, so restarting the API signs everyone out (they sign in again normally). The provider's own interaction store is in memory too (an open sign-in page does not survive a provider restart; it now says so).
- **Found while verifying (not caused by this change):** browser test 1E-E05 (`orders-queue.spec.ts`) creates an order with the fixed phone `+92 300 5550202` on every run and expects the phone search to show it on the first queue page. The isolated database now holds 26 such PREPARING orders (page size 25), so the new one is on page 2 and the test fails (whole suite 2026-11-29: 39 passed, 1 failed, 1 skipped). Options: give the test a unique phone per run, or clear old fixtures; a test change needs the owning slice's approval.
