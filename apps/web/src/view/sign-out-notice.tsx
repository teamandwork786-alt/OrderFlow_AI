import { useEffect, useState } from "react";
import {
  clearSignOutNotice,
  peekSignOutNotice
} from "../controller/offline.js";

/** Offline actions that were refused or discarded when the user signed out. */
export function SignOutNotice() {
  const [notice] = useState(() => peekSignOutNotice());
  // Read first, cleared after: a development double render must not lose it.
  useEffect(() => clearSignOutNotice, []);
  if (!notice) return null;
  return (
    <p className="form-error" role="alert" data-testid="signout-notice">
      {notice}
    </p>
  );
}
