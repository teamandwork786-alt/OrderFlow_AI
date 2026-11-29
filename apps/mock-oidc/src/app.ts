import { randomUUID } from "node:crypto";
import express, {
  type ErrorRequestHandler,
  type Express,
  type Response
} from "express";
import type Provider from "oidc-provider";
import type { Logger } from "pino";
import type { AccountStore } from "./account-store.js";
import {
  accountForEmail,
  CreateAccountSchema,
  parsePortal,
  providerAccountForLoginHint,
  registerCustomerAccount,
  type MockAccount,
  type Portal
} from "./accounts.js";
import type { MockOidcConfig } from "./config.js";
import { renderLoginPage, renderNoticePage } from "./login-page.js";
import { hashPassword, verifyPassword } from "./password.js";
import {
  finishConsent,
  finishLogin,
  interactionPath,
  loginContext,
  otherPortal,
  parseLoginMode,
  readText,
  sendLoginPage
} from "./interaction.js";
import { createProvider, describeError } from "./provider.js";

export interface MockOidcDependencies {
  config: MockOidcConfig;
  accounts: Map<string, MockAccount>;
  store: AccountStore;
  logger: Logger;
  /** A hash checked when no account matches, so timing reveals nothing. */
  decoyHash: string;
}

/** Why a sign-in was refused. Logged as a category, never with the email. */
export type LoginRefusal =
  "unknown_account" | "wrong_password" | "not_allowed_in_portal";

export function createMockOidcApp({
  config,
  accounts,
  store,
  logger,
  decoyHash
}: MockOidcDependencies): { app: Express; provider: Provider } {
  const provider = createProvider(config, accounts, logger);
  const app = express();
  app.disable("x-powered-by");
  app.use((_request, response, next) => {
    response.locals.reference = randomUUID();
    next();
  });
  app.use(express.urlencoded({ extended: false, limit: "10kb" }));
  app.get("/health", (_request, response) => response.json({ status: "ok" }));

  app.get("/interaction/:uid", async (request, response, next) => {
    try {
      const interaction = await provider.interactionDetails(request, response);
      if (interaction.prompt.name === "consent") {
        await finishConsent(provider, request, response, interaction);
        return;
      }
      const portal = parsePortal(interaction.params.portal);
      const mode = parseLoginMode(interaction.params.mode);
      const hintedAccount = providerAccountForLoginHint(
        accounts.values(),
        portal,
        interaction.params.login_hint
      );
      if (hintedAccount) {
        logAccepted(response, portal, hintedAccount, "login_hint");
        await finishLogin(provider, request, response, hintedAccount);
        return;
      }
      response.type("html").send(
        renderLoginPage({
          portal,
          interactionUrl: interactionPath(String(request.params.uid)),
          mode
        })
      );
    } catch (error) {
      next(error);
    }
  });

  app.post("/interaction/:uid/login", async (request, response, next) => {
    try {
      const { portal, mode } = await loginContext(provider, request, response);
      const email = readText(request.body.email);
      const password = readText(request.body.password);
      // The portal decides which accounts may sign in, not only which are listed.
      const account = accountForEmail(accounts.values(), email, portal);
      const passwordOk = await verifyPassword(
        password,
        account?.passwordHash ?? decoyHash
      );
      if (!account || !passwordOk) {
        const refusal: LoginRefusal = account
          ? "wrong_password"
          : accountForEmail(accounts.values(), email, otherPortal(portal))
            ? "not_allowed_in_portal"
            : "unknown_account";
        logger.info(
          { reference: response.locals.reference, portal, refusal },
          "mock OIDC sign-in refused"
        );
        sendLoginPage(request, response, portal, mode, "Sign-in failed.", 401);
        return;
      }
      logAccepted(response, portal, account, "password");
      await finishLogin(provider, request, response, account);
    } catch (error) {
      next(error);
    }
  });

  app.post(
    "/interaction/:uid/create-account",
    async (request, response, next) => {
      try {
        const { portal, mode } = await loginContext(
          provider,
          request,
          response
        );
        const parsed = CreateAccountSchema.safeParse({
          name: request.body.name,
          email: request.body.email,
          password: request.body.password
        });
        if (portal !== "customer" || mode === "sign-in" || !parsed.success) {
          sendLoginPage(
            request,
            response,
            portal,
            mode,
            "Account details are invalid.",
            400
          );
          return;
        }
        const passwordHash = await hashPassword(parsed.data.password);
        const account = registerCustomerAccount(
          accounts,
          `customer-${randomUUID()}`,
          parsed.data,
          passwordHash
        );
        if (!account) {
          logger.info(
            { reference: response.locals.reference, refusal: "conflict" },
            "mock OIDC account creation refused"
          );
          sendLoginPage(
            request,
            response,
            portal,
            mode,
            "Account details are invalid.",
            400
          );
          return;
        }
        try {
          await store.save([...accounts.values()]);
        } catch (error) {
          // Not saved means not created: the user must not lose it later.
          accounts.delete(account.subject);
          throw error;
        }
        logger.info(
          { reference: response.locals.reference, store: store.kind },
          "mock OIDC customer account created"
        );
        await finishLogin(provider, request, response, account);
      } catch (error) {
        next(error);
      }
    }
  );

  const oidcCallback = provider.callback();
  app.use((request, response) => {
    oidcCallback(request, response);
  });

  const errorHandler: ErrorRequestHandler = (
    error: unknown,
    _request,
    response,
    next
  ) => {
    void next;
    const reference = String(response.locals.reference ?? randomUUID());
    const details = describeError(error);
    const expired = details.name === "SessionNotFound";
    const status = expired ? 400 : details.status < 500 ? details.status : 500;
    logger[status >= 500 ? "error" : "warn"](
      {
        reference,
        status,
        error_name: details.name,
        oidc_error: details.oidcError
      },
      expired
        ? "mock OIDC sign-in page expired or unknown"
        : "mock OIDC request failed"
    );
    if (response.headersSent) return;
    response
      .status(status)
      .type("html")
      .send(
        renderNoticePage({
          title: expired
            ? "This sign-in page has expired"
            : "Sign-in could not be completed",
          message: expired
            ? "This sign-in page is no longer valid. It may have been open too long, already used, or the sign-in service restarted. Go back to OrderFlow and choose Sign in again."
            : "The demo identity provider could not complete the request. Go back to OrderFlow and try again.",
          reference,
          backUrl: config.WEB_ORIGIN
        })
      );
  };
  app.use(errorHandler);

  return { app, provider };

  function logAccepted(
    response: Response,
    portal: Portal,
    account: MockAccount,
    method: "password" | "login_hint"
  ): void {
    logger.info(
      {
        reference: response.locals.reference,
        portal,
        account_kind: account.kind,
        preset: account.preset,
        method
      },
      "mock OIDC sign-in accepted"
    );
  }
}
