import { randomBytes } from "node:crypto";
import pino from "pino";
import {
  fileAccountStore,
  memoryAccountStore,
  type AccountStore
} from "./account-store.js";
import {
  accountsForPortal,
  createPresetAccounts,
  hasAccountConflict
} from "./accounts.js";
import { createMockOidcApp } from "./app.js";
import { loadMockOidcConfig, placeholderKeys } from "./config.js";
import { hashPassword } from "./password.js";

try {
  await start();
} catch (error) {
  // Configuration and account-store problems stop the issuer with a clear
  // line naming the setting; no value and no stack trace is printed.
  process.stderr.write(
    `mock OIDC did not start: ${error instanceof Error ? error.message : "unknown error"}\n`
  );
  process.exit(1);
}

async function start(): Promise<void> {
  const config = loadMockOidcConfig();
  const logger = pino({
    level: config.NODE_ENV === "test" ? "silent" : "info"
  });

  const store: AccountStore = config.MOCK_OIDC_ACCOUNT_STORE
    ? fileAccountStore(config.MOCK_OIDC_ACCOUNT_STORE)
    : memoryAccountStore();
  const accounts = createPresetAccounts(
    config.BOOTSTRAP_OWNER_SUBJECT,
    await hashPassword(config.MOCK_OIDC_DEMO_PASSWORD)
  );
  let skipped = 0;
  for (const account of await store.load()) {
    // A stored account may never shadow a preset demo identity.
    if (
      accounts.has(account.subject) ||
      hasAccountConflict(accounts.values(), account.name, account.email)
    ) {
      skipped += 1;
      continue;
    }
    accounts.set(account.subject, account);
  }

  // What is configured, so a failed sign-in can be explained: never a value.
  logger.info(
    {
      issuer: config.MOCK_OIDC_ISSUER_URL,
      redirect_uri: config.OIDC_REDIRECT_URI,
      web_origin: config.WEB_ORIGIN,
      client_id: config.OIDC_CLIENT_ID,
      sign_in_timeout_minutes: config.SIGN_IN_TIMEOUT_MINUTES,
      staff_accounts: accountsForPortal(accounts.values(), "staff").filter(
        (account) => account.kind === "staff"
      ).length,
      created_accounts: [...accounts.values()].filter((item) => !item.preset)
        .length,
      skipped_stored_accounts: skipped,
      account_store: store.kind
    },
    "mock OIDC configuration"
  );
  const placeholders = placeholderKeys(config);
  if (placeholders.length > 0) {
    logger.warn(
      { settings: placeholders },
      "mock OIDC is using .env.example placeholder values (development only). Preset accounts accept the MOCK_OIDC_DEMO_PASSWORD value of the env file this stack was started with."
    );
  }
  if (store.kind === "memory") {
    logger.warn(
      "MOCK_OIDC_ACCOUNT_STORE is not set: customer accounts created on the sign-in page are lost when this process stops."
    );
  }

  const { app } = createMockOidcApp({
    config,
    accounts,
    store,
    logger,
    decoyHash: await hashPassword(randomBytes(24).toString("base64url"))
  });

  app.listen(config.MOCK_OIDC_PORT, "0.0.0.0", () => {
    logger.info({ port: config.MOCK_OIDC_PORT }, "mock OIDC issuer listening");
  });
}
