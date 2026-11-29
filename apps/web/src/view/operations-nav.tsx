import { NavLink } from "react-router-dom";
import type { CurrentUser } from "../model/api-client.js";

interface NavEntry {
  label: string;
  to: string;
  /** Permission needed to see the entry; omitted means any staff user. */
  permission?: string;
}

/**
 * The staff navigation. The final product has exactly four entries (Orders,
 * Refund Applications, Reports, Admin & Health). Each slice adds the entry
 * whose page it builds, so there are no links to pages that do not exist.
 */
const ENTRIES: readonly NavEntry[] = [
  { label: "Orders", to: "/orders" },
  { label: "Refund Applications", to: "/refunds", permission: "refund.read" },
  { label: "Reports", to: "/reports", permission: "report.view" },
  { label: "Admin & Health", to: "/admin", permission: "system.manage" }
];

export function OperationsNav({ user }: { user: CurrentUser }) {
  const visible = ENTRIES.filter(
    (entry) => !entry.permission || user.permissions.includes(entry.permission)
  );
  return (
    <nav className="ops-nav" aria-label="Workspace">
      <ul>
        {visible.map((entry) => (
          <li key={entry.to}>
            <NavLink
              to={entry.to}
              className={({ isActive }) =>
                isActive ? "ops-nav-link is-active" : "ops-nav-link"
              }
            >
              {entry.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
