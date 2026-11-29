import { useState } from "react";
import { Navigate, NavLink, Route, Routes } from "react-router-dom";
import type { EmailOutboxItem } from "@orderflow/shared";
import { useEmailOutbox } from "../controller/admin.js";
import { usePageTitle } from "../controller/page.js";
import type { CurrentUser } from "../model/api-client.js";
import { HealthSection } from "./admin-health.js";
import { UsersSection } from "./admin-users.js";
import { OfflineConflictsSection } from "./admin-offline-conflicts.js";
import { ProductsSection } from "./admin-products.js";
import { StockRequestsSection } from "./admin-stock-requests.js";
import { SettingsSection } from "./admin-settings.js";
import { PageFrame } from "./page-frame.js";

const SECTIONS = [
  { label: "Health", to: "/admin/health" },
  { label: "Products", to: "/admin/products" },
  { label: "Stock requests", to: "/admin/stock-requests" },
  { label: "Settings", to: "/admin/settings" },
  { label: "Offline sync issues", to: "/admin/offline-conflicts" },
  { label: "Email outbox", to: "/admin/email-outbox" },
  {
    label: "Users and roles",
    to: "/admin/users",
    permission: "users.manage"
  }
] as const;

/** Admin & Health shell: the status panel first, then each section. */
export function AdminHealthPage({ user }: { user: CurrentUser }) {
  usePageTitle("Admin & Health · OrderFlow Operations");
  if (!user.permissions.includes("system.manage")) {
    return <Navigate to="/no-access" replace />;
  }
  return (
    <PageFrame variant="operations" user={user}>
      <main className="content admin-layout">
        <h1>Admin &amp; Health</h1>
        <nav className="admin-tabs" aria-label="Admin sections">
          {SECTIONS.filter(
            (section) =>
              !("permission" in section) ||
              user.permissions.includes(section.permission)
          ).map((section) => (
            <NavLink
              key={section.to}
              to={section.to}
              className={({ isActive }) =>
                isActive ? "admin-tab is-active" : "admin-tab"
              }
            >
              {section.label}
            </NavLink>
          ))}
        </nav>
        <Routes>
          <Route index element={<Navigate to="health" replace />} />
          <Route path="health" element={<HealthSection />} />
          <Route path="users" element={<UsersSection user={user} />} />
          <Route path="products" element={<ProductsSection />} />
          <Route path="stock-requests" element={<StockRequestsSection />} />
          <Route path="settings" element={<SettingsSection />} />
          <Route
            path="offline-conflicts"
            element={<OfflineConflictsSection />}
          />
          <Route path="email-outbox" element={<EmailOutboxSection />} />
          <Route path="*" element={<Navigate to="health" replace />} />
        </Routes>
      </main>
    </PageFrame>
  );
}

function EmailOutboxSection() {
  const [page, setPage] = useState(1);
  const outbox = useEmailOutbox(page);
  const data = outbox.data;
  const lastPage = data
    ? Math.max(1, Math.ceil(data.total / data.page_size))
    : 1;

  return (
    <section className="card" aria-labelledby="outbox-heading">
      <h2 id="outbox-heading">Email outbox</h2>
      <p className="hint">
        Demo mode stores each confirmation here instead of sending it. Messages
        contain the order number and tracking link, never an address or phone.
      </p>
      {outbox.isPending && (
        <p className="status-message" role="status">
          Loading emails…
        </p>
      )}
      {outbox.isError && !data && (
        <p className="form-error" role="alert">
          The outbox could not be loaded. Refresh the page to try again.
        </p>
      )}
      {outbox.isError && data && (
        <p className="form-error" role="alert">
          The latest refresh failed. Showing the last loaded page.
        </p>
      )}
      {data && data.items.length === 0 && (
        <p className="status-message" role="status">
          No emails yet. They appear here when a customer places an order.
        </p>
      )}
      {data && data.items.length > 0 && (
        <>
          <ul className="outbox-list">
            {data.items.map((item) => (
              <OutboxRow key={item.id} item={item} />
            ))}
          </ul>
          <div className="pager">
            <button
              className="button button-outline"
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1}
            >
              Newer
            </button>
            <span role="status">
              Page {data.page} of {lastPage}
            </span>
            <button
              className="button button-outline"
              type="button"
              onClick={() => setPage((current) => current + 1)}
              disabled={page >= lastPage}
            >
              Older
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function OutboxRow({ item }: { item: EmailOutboxItem }) {
  const failed = item.status === "FAILED";
  return (
    <li className="outbox-item" data-testid="outbox-item">
      <header className="outbox-head">
        <strong>{item.subject}</strong>
        <span className={failed ? "pill pill-bad" : "pill pill-ok"}>
          {failed ? `Failed (${item.error_code ?? "unknown"})` : "Stored"}
        </span>
      </header>
      <dl className="outbox-meta">
        <div>
          <dt>Order</dt>
          <dd>{item.order_number}</dd>
        </div>
        <div>
          <dt>To</dt>
          <dd>{item.to_address}</dd>
        </div>
        <div>
          <dt>Created</dt>
          <dd>
            <time dateTime={item.created_at}>
              {new Date(item.created_at).toLocaleString()}
            </time>
          </dd>
        </div>
      </dl>
      <pre className="outbox-body">{item.body_text}</pre>
    </li>
  );
}
