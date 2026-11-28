import { useOffline } from "../controller/offline.js";

/** False while the device is offline. Online-only actions use it to disable. */
export function useIsOnline(): boolean {
  return useOffline().online;
}

/** The note shown beside an action that needs a connection (FR-07). */
export function OfflineNote({ what }: { what?: string }) {
  const online = useIsOnline();
  if (online) return null;
  return (
    <p
      className="hint offline-note"
      role="status"
      data-testid="offline-disabled-note"
    >
      {what ?? "This"} is not available offline. Connect to the internet to use
      it.
    </p>
  );
}
