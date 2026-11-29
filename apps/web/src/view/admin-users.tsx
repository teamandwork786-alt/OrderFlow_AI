import { useState, type FormEvent } from "react";
import {
  ROLE_KEYS,
  ROLE_LABELS,
  type AdminUser,
  type RoleKey
} from "@orderflow/shared";
import { useAdminUsers, useChangeUserRole } from "../controller/users.js";
import { PAGE_SIZE, canRevoke, grantableRoles } from "../model/users-api.js";
import type { CurrentUser } from "../model/api-client.js";
import { OfflineNote, useIsOnline } from "./offline-note.js";

/**
 * Users and roles (scenario 32). The Owner and Admin give and take roles here.
 * The server holds every rule; this screen only hides what it would refuse so
 * nobody walks into an error: no Owner role for an Admin, no change to your own
 * account, no customer role next to a staff role.
 */
export function UsersSection({ user }: { user: CurrentUser }) {
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [role, setRole] = useState<RoleKey | "">("");
  const [page, setPage] = useState(1);
  const list = useAdminUsers({ search, role, page });
  const data = list.data;
  const lastPage = data
    ? Math.max(1, Math.ceil(data.total / (data.page_size || PAGE_SIZE)))
    : 1;

  function submit(event: FormEvent) {
    event.preventDefault();
    setSearch(draft);
    setPage(1);
  }

  return (
    <section className="card" aria-labelledby="users-heading">
      <h2 id="users-heading">Users and roles</h2>
      <p className="hint">
        A customer role is never combined with a staff role. A role you remove
        takes effect on that person&apos;s next request. You cannot change your
        own roles. Only an Owner can give or remove the Owner role.
      </p>
      <OfflineNote what="Changing roles" />
      <form className="users-filters" onSubmit={submit} role="search">
        <label>
          Search by name or email
          <input
            type="search"
            value={draft}
            maxLength={100}
            onChange={(event) => setDraft(event.target.value)}
          />
        </label>
        <label>
          Role
          <select
            value={role}
            onChange={(event) => {
              setRole(event.target.value as RoleKey | "");
              setPage(1);
            }}
          >
            <option value="">Any role</option>
            {ROLE_KEYS.map((key) => (
              <option key={key} value={key}>
                {ROLE_LABELS[key]}
              </option>
            ))}
          </select>
        </label>
        <button className="button button-outline" type="submit">
          Search
        </button>
      </form>
      {list.isPending && (
        <p className="status-message" role="status">
          Loading accounts…
        </p>
      )}
      {list.isError && !data && (
        <p className="form-error" role="alert">
          The accounts could not be loaded. Refresh the page to try again.
        </p>
      )}
      {data && data.items.length === 0 && (
        <p className="status-message" role="status" data-testid="users-empty">
          No accounts match.
        </p>
      )}
      {data && data.items.length > 0 && (
        <>
          <ul className="users-list">
            {data.items.map((entry) => (
              <UserRow key={entry.id} entry={entry} actor={user} />
            ))}
          </ul>
          <div className="pager">
            <button
              className="button button-outline"
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1}
            >
              Previous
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
              Next
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function UserRow({ entry, actor }: { entry: AdminUser; actor: CurrentUser }) {
  const change = useChangeUserRole();
  const online = useIsOnline();
  const [adding, setAdding] = useState<RoleKey | "">("");
  const [removing, setRemoving] = useState<RoleKey | null>(null);
  const isSelf = entry.id === actor.id;
  const options = grantableRoles(entry.roles, actor.roles);
  const busy = change.isPending;

  function add() {
    if (!adding) return;
    change.mutate(
      { action: "grant", userId: entry.id, role: adding },
      { onSuccess: () => setAdding("") }
    );
  }

  function confirmRemove() {
    if (!removing) return;
    change.mutate(
      { action: "revoke", userId: entry.id, role: removing },
      { onSuccess: () => setRemoving(null) }
    );
  }

  return (
    <li className="users-item" data-testid="user-row">
      <header className="users-head">
        <strong>{entry.name}</strong>
        {isSelf && <span className="pill pill-quiet">You</span>}
      </header>
      <p className="hint">{entry.email}</p>
      <ul className="role-pills" aria-label={`Roles of ${entry.name}`}>
        {entry.roles.length === 0 && (
          <li>
            <span className="pill pill-quiet">No role</span>
          </li>
        )}
        {entry.roles.map((key) => (
          <li key={key}>
            <span className="pill" data-testid={`role-${key}`}>
              {ROLE_LABELS[key]}
            </span>
            {!isSelf && canRevoke(key, actor.roles) && (
              <button
                type="button"
                className="link-button"
                disabled={!online || busy}
                onClick={() => setRemoving(key)}
                aria-label={`Remove ${ROLE_LABELS[key]} from ${entry.name}`}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {removing && (
        <div className="confirm-box" role="group" aria-label="Confirm removal">
          <p>
            Remove <strong>{ROLE_LABELS[removing]}</strong> from {entry.name}?
            {entry.roles.length === 1
              ? " They will have no role and will be signed out."
              : ""}
          </p>
          <button
            type="button"
            className="button"
            disabled={!online || busy}
            onClick={confirmRemove}
          >
            Yes, remove it
          </button>
          <button
            type="button"
            className="button button-outline"
            onClick={() => setRemoving(null)}
          >
            Keep it
          </button>
        </div>
      )}
      {!isSelf && options.length > 0 && (
        <div className="users-add">
          <label>
            Add a role to {entry.name}
            <select
              value={adding}
              onChange={(event) =>
                setAdding(event.target.value as RoleKey | "")
              }
            >
              <option value="">Choose a role</option>
              {options.map((key) => (
                <option key={key} value={key}>
                  {ROLE_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="button button-outline"
            disabled={!adding || !online || busy}
            onClick={add}
            aria-label={`Add role to ${entry.name}`}
          >
            Add role
          </button>
        </div>
      )}
      {change.isError && (
        <p className="form-error" role="alert">
          {change.error.message}
        </p>
      )}
    </li>
  );
}
