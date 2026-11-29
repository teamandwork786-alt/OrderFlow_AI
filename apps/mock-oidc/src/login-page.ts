import type { Portal } from "./accounts.js";

interface LoginPageOptions {
  portal: Portal;
  interactionUrl: string;
  mode?: LoginMode | undefined;
  error?: string | undefined;
}

export type LoginMode = "sign-in" | "sign-up";

const themes = {
  customer: {
    title: "Ghar ki Ronak — Customer Account Sign-In",
    brand: "Ghar ki Ronak",
    mark: "G",
    page: "#faf8f5",
    accent: "#b4532a",
    accentStrong: "#8f3f1d",
    tint: "#fbefe7",
    line: "#e4e0d8",
    header: "#ffffff",
    headerInk: "#8f3f1d",
    markBg: "#b4532a",
    markInk: "#ffffff",
    buttonInk: "#ffffff",
    focus: "#1d4ed8",
    brandFont: 'Georgia, "Times New Roman", serif'
  },
  staff: {
    title: "OrderFlow Operations — Internal Identity Sign-In",
    brand: "OrderFlow Operations",
    mark: "O",
    // Charcoal, white and lime, as in the Operations workspace.
    page: "#f4f5f2",
    accent: "#a3e635",
    accentStrong: "#84cc16",
    tint: "#ecfccb",
    line: "#e3e5df",
    header: "#1f2326",
    headerInk: "#ffffff",
    markBg: "#a3e635",
    markInk: "#1f2326",
    buttonInk: "#1f2326",
    focus: "#4d7c0f",
    brandFont: "inherit"
  },
  // Pages shown before the portal is known (an expired sign-in page). They
  // name no brand and no internal workspace, so any visitor may see them.
  neutral: {
    title: "Account sign-in",
    brand: "Account sign-in",
    mark: "•",
    page: "#f6f7f9",
    accent: "#1f2933",
    accentStrong: "#111827",
    tint: "#e5e7eb",
    line: "#e4e7eb",
    header: "#ffffff",
    headerInk: "#1f2933",
    markBg: "#1f2933",
    markInk: "#ffffff",
    buttonInk: "#ffffff",
    focus: "#1d4ed8",
    brandFont: "inherit"
  }
} as const;

type Theme = (typeof themes)[keyof typeof themes];

/**
 * The customer page must never contain staff account names or wording, so the
 * copy depends only on the portal and never exposes the in-memory account list.
 */
export function renderLoginPage({
  portal,
  interactionUrl,
  mode,
  error
}: LoginPageOptions): string {
  const theme = themes[portal];
  const pageTitle =
    portal === "customer" && mode === "sign-up"
      ? "Ghar ki Ronak — Create a Customer Account"
      : theme.title;
  const errorMessage = error
    ? `<p class="error" role="alert">${escapeHtml(error)}</p>`
    : "";
  const showSignIn = portal === "staff" || mode !== "sign-up";
  const showCreateAccount = portal === "customer" && mode !== "sign-in";

  const createAccount = showCreateAccount
    ? `
      <section class="section" aria-labelledby="create-account-heading">
        <h2 id="create-account-heading">Create a Customer Account</h2>
        <form method="post" action="${escapeHtml(`${interactionUrl}/create-account`)}">
          <label for="new-name">Full Name</label>
          <input id="new-name" name="name" autocomplete="name" required maxlength="200">
          <label for="new-email">Email</label>
          <input id="new-email" name="email" type="email" autocomplete="email" required maxlength="320">
          <label for="new-password">Password</label>
          <input id="new-password" name="password" type="password" autocomplete="new-password" required minlength="6">
          <button class="secondary" type="submit">Create account</button>
        </form>
      </section>`
    : "";

  const intro =
    portal === "staff"
      ? "Sign in to the operations workspace."
      : mode === "sign-in"
        ? "Sign in with your customer account."
        : mode === "sign-up"
          ? "Create your customer account to continue."
          : "Sign in to your account, or create a new customer account.";
  const signInForm = showSignIn
    ? `
        <form method="post" action="${escapeHtml(`${interactionUrl}/login`)}">
          <label for="email">Email</label>
          <input id="email" type="email" name="email" autocomplete="email" required>
          <label for="password">Password</label>
          <input id="password" name="password" type="password" autocomplete="current-password" required>
          <button type="submit">Sign in</button>
        </form>`
    : "";

  return renderDocument(
    theme,
    pageTitle,
    `<h1>${escapeHtml(pageTitle)}</h1>
        <p>${escapeHtml(intro)}</p>
        ${errorMessage}
        ${signInForm}${createAccount}`
  );
}

export interface NoticePageOptions {
  title: string;
  message: string;
  /** Correlation reference shown so a log line can be found; never a secret. */
  reference: string;
  backUrl: string;
}

/** A neutral page for an expired or failed sign-in, with a way back. */
export function renderNoticePage({
  title,
  message,
  reference,
  backUrl
}: NoticePageOptions): string {
  return renderDocument(
    themes.neutral,
    title,
    `<h1>${escapeHtml(title)}</h1>
        <p role="alert">${escapeHtml(message)}</p>
        <p><a class="button" href="${escapeHtml(backUrl)}">Back to OrderFlow</a></p>
        <p class="reference">Reference: ${escapeHtml(reference)}</p>`
  );
}

function renderDocument(theme: Theme, title: string, inner: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow">
    <title>${escapeHtml(title)}</title>
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; min-height: 100vh; color: #1f2933; background: ${theme.page};
        font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
      header { background: ${theme.header}; border-bottom: 1px solid ${theme.line}; }
      .bar { display: flex; align-items: center; gap: 0.65rem; width: min(100% - 2rem, 64rem);
        min-height: 4rem; margin: 0 auto; color: ${theme.headerInk}; font-weight: 700;
        font-size: 1.2rem; font-family: ${theme.brandFont}; }
      .mark { display: inline-grid; place-items: center; width: 2.2rem; height: 2.2rem;
        border-radius: 0.6rem; color: ${theme.markInk}; background: ${theme.markBg}; font-family: Georgia, serif; }
      main { display: grid; place-items: start center; padding: clamp(2rem, 8vw, 5rem) 1rem; }
      .card { width: min(100%, 28rem); padding: clamp(1.5rem, 5vw, 2.5rem); border: 1px solid ${theme.line};
        border-radius: 1rem; background: #fff; box-shadow: 0 1rem 2.5rem rgb(31 41 51 / 7%); }
      h1 { margin: 0 0 0.75rem; font-size: clamp(1.4rem, 4.5vw, 1.75rem); line-height: 1.25; }
      h2 { margin: 0 0 0.75rem; font-size: 1.1rem; }
      p { margin: 0 0 1.25rem; color: #52606d; line-height: 1.55; }
      label { display: block; margin: 1rem 0 0.35rem; font-size: 0.9rem; font-weight: 600; }
      input { width: 100%; min-height: 2.75rem; padding: 0.5rem 0.75rem; border: 1.5px solid ${theme.line};
        border-radius: 0.6rem; background: #fff; color: inherit; font: inherit; }
      button { width: 100%; min-height: 2.75rem; margin-top: 1.25rem; padding: 0.6rem 1.25rem;
        border: 1.5px solid ${theme.accent}; border-radius: 0.6rem; color: ${theme.buttonInk}; background: ${theme.accent};
        font: inherit; font-weight: 650; cursor: pointer; }
      button:hover { background: ${theme.accentStrong}; border-color: ${theme.accentStrong}; }
      button.secondary { color: ${theme.accentStrong}; background: #fff; }
      button.secondary:hover { color: ${theme.buttonInk}; }
      input:focus { border-color: ${theme.accentStrong}; box-shadow: 0 0 0 3px ${theme.tint}; }
      .section { margin-top: 1.75rem; padding-top: 1.5rem; border-top: 1px solid ${theme.line}; }
      .error { padding: 0.75rem 1rem; border-left: 0.3rem solid #b42318; border-radius: 0.25rem; color: #7a271a; background: #fef3f2; }
      a.button { display: block; min-height: 2.75rem; padding: 0.7rem 1.25rem; border-radius: 0.6rem;
        color: ${theme.buttonInk}; background: ${theme.accent}; font-weight: 650; text-align: center; text-decoration: none; }
      .reference { margin: 0; font-size: 0.85rem; color: #616e7c; }
      :focus-visible { outline: 3px solid ${theme.focus}; outline-offset: 2px; }
    </style>
  </head>
  <body>
    <header><div class="bar"><span class="mark" aria-hidden="true">${escapeHtml(theme.mark)}</span><span>${escapeHtml(theme.brand)}</span></div></header>
    <main>
      <div class="card">
        ${inner}
      </div>
    </main>
  </body>
</html>`;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
