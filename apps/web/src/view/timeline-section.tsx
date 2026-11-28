import { useTimeline } from "../controller/checklist.js";

/** What happened to the order, oldest first. Contains no contact details. */
export function TimelineSection({ orderId }: { orderId: string }) {
  const timeline = useTimeline(orderId);
  return (
    <section aria-labelledby="timeline-heading" className="timeline">
      <h3 id="timeline-heading">Timeline</h3>
      {timeline.isPending && (
        <p className="status-message" role="status">
          Loading timeline…
        </p>
      )}
      {timeline.isError && (
        <p className="form-error" role="alert">
          The timeline could not be loaded.
        </p>
      )}
      {timeline.data && timeline.data.length === 0 && (
        <p className="hint">Nothing has happened yet.</p>
      )}
      {timeline.data && timeline.data.length > 0 && (
        <ol className="timeline-list">
          {timeline.data.map((entry, index) => (
            <li key={`${entry.at}-${index}`}>
              <span>{entry.label}</span>
              <span className="hint">
                {new Date(entry.at).toLocaleString()}
                {entry.actor_name ? `, ${entry.actor_name}` : ""}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
