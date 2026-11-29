import type { ReactNode } from "react";
import { Link, Navigate, Route, Routes, useParams } from "react-router-dom";
import { usePageTitle } from "../controller/page.js";
import type { CurrentUser } from "../model/api-client.js";
import { ManualOrderForm } from "./manual-order-form.js";
import { OrderDetailPanel } from "./order-detail-panel.js";
import { OrderQueue } from "./order-queue.js";
import { PageFrame } from "./page-frame.js";
import { StagePipeline } from "./stage-pipeline.js";

/**
 * Orders: queue on the left, detail on the right. Below 900 px the two panes
 * stack and only one is shown at a time (the detail replaces the queue).
 */
export function OrdersPage({ user }: { user: CurrentUser }) {
  usePageTitle("Orders · OrderFlow Operations");
  if (user.roles.includes("customer"))
    return <Navigate to="/no-access" replace />;
  if (!user.permissions.includes("orders.read")) {
    // Intake-only users have no queue to show but may still create orders.
    if (user.permissions.includes("orders.create")) {
      return (
        <PageFrame variant="operations" user={user}>
          <main className="content">
            <Routes>
              <Route path="new" element={<ManualOrderForm />} />
              <Route path="*" element={<IntakeHome />} />
            </Routes>
          </main>
        </PageFrame>
      );
    }
    return <Navigate to="/no-access" replace />;
  }
  return (
    <PageFrame variant="operations" user={user}>
      <main className="orders-layout">
        <Routes>
          <Route
            index
            element={
              <Panes
                user={user}
                detail={<EmptyDetail />}
                selected={undefined}
                open={false}
              />
            }
          />
          <Route
            path="new"
            element={
              <Panes
                user={user}
                detail={<ManualOrderForm />}
                selected={undefined}
                open
              />
            }
          />
          <Route path=":id" element={<Selected user={user} />} />
        </Routes>
      </main>
    </PageFrame>
  );
}

function Selected({ user }: { user: CurrentUser }) {
  const { id } = useParams();
  return (
    <Panes
      user={user}
      selected={id}
      open
      detail={id ? <OrderDetailPanel key={id} orderId={id} /> : <EmptyDetail />}
    />
  );
}

function Panes({
  user,
  detail,
  selected,
  open
}: {
  user: CurrentUser;
  detail: ReactNode;
  selected: string | undefined;
  open: boolean;
}) {
  return (
    <div className="orders-panes" data-detail-open={open ? "true" : undefined}>
      <div className="orders-top">
        <StagePipeline user={user} />
      </div>
      <div className="orders-left">
        <OrderQueue user={user} selectedId={selected} />
      </div>
      <div className="orders-right">{detail}</div>
    </div>
  );
}

function EmptyDetail() {
  return (
    <section className="detail-pane detail-empty" aria-label="Order detail">
      <img
        className="detail-empty-photo"
        src="/photos/ops-parcels-wide.webp"
        alt=""
        aria-hidden="true"
      />
      <p className="hint">Select an order to see its details.</p>
    </section>
  );
}

function IntakeHome() {
  return (
    <section className="card workspace-card">
      <h1>Orders</h1>
      <p className="hint">
        Your role can enter manual orders. The work queue is for packing staff.
      </p>
      <Link className="button button-primary" to="/orders/new">
        New manual order
      </Link>
    </section>
  );
}
