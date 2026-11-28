import { apiBaseUrl } from "./config.js";

/** PRD FR-07: ping every 15 s with a 3 s timeout; offline after two failures. */
export const PING_INTERVAL_MS = 15_000;
export const PING_TIMEOUT_MS = 3_000;
export const FAILURES_BEFORE_OFFLINE = 2;

export interface ConnectivityDeps {
  /** True when `GET /health` answered 200 within the timeout. */
  ping: () => Promise<boolean>;
  /** `navigator.onLine`. False means offline at once, with no ping. */
  navigatorOnline: () => boolean;
  setInterval: (callback: () => void, ms: number) => unknown;
  clearInterval: (handle: unknown) => void;
}

/**
 * Decides whether the device can reach the server. The browser's own signal
 * is trusted when it says offline; when it says online, the answer comes from
 * the pings, because a device can be connected to a network with no route to
 * the server.
 */
export class ConnectivityMonitor {
  private online = true;
  private failures = 0;
  private handle: unknown;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly deps: ConnectivityDeps) {}

  isOnline(): boolean {
    return this.online;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private set(next: boolean): void {
    if (next === this.online) return;
    this.online = next;
    for (const listener of this.listeners) listener();
  }

  /** One check: used by the timer, the browser events and tests. */
  async check(): Promise<void> {
    if (!this.deps.navigatorOnline()) {
      this.failures = FAILURES_BEFORE_OFFLINE;
      this.set(false);
      return;
    }
    let reachable = false;
    try {
      reachable = await this.deps.ping();
    } catch {
      reachable = false;
    }
    // The browser may have gone offline while the ping was in flight.
    if (!this.deps.navigatorOnline()) reachable = false;
    if (reachable) {
      this.failures = 0;
      this.set(true);
      return;
    }
    this.failures += 1;
    if (this.failures >= FAILURES_BEFORE_OFFLINE) this.set(false);
  }

  start(): void {
    if (this.handle !== undefined) return;
    this.handle = this.deps.setInterval(() => {
      void this.check();
    }, PING_INTERVAL_MS);
    void this.check();
  }

  stop(): void {
    if (this.handle !== undefined) this.deps.clearInterval(this.handle);
    this.handle = undefined;
    this.failures = 0;
    this.online = true;
  }
}

async function pingHealth(): Promise<boolean> {
  const response = await fetch(`${apiBaseUrl}/health`, {
    cache: "no-store",
    signal: AbortSignal.timeout(PING_TIMEOUT_MS)
  });
  return response.ok;
}

export const connectivity = new ConnectivityMonitor({
  ping: pingHealth,
  navigatorOnline: () => navigator.onLine,
  setInterval: (callback, ms) => window.setInterval(callback, ms),
  clearInterval: (handle) => window.clearInterval(handle as number)
});

/** The browser's own events give an immediate answer; the monitor confirms. */
export function watchBrowserConnectivity(): () => void {
  const onOffline = () => void connectivity.check();
  const onOnline = () => void connectivity.check();
  window.addEventListener("offline", onOffline);
  window.addEventListener("online", onOnline);
  return () => {
    window.removeEventListener("offline", onOffline);
    window.removeEventListener("online", onOnline);
  };
}
