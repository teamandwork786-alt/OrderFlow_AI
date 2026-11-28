import type { EmailAdapter } from "./email-adapter.js";

/**
 * Mock mode: the stored outbox row is the inspectable email, so delivering
 * has nothing further to do. Phase 2 replaces this with an SMTP adapter that
 * needs its own retry mechanism.
 */
export class MockEmailAdapter implements EmailAdapter {
  async deliver(outboxId: string): Promise<void> {
    void outboxId;
    await Promise.resolve();
  }
}
