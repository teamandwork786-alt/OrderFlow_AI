/**
 * Port for outgoing email. Domain code never imports a concrete adapter
 * (architecture 10.13). The stored `email_outbox` row is the message; an
 * adapter only delivers it and throws on failure.
 */
export interface EmailAdapter {
  deliver(outboxId: string): Promise<void>;
}
