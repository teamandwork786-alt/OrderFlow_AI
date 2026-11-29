import { ORDER_STAGES, type OrderStage } from "@orderflow/shared";
import { useStageCounts } from "../controller/orders.js";
import { useQueueView } from "../controller/queue-view.js";
import type { CurrentUser } from "../model/api-client.js";
import { STAGE_VIEWS, VIEW_STAGE } from "../model/queue-view.js";
import { STAGE_HINT, STAGE_LABEL, VIEW_LABEL } from "./stage-labels.js";

/**
 * The five stage tabs as a pipeline across the top of Orders: name, live
 * count and share of all staged orders. Selecting a stage filters the queue.
 */
export function StagePipeline({ user }: { user: CurrentUser }) {
  const { view, reason, update } = useQueueView(user);
  const counts = useStageCounts();
  const total = counts.data
    ? ORDER_STAGES.reduce((sum, stage) => sum + counts.data[stage], 0)
    : 0;

  return (
    <div className="stage-pipeline" role="group" aria-label="Order views">
      {STAGE_VIEWS.map((entry) => {
        const stage = VIEW_STAGE[entry] as OrderStage;
        const count = counts.data?.[stage];
        const share = count !== undefined && total > 0 ? count / total : 0;
        const active = entry === view && !reason;
        return (
          <button
            key={entry}
            type="button"
            className={active ? "stage-card is-active" : "stage-card"}
            aria-pressed={active}
            aria-describedby={`stage-about-${entry}`}
            data-testid={`view-${entry}`}
            data-stage={stage}
            data-count={count}
            onClick={() => update({ view: entry, reason: null, page: null })}
          >
            <span className="stage-card-head">
              <span className="stage-dot" aria-hidden="true" />
              <span className="stage-card-label">{VIEW_LABEL[entry]}</span>
            </span>
            <span className="stage-card-count" aria-hidden="true">
              {count ?? "–"}
            </span>
            <span className="stage-card-hint" aria-hidden="true">
              {STAGE_HINT[stage]}
            </span>
            <span className="stage-card-bar" aria-hidden="true">
              <span style={{ width: `${Math.round(share * 100)}%` }} />
            </span>
            <span id={`stage-about-${entry}`} hidden>
              {count === undefined
                ? STAGE_HINT[stage]
                : `${count === 1 ? "1 order" : `${count} orders`}. ${STAGE_HINT[stage]}.`}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Where one order sits in the pipeline, for the order detail. */
export function StageTracker({ stage }: { stage: OrderStage | null }) {
  if (!stage) return null;
  const at = ORDER_STAGES.indexOf(stage);
  return (
    <ol className="stage-tracker" aria-label="Order stage">
      {ORDER_STAGES.map((entry, index) => (
        <li
          key={entry}
          className={
            index < at ? "is-done" : index === at ? "is-current" : undefined
          }
          data-stage={entry}
          aria-current={index === at ? "step" : undefined}
        >
          <span className="stage-tracker-dot" aria-hidden="true" />
          <span className="stage-tracker-label">{STAGE_LABEL[entry]}</span>
        </li>
      ))}
    </ol>
  );
}
