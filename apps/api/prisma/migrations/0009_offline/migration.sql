-- Slice 2C: offline mode.
-- Additive. Marks dispatches applied from an offline queue, adds the Owner
-- override setting (off), and records that an offline sync problem was reviewed.

ALTER TABLE dispatches
    ADD COLUMN is_offline boolean NOT NULL DEFAULT false,
    ADD COLUMN client_occurred_at timestamptz(6),
    ADD CONSTRAINT dispatches_client_time_needs_offline CHECK (
        client_occurred_at IS NULL OR is_offline
    );

INSERT INTO system_settings (key, value)
VALUES ('allow_offline_dispatch_override', 'false'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- One review per rejected offline item (an audit event). The audit event
-- itself stays immutable, so "reviewed" is recorded here.
CREATE TABLE offline_conflict_reviews (
    audit_event_id uuid PRIMARY KEY REFERENCES audit_events(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    reviewed_by uuid NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    reviewed_at timestamptz(6) NOT NULL DEFAULT now()
);

CREATE TRIGGER offline_conflict_reviews_append_only
    BEFORE UPDATE OR DELETE ON offline_conflict_reviews
    FOR EACH ROW EXECUTE FUNCTION reject_modification();
CREATE TRIGGER offline_conflict_reviews_no_truncate
    BEFORE TRUNCATE ON offline_conflict_reviews
    FOR EACH STATEMENT EXECUTE FUNCTION reject_modification();

-- Looking up rejected offline items by order and by time.
CREATE INDEX audit_events_offline_rejected_idx
    ON audit_events (created_at)
    WHERE event_type = 'OFFLINE_ACTION_REJECTED';
