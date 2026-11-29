import type { AttentionGroup, AttentionReason } from "@orderflow/shared";
import { useAttention } from "../controller/checklist.js";

export const ATTENTION_LABEL: Record<AttentionReason, string> = {
  PAYMENT_ISSUE: "Payments to review",
  OFFLINE_CONFLICT: "Offline conflict",
  SLA_OVERDUE: "Overdue",
  ADDRESS_CHANGE_REQUEST: "Address change",
  STOCK_ISSUE: "Stock issue"
};

/**
 * Needs attention counts. The groups come from the server as data, so later
 * slices add groups without changing this component. Selecting a group
 * filters the queue by that reason; selecting it again clears the filter.
 */
export function NeedsAttentionBar({
  groups,
  selected,
  onSelect
}: {
  groups: AttentionGroup[];
  selected: AttentionReason | null;
  onSelect: (reason: AttentionReason | null) => void;
}) {
  return (
    <div className="attention" role="group" aria-label="Needs attention">
      {groups.map((group) => (
        <button
          key={group.reason}
          type="button"
          className={
            group.reason === selected
              ? "chip chip-active"
              : group.count > 0
                ? "chip chip-alert"
                : "chip"
          }
          aria-pressed={group.reason === selected}
          data-testid={`attention-${group.reason}`}
          onClick={() =>
            onSelect(group.reason === selected ? null : group.reason)
          }
        >
          {ATTENTION_LABEL[group.reason]}: {group.count}
        </button>
      ))}
    </div>
  );
}

export function NeedsAttention({
  selected,
  onSelect
}: {
  selected: AttentionReason | null;
  onSelect: (reason: AttentionReason | null) => void;
}) {
  const attention = useAttention();
  if (!attention.data || attention.data.length === 0) return null;
  return (
    <NeedsAttentionBar
      groups={attention.data}
      selected={selected}
      onSelect={onSelect}
    />
  );
}
