import { randomUUID } from "node:crypto";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page
} from "@playwright/test";

const demoPassword = process.env.MOCK_OIDC_DEMO_PASSWORD;
const ALERT =
  "Offline — No dispatch available at the moment. Hold parcel until internet is restored.";
const OVERRIDE_BANNER =
  "Offline dispatch override is ON. Queued dispatches are applied when the connection returns.";

async function signInStaff(page: Page, email: string): Promise<void> {
  if (!demoPassword)
    throw new Error("MOCK_OIDC_DEMO_PASSWORD is required for browser tests");
  await page.goto("/admin/sign-in");
  await page.getByRole("link", { name: "Sign in to Operations" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(demoPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/orders$/);
}

async function asStaff(
  browser: Browser,
  email: string,
  size = { width: 1280, height: 900 }
) {
  const context = await browser.newContext({ viewport: size });
  const page = await context.newPage();
  await signInStaff(page, email);
  return { context, page };
}

/** A paid manual order, made by the Owner, ready for the checklist. */
async function createPaidOrder(page: Page, tag: string): Promise<string> {
  await page.goto("/orders");
  await page.getByRole("link", { name: "New manual order" }).click();
  const form = page.getByRole("form", { name: "New manual order" });
  await form.getByLabel("Customer name").fill(`${tag} Offline`);
  await form.getByLabel("Phone").fill("+923005550909");
  await form.getByLabel("Delivery address").fill("Shop 9, Mall Road, Lahore");
  await form.getByLabel("Product 1").selectOption({ index: 1 });
  await form.getByRole("button", { name: "Create order" }).click();
  const done = page
    .getByRole("status")
    .filter({ hasText: "waiting for payment" });
  await expect(done).toBeVisible();
  const number = ((await done.innerText()).match(/OF-\d{6,}/) ?? [""])[0];
  await page.getByRole("link", { name: `Open ${number}` }).click();
  const confirm = page.getByRole("form", { name: "Confirm payment" });
  await confirm.getByLabel("Reference").fill("CASH-E2E-2C");
  await confirm.getByRole("button", { name: "Confirm payment" }).click();
  await expect(page.getByRole("form", { name: "Confirm payment" })).toHaveCount(
    0
  );
  return number;
}

/** Everything in one IndexedDB store, read from inside the page. */
async function dumpStore(
  page: Page,
  database: string,
  store: string
): Promise<Record<string, unknown>> {
  return page.evaluate(
    async ([name, storeName]) => {
      const known = (await indexedDB.databases()).some(
        (entry) => entry.name === name
      );
      if (!known) return {};
      return new Promise<Record<string, unknown>>((resolve) => {
        const open = indexedDB.open(name);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains(storeName ?? "")) {
            db.close();
            resolve({});
            return;
          }
          const tx = db.transaction(storeName ?? "");
          const keys = tx.objectStore(storeName ?? "").getAllKeys();
          const values = tx.objectStore(storeName ?? "").getAll();
          tx.oncomplete = () => {
            db.close();
            const out: Record<string, unknown> = {};
            keys.result.forEach((key, index) => {
              out[String(key)] = values.result[index];
            });
            resolve(out);
          };
        };
        open.onerror = () => resolve({});
      });
    },
    [database, store]
  );
}

const cacheOf = (page: Page) =>
  dumpStore(page, "orderflow-offline-cache", "cache");
const queueOf = (page: Page) =>
  dumpStore(page, "orderflow-offline-queue", "queue");

async function waitForCached(page: Page, orderNumber: string): Promise<void> {
  await expect
    .poll(async () => JSON.stringify(await cacheOf(page)), { timeout: 30_000 })
    .toContain(orderNumber);
}

/** Reloads the orders page and waits for a fresh synchronisation of the cache. */
async function refreshed(page: Page, orderNumber: string): Promise<void> {
  const before = await cacheOf(page);
  const previous = (before["meta"] as { synced_at?: string } | undefined)
    ?.synced_at;
  await page.goto("/orders");
  await expect
    .poll(
      async () => {
        const now = await cacheOf(page);
        const stamp = (now["meta"] as { synced_at?: string } | undefined)
          ?.synced_at;
        return Boolean(stamp) && stamp !== previous;
      },
      { timeout: 45_000 }
    )
    .toBe(true);
  await waitForCached(page, orderNumber);
}

async function openFromQueue(page: Page, orderNumber: string): Promise<void> {
  await page
    .getByLabel("Search by order number or customer name")
    .fill(orderNumber);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByTestId("queue-row").filter({ hasText: orderNumber }).click();
  await expect(page.getByRole("heading", { name: orderNumber })).toBeVisible();
}

async function goOffline(context: BrowserContext, page: Page): Promise<void> {
  await context.setOffline(true);
  await expect(page.getByTestId("offline-banner")).toBeVisible();
}

async function goOnline(context: BrowserContext, page: Page): Promise<void> {
  await context.setOffline(false);
  await expect(page.getByTestId("offline-banner")).toHaveCount(0, {
    timeout: 20_000
  });
}

async function completeSteps(page: Page, from: number, to: number) {
  for (let step = from; step <= to; step += 1) {
    await page.getByRole("button", { name: `Mark step ${step} done` }).click();
    await expect(page.getByRole("region", { name: "Checklist" })).toContainText(
      `${step} of 5 steps done`
    );
  }
}

async function setOverride(page: Page, enabled: boolean, reason: string) {
  await page.goto("/admin/settings");
  const form = page.getByRole("form", { name: "Offline dispatch override" });
  await expect(form).toBeVisible();
  const label = enabled ? "On" : "Off";
  const current = await form.getByRole("status").first().innerText();
  if (current.includes(`: ${label}.`)) return;
  await form
    .getByLabel(/Reason for changing the offline dispatch override/)
    .fill(reason);
  await form
    .getByRole("button", {
      name: enabled
        ? "Turn on offline dispatch override"
        : "Turn off offline dispatch override"
    })
    .click();
  await expect(form.getByRole("status").first()).toContainText(`: ${label}.`);
}

async function noHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

// A step that cannot find its target fails in seconds, not at the test limit.
test.use({ actionTimeout: 20_000 });

test("2C-E01 to E10 offline cache, queue, dispatch lock, override, sync and review", async ({
  browser
}) => {
  test.setTimeout(480_000);
  const tag = `E2EO${randomUUID().slice(0, 5)}`;
  const owner = await asStaff(browser, "owner@example.com");
  let orderA = "";
  let orderB = "";
  let orderC = "";
  let orderD = "";

  await test.step("setup: the Owner makes four paid orders and the override is off", async () => {
    // Order creation is limited per user (10 an hour), so two accounts share it.
    orderA = await createPaidOrder(owner.page, `${tag}A`);
    orderB = await createPaidOrder(owner.page, `${tag}B`);
    const admin = await asStaff(browser, "admin@example.com");
    orderC = await createPaidOrder(admin.page, `${tag}C`);
    orderD = await createPaidOrder(admin.page, `${tag}D`);
    await admin.context.close();
    await setOverride(
      owner.page,
      false,
      "E2E start with the override off"
    ).catch(() => undefined);
  });

  const staff = await asStaff(browser, "staff@example.com");

  await test.step("2C-E01 offline: cached orders stay readable and checklist actions queue and replay in order (scenario 20)", async () => {
    const { context, page } = staff;
    await refreshed(page, orderA);
    await goOffline(context, page);
    await expect(page.getByTestId("offline-banner")).toContainText(
      "You are offline"
    );
    await openFromQueue(page, orderA);
    await expect(page.getByRole("region", { name: "Checklist" })).toContainText(
      "0 of 5 steps done"
    );
    await completeSteps(page, 1, 3);
    await expect(page.getByTestId("offline-pending")).toContainText(
      "3 offline actions are waiting to be sent"
    );
    const queued = Object.values(await queueOf(page)) as Array<{
      type: string;
      payload: { step: number };
    }>;
    expect(queued.map((item) => item.payload.step)).toEqual([1, 2, 3]);
    expect(queued.every((item) => item.type === "CHECKLIST_COMPLETE")).toBe(
      true
    );
    await goOnline(context, page);
    await expect(page.getByTestId("offline-pending")).toHaveCount(0, {
      timeout: 20_000
    });
    await page.reload();
    await expect(page.getByRole("region", { name: "Checklist" })).toContainText(
      "3 of 5 steps done"
    );
    expect(Object.keys(await queueOf(page))).toHaveLength(0);
    await expect(page.getByTestId("offline-report")).toHaveCount(0);
  });

  await test.step("2C-E02 no phone or email is kept on the device; the address is kept because staff hold order.address.read", async () => {
    const stored = JSON.stringify(await cacheOf(staff.page));
    expect(stored).toContain(orderA);
    expect(stored).not.toMatch(/923005550909|@example\.com/);
    // Every staff profile that reads orders also holds order.address.read, so
    // the address is kept; the unit tests cover the case without it.
    expect(stored).toContain("Shop 9, Mall Road");
    const ownerStored = JSON.stringify(await cacheOf(owner.page));
    expect(ownerStored).not.toMatch(/923005550909|@example\.com/);
  });

  await test.step("2C-E03 the 5th step offline shows the exact alert above a disabled Dispatch button (scenarios 21, 42)", async () => {
    const { context, page } = owner;
    await page.goto("/orders");
    await openFromQueue(page, orderB);
    await completeSteps(page, 1, 4);
    await refreshed(page, orderB);
    await openFromQueue(page, orderB);
    await goOffline(context, page);
    await page.getByRole("button", { name: "Mark step 5 done" }).click();
    const alert = page.getByTestId("offline-dispatch-alert");
    await expect(alert).toHaveText(ALERT);
    const button = page.getByRole("button", { name: "Dispatch order" });
    await expect(button).toBeDisabled();
    await expect(
      page.getByRole("form", { name: "Dispatch order" })
    ).toHaveCount(0);
    const alertBox = await alert.boundingBox();
    const buttonBox = await button.boundingBox();
    expect((alertBox?.y ?? 0) + (alertBox?.height ?? 0)).toBeLessThanOrEqual(
      (buttonBox?.y ?? 0) + 1
    );
    // Leaving and reopening the order keeps the lock (client-side, still offline).
    await page.getByRole("link", { name: "Orders", exact: true }).click();
    await openFromQueue(page, orderB);
    await expect(page.getByTestId("offline-dispatch-alert")).toHaveText(ALERT);
    await goOnline(context, page);
    await page.reload();
    await openFromQueue(page, orderB);
    await expect(page.getByRole("region", { name: "Checklist" })).toContainText(
      "5 of 5 steps done"
    );
    await expect(page.getByTestId("offline-override-banner")).toHaveCount(0);
  });

  await test.step("2C-E04 phone search and online-only actions are unavailable offline", async () => {
    const { context, page } = owner;
    await refreshed(page, orderC);
    await goOffline(context, page);
    await expect(page.getByLabel("Search by full phone number")).toHaveCount(0);
    await expect(
      page.getByTestId("offline-disabled-note").first()
    ).toContainText("not available offline");
    await openFromQueue(page, orderC);
    await expect(page.getByTestId("offline-banner")).toBeVisible();
    await goOnline(context, page);
  });

  await test.step("2C-E05 only the Owner changes the override; Admin does not see it; the warning is shown (scenario 22)", async () => {
    const admin = await asStaff(browser, "admin@example.com");
    await admin.page.goto("/admin/settings");
    await expect(
      admin.page.getByRole("heading", { name: "Settings" })
    ).toBeVisible();
    await expect(
      admin.page.getByRole("form", { name: "Offline dispatch override" })
    ).toHaveCount(0);
    await admin.context.close();

    await owner.page.goto("/admin/settings");
    const form = owner.page.getByRole("form", {
      name: "Offline dispatch override"
    });
    await expect(form.getByTestId("override-warning")).toContainText(
      "first to synchronise wins"
    );
    await expect(
      form.getByRole("button", { name: "Turn on offline dispatch override" })
    ).toBeDisabled();
    await setOverride(owner.page, true, "E2E internet outage drill");
  });

  await test.step("2C-E06 override on: staff still see the alert and cannot queue a dispatch (scenario 43)", async () => {
    const { context, page } = staff;
    await refreshed(page, orderB);
    await goOffline(context, page);
    await openFromQueue(page, orderB);
    await expect(page.getByTestId("offline-dispatch-alert")).toHaveText(ALERT);
    await expect(page.getByTestId("offline-override-banner")).toHaveCount(0);
    await expect(
      page.getByRole("form", { name: "Dispatch order" })
    ).toHaveCount(0);
    await goOnline(context, page);
  });

  await test.step("2C-E07 override on: the Owner queues a dispatch offline and it is applied at sync time (scenario 23)", async () => {
    const { context, page } = owner;
    await page.goto("/orders");
    await openFromQueue(page, orderC);
    await completeSteps(page, 1, 5);
    await refreshed(page, orderC);
    await goOffline(context, page);
    await expect(page.getByTestId("offline-override-banner")).toHaveText(
      OVERRIDE_BANNER
    );
    await openFromQueue(page, orderC);
    await expect(page.getByTestId("offline-dispatch-alert")).toHaveCount(0);
    const form = page.getByRole("form", { name: "Dispatch order" });
    const submit = form.getByRole("button", {
      name: "Queue dispatch (offline)"
    });
    await expect(submit).toBeDisabled();
    await form.getByLabel("Tracking number").fill(`TRK-${tag.slice(-5)}-C`);
    await expect(submit).toBeEnabled();
    await submit.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("saved on this device");
    await dialog.getByRole("button", { name: "Confirm dispatch" }).click();
    await expect(page.getByTestId("offline-dispatch-queued")).toBeVisible();
    const queued = Object.values(await queueOf(page)) as Array<{
      type: string;
    }>;
    expect(queued.map((item) => item.type)).toEqual(["DISPATCH"]);
    await goOnline(context, page);
    await expect(page.getByTestId("offline-pending")).toHaveCount(0, {
      timeout: 20_000
    });
    await page.reload();
    await expect(
      page.getByRole("region", { name: "Dispatch and delivery" })
    ).toContainText(`TRK-${tag.slice(-5)}-C`);
    await expect(page.getByTestId("offline-report")).toHaveCount(0);
  });

  await test.step("2C-E08 a rejected queued action is reported, then listed and reviewed under Admin & Health (scenario 24)", async () => {
    const { context, page } = staff;
    await refreshed(page, orderD);
    await goOffline(context, page);
    await openFromQueue(page, orderD);
    await page.getByRole("button", { name: "Mark step 1 done" }).click();
    await expect(page.getByTestId("offline-pending")).toBeVisible();

    // Meanwhile the Owner does step 1 online, so the queued step 1 is now stale.
    await owner.page.goto("/orders");
    await openFromQueue(owner.page, orderD);
    await owner.page.getByRole("button", { name: "Mark step 1 done" }).click();
    await expect(
      owner.page.getByRole("region", { name: "Checklist" })
    ).toContainText("1 of 5 steps done");

    await context.setOffline(false);
    const report = page.getByTestId("offline-report");
    await expect(report).toBeVisible({ timeout: 25_000 });
    await expect(report).toContainText(orderD);
    await expect(report).toContainText("already done");
    await report.getByRole("button", { name: "Dismiss" }).click();
    await expect(report).toHaveCount(0);

    await owner.page.goto("/admin/offline-conflicts");
    const row = owner.page
      .getByTestId("offline-conflict")
      .filter({ hasText: orderD });
    await expect(row).toBeVisible();
    await expect(row).toContainText("Checklist step done");
    await expect(row).toContainText("STEP_ALREADY_DONE");
    await owner.page.goto("/orders");
    await owner.page.getByTestId("view-flags").click();
    await expect(
      owner.page.getByTestId("attention-OFFLINE_CONFLICT")
    ).toBeVisible();
    await owner.page.goto("/admin/offline-conflicts");
    const review = row.getByRole("button", { name: "Mark as reviewed" });
    await review.focus();
    await owner.page.keyboard.press("Enter");
    await expect(row).toHaveCount(0);
    await owner.page
      .getByRole("button", { name: "Reviewed", exact: true })
      .click();
    await expect(
      owner.page.getByTestId("offline-conflict").filter({ hasText: orderD })
    ).toContainText("Reviewed by");
  });

  await test.step("2C-E09 sign-out wipes the cache and the queue", async () => {
    const { page } = staff;
    await refreshed(page, orderA);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/sign-in/);
    expect(Object.keys(await cacheOf(page))).toHaveLength(0);
    expect(Object.keys(await queueOf(page))).toHaveLength(0);
  });

  await test.step("2C-E10 narrow and medium screens: banners, alert and issues page do not scroll sideways (375, 768)", async () => {
    // The alert is the Owner view with the override off, so turn it off first.
    await setOverride(owner.page, false, "E2E before the responsive checks");
    for (const size of [
      { width: 375, height: 800 },
      { width: 768, height: 900 }
    ]) {
      const { context, page } = await asStaff(
        browser,
        "owner@example.com",
        size
      );
      await refreshed(page, orderB);
      await goOffline(context, page);
      await noHorizontalScroll(page);
      await openFromQueue(page, orderB);
      await expect(page.getByTestId("offline-dispatch-alert")).toBeVisible();
      await noHorizontalScroll(page);
      await goOnline(context, page);
      await page.goto("/admin/offline-conflicts");
      await expect(
        page.getByRole("heading", { name: "Offline sync issues" })
      ).toBeVisible();
      await noHorizontalScroll(page);
      await context.close();
    }
  });

  await setOverride(owner.page, false, "E2E end: override back off");
  await owner.context.close();
  await staff.context.close();
});
