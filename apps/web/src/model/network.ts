/** True when a request failed for lack of a connection, not an API answer. */
export function isNetworkError(error: unknown): boolean {
  return (
    error instanceof TypeError ||
    (typeof DOMException !== "undefined" &&
      error instanceof DOMException &&
      (error.name === "AbortError" || error.name === "TimeoutError"))
  );
}

export const OFFLINE_ERROR_CODE = "OFFLINE";

/** Thrown for an action that needs a connection while the device is offline. */
export function offlineActionError(): Error {
  return Object.assign(
    new Error("You are offline. This action needs a connection."),
    { code: OFFLINE_ERROR_CODE }
  );
}
