import { OfflineNote, useIsOnline } from "./offline-note.js";
import { useState, type FormEvent } from "react";
import type { StaffOrder } from "@orderflow/shared";
import { useAddNote } from "../controller/checklist.js";

/**
 * Exception notes (FR-04): append-only, so there is no edit or delete control.
 * The note form is shown only with `order.exception.record`.
 */
export function NotesSection({
  order,
  canRecord
}: {
  order: StaffOrder;
  canRecord: boolean;
}) {
  const online = useIsOnline();
  const add = useAddNote(order.id);
  const [body, setBody] = useState("");
  const trimmed = body.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (add.isPending || trimmed === "") return;
    add.mutate(trimmed, { onSuccess: () => setBody("") });
  };
  return (
    <section aria-labelledby="notes-heading" className="notes">
      <h3 id="notes-heading">Exception notes</h3>
      {order.exception_notes.length === 0 ? (
        <p className="hint">No notes yet.</p>
      ) : (
        <ul className="note-list" aria-label="Exception notes">
          {order.exception_notes.map((note) => (
            <li key={note.id}>
              <p>{note.body}</p>
              <p className="hint">
                {note.author_name}, {new Date(note.created_at).toLocaleString()}
              </p>
            </li>
          ))}
        </ul>
      )}
      {canRecord && (
        <form className="admin-form" onSubmit={submit} aria-label="Add a note">
          <label htmlFor="note-body">
            Add a note (kept permanently, cannot be edited)
            <textarea
              id="note-body"
              rows={3}
              maxLength={500}
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          </label>
          <p className="hint">{body.length} of 500 characters</p>
          {add.isError && (
            <p className="form-error" role="alert">
              {add.error.message}
            </p>
          )}
          <button
            className="button button-outline"
            type="submit"
            disabled={!online || add.isPending || trimmed === ""}
          >
            {add.isPending ? "Adding…" : "Add note"}
          </button>
          <OfflineNote what="Adding a note" />
        </form>
      )}
    </section>
  );
}
