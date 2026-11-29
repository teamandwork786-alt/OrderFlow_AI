import { ORDER_STAGES, type OrderStage } from "@orderflow/shared";
import { useAttention } from "../controller/checklist.js";
import { useStageCounts } from "../controller/orders.js";
import { useQueueView } from "../controller/queue-view.js";
import type { CurrentUser } from "../model/api-client.js";
import { STAGE_VIEWS, VIEW_STAGE } from "../model/queue-view.js";
import { STAGE_HINT, STAGE_LABEL, VIEW_LABEL } from "./stage-labels.js";

/**
 * The five stage tabs as a pipeline across the top of Orders: name, live
 * count and share of all staged orders. Selecting a stage filters the queue.
 * The sixth tab, Flags, holds Awaiting payment, Cancelled and the Needs
 * attention groups; its number is the sum of the attention counts.
 */
export function StagePipeline({ user }: { user: CurrentUser }) {
  const { view, flags, workViews, update } = useQueueView(user);
  const counts = useStageCounts();
  const attention = useAttention();
  const flagged = attention.data?.reduce((sum, group) => sum + group.count, 0);
  const total = counts.data
    ? ORDER_STAGES.reduce((sum, stage) => sum + counts.data[stage], 0)
    : 0;

  return (
    <div className="stage-pipeline" role="group" aria-label="Order views">
      {STAGE_VIEWS.map((entry) => {
        const stage = VIEW_STAGE[entry] as OrderStage;
        const count = counts.data?.[stage];
        const share = count !== undefined && total > 0 ? count / total : 0;
        const active = entry === view && !flags;
        const mine = workViews.includes(entry);
        return (
          <button
            key={entry}
            type="button"
            className={`stage-card${active ? " is-active" : ""}${mine ? " is-mine" : ""}`}
            aria-pressed={active}
            aria-describedby={`stage-about-${entry}`}
            data-testid={`view-${entry}`}
            data-stage={stage}
            data-count={count}
            data-mine={mine ? "true" : undefined}
            onClick={() =>
              update({ view: entry, reason: null, flags: null, page: null })
            }
          >
            <span className="stage-card-head">
              <span className="stage-dot" aria-hidden="true" />
              <span className="stage-card-label">{VIEW_LABEL[entry]}</span>
            </span>
            <span className="stage-card-count" aria-hidden="true">
              {count ?? "–"}
            </span>
            <span className="stage-card-hint" aria-hidden="true">
              {mine ? `Your work · ${STAGE_HINT[stage]}` : STAGE_HINT[stage]}
            </span>
            <span className="stage-card-bar" aria-hidden="true">
              <span style={{ width: `${Math.round(share * 100)}%` }} />
            </span>
            <span id={`stage-about-${entry}`} hidden>
              {count === undefined
                ? STAGE_HINT[stage]
                : `${count === 1 ? "1 order" : `${count} orders`}. ${STAGE_HINT[stage]}.`}
              {mine ? " Your work." : ""}
            </span>
          </button>
        );
      })}
      <button
        type="button"
        className={
          flags ? "stage-card flags-card is-active" : "stage-card flags-card"
        }
        aria-pressed={flags}
        aria-describedby="stage-about-flags"
        data-testid="view-flags"
        data-count={flagged}
        onClick={() => {
          if (!flags) update({ flags: "1", reason: null, page: null });
        }}
      >
        <span className="stage-card-head">
          <span className="stage-dot" aria-hidden="true" />
          <span className="stage-card-label">Flags</span>
        </span>
        <span className="stage-card-count" aria-hidden="true">
          {flagged ?? "–"}
        </span>
        <span className="stage-card-hint" aria-hidden="true">
          {FLAGS_HINT}
        </span>
        <span id="stage-about-flags" hidden>
          {flagged === undefined
            ? FLAGS_HINT
            : `${flagged === 1 ? "1 flag" : `${flagged} flags`}. ${FLAGS_HINT}.`}
        </span>
      </button>
    </div>
  );
}

const FLAGS_HINT = "Needs a look";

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
