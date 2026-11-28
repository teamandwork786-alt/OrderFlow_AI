import { config } from "../../config.js";
import type { EmailAdapter } from "./email-adapter.js";
import { MockEmailAdapter } from "./mock-email-adapter.js";

export type { EmailAdapter } from "./email-adapter.js";

/** Only the `mock` adapter exists in Phase 1 (config validates the value). */
export function createEmailAdapter(
  adapter: typeof config.EMAIL_ADAPTER
): EmailAdapter {
  switch (adapter) {
    case "mock":
      return new MockEmailAdapter();
  }
}
