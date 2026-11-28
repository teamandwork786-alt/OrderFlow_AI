import { Link, Navigate } from "react-router-dom";
import { useCurrentUser } from "../controller/auth.js";
import { usePageTitle } from "../controller/page.js";
import type { CurrentUser } from "../model/api-client.js";
import { PageFrame, type FrameVariant } from "./page-frame.js";

export function RootLanding({ user }: { user: CurrentUser }) {
  return <Navigate to={user.landing_path} replace />;
}

export function NoAccessPage() {
  usePageTitle("No access");
  const { data: user } = useCurrentUser();
  const isCustomerView = !user || user.roles.includes("customer");
  const variant: FrameVariant = isCustomerView ? "customer" : "operations";

  return (
    <PageFrame variant={variant} user={user}>
      <main className="auth-panel">
        <div className="auth-card">
          <p className="eyebrow">Access</p>
          <h1>No access</h1>
          <p className="lead">
            Your account does not have permission to open this page. Nothing was
            changed.
          </p>
          <Link
            className="button button-primary"
            to={isCustomerView ? "/shop" : "/orders"}
          >
            {isCustomerView ? "Back to the shop" : "Back to your workspace"}
          </Link>
        </div>
      </main>
    </PageFrame>
  );
}
