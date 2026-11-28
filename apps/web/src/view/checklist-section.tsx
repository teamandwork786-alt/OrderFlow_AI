import type { StaffOrder } from "@orderflow/shared";
import { useCurrentUser } from "../controller/auth.js";
import { useChecklistAction } from "../controller/checklist.js";
import { CHECKLIST_STEPS } from "./order-labels.js";

const ERROR_TEXT: Record<string, string> = {
  CHECKLIST_RESET:
    "The checklist was reset by someone else. It has been reloaded; start again.",
  STEP_OUT_OF_ORDER: "An earlier step is not done yet. The order was reloaded.",
  STEP_ALREADY_DONE: "That step was already done. The order was reloaded.",
  STEP_NOT_LATEST:
    "Only the most recently completed step can be undone. The order was reloaded.",
  INVALID_LIFECYCLE: "This order can no longer be changed here.",
  STEP_NOT_PERMITTED: "Your profile cannot do this step."
};

/** Who does a step, for the read-only label ("Needs inspector"). */
function neededProfile(step: number): string {
  return step >= 3 ? "inspector" : "picker or packer";
}

export function ProgressBar({ done }: { done: number }) {
  return (
    <div
      className="progress"
      role="progressbar"
      aria-label="Checklist progress"
      aria-valuemin={0}
      aria-valuemax={5}
      aria-valuenow={done}
      aria-valuetext={`${done} of 5 steps done`}
    >
      <div
        className="progress-fill"
        style={{ width: `${(done / 5) * 100}%` }}
      />
    </div>
  );
}

/**
 * The five-step preparation checklist (FR-05). Steps unlock in order, only
 * the latest completed step can be undone, and a step the signed-in profile
 * cannot do is shown read-only. The server decides every action.
 */
export function ChecklistSection({ order }: { order: StaffOrder }) {
  const user = useCurrentUser().data;
  const action = useChecklistAction(order);
  const allowed = new Set(user?.allowed_checklist_steps ?? []);
  const editable =
    order.lifecycle_status === "PAID" || order.lifecycle_status === "PREPARING";
  const done = new Set(
    order.checklist.filter((s) => s.is_completed).map((s) => s.step_number)
  );
  const latest = done.size === 0 ? 0 : Math.max(...done);
  const problem = action.error as (Error & { code?: string }) | null;

  return (
    <section aria-labelledby="checklist-heading" className="checklist">
      <h3 id="checklist-heading">Checklist</h3>
      <ProgressBar done={order.completed_steps} />
      <p className="hint" role="status">
        {order.completed_steps} of 5 steps done.
        {order.completed_steps === 5 && " Ready for dispatch."}
        {order.lifecycle_status === "PENDING_PAYMENT" &&
          " Steps start once payment is verified."}
        {!editable &&
          order.lifecycle_status !== "PENDING_PAYMENT" &&
          " The checklist is read-only for this order."}
      </p>
      {problem && (
        <p className="form-error" role="alert">
          {(problem.code && ERROR_TEXT[problem.code]) || problem.message}
        </p>
      )}
      <ol className="checklist-steps">
        {CHECKLIST_STEPS.map((label, index) => {
          const number = index + 1;
          const entry = order.checklist.find((s) => s.step_number === number);
          const isDone = done.has(number);
          const isNext = !isDone && number === latest + 1;
          const mine = allowed.has(number);
          const busy = action.isPending;
          return (
            <li key={label} data-testid={`step-${number}`}>
              <details open={isNext || number === latest}>
                <summary>
                  <span className="step-number">{number}</span>
                  <span className="step-label">{label}</span>{" "}
                  <span className={isDone ? "pill pill-ok" : "pill pill-quiet"}>
                    {isDone ? "Done" : isNext && editable ? "Next" : "Not done"}
                  </span>
                </summary>
                <div className="step-body">
                  {isDone && (
                    <p className="hint">
                      Done
                      {entry?.completed_by_name
                        ? ` by ${entry.completed_by_name}`
                        : ""}
                      {entry?.completed_at
                        ? ` at ${new Date(entry.completed_at).toLocaleString()}`
                        : ""}
                      .
                    </p>
                  )}
                  {isDone && number === latest && editable && mine && (
                    <button
                      type="button"
                      className="button button-outline"
                      disabled={busy}
                      onClick={() =>
                        action.mutate({ step: number, action: "undo" })
                      }
                    >
                      Undo step {number}
                    </button>
                  )}
                  {!isDone && number > latest + 1 && (
                    <p className="hint">
                      Locked. Complete step {number - 1} first.
                    </p>
                  )}
                  {isNext && editable && mine && (
                    <button
                      type="button"
                      className="button button-primary"
                      disabled={busy}
                      onClick={() =>
                        action.mutate({ step: number, action: "complete" })
                      }
                    >
                      {busy ? "Saving…" : `Mark step ${number} done`}
                    </button>
                  )}
                  {isNext && editable && !mine && (
                    <p className="hint">
                      Needs {neededProfile(number)}. Your profile can view this
                      step only.
                    </p>
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
