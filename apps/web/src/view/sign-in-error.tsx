import { useSearchParams } from "react-router-dom";

/**
 * Fixed text per sign-in error code sent back by the API callback. The code
 * comes from the address bar, so only known codes choose a message and
 * nothing from the URL is shown except a reference in UUID form. The wording
 * names no internal workspace: the customer page shows it too.
 */
const MESSAGES: Record<string, string> = {
  INVALID_OIDC_STATE:
    "Your sign-in took too long or could not be matched to this browser. Please sign in again.",
  OIDC_SIGN_IN_NOT_COMPLETED:
    "Sign-in was not completed. Please sign in again.",
  OIDC_UNAVAILABLE:
    "The sign-in service is not reachable right now. Please try again in a moment.",
  INVALID_ID_TOKEN: "Your sign-in could not be verified. Please sign in again.",
  VALIDATION_FAILED: "The sign-in link was not valid. Please sign in again.",
  TOO_MANY_SIGN_IN_ATTEMPTS:
    "Too many sign-in attempts from this network. Please wait a few minutes and try again."
};
const FALLBACK = "Sign-in could not be completed. Please try again.";
const REFERENCE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function SignInError() {
  const [params] = useSearchParams();
  const code = params.get("sign_in_error");
  if (!code) return null;
  const reference = params.get("ref");
  return (
    <div className="form-error" role="alert" data-testid="sign-in-error">
      <p>{MESSAGES[code] ?? FALLBACK}</p>
      {reference && REFERENCE.test(reference) && (
        <p className="hint">Reference: {reference}</p>
      )}
    </div>
  );
}
