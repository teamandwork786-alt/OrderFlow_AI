import { randomUUID } from "node:crypto";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page
} from "@playwright/test";

/**
 * Sign-in as people use it: every staff profile, wrong credentials, a closed
 * browser and a fresh one, a lost or expired sign-in, two tabs, and the
 * picker -> inspector -> dispatch handoff. Scenario ids SIGNIN-Exx.
 */
const apiBaseUrl = process.env.VITE_API_BASE_URL ?? "http://localhost:3000";
const issuerUrl = process.env.OIDC_ISSUER_URL ?? "http://localhost:4000";
const demoPassword = process.env.MOCK_OIDC_DEMO_PASSWORD ?? "";

const STAFF = [
  { email: "owner@example.com", role: "owner", tab: "to_pick", mine: false },
  { email: "admin@example.com", role: "admin", tab: "to_pick", mine: false },
  {
    email: "picker@example.com",
    role: "staff_picker_packer",
    tab: "to_pick",
    mine: true
  },
  {
    email: "inspector@example.com",
    role: "staff_inspector",
    tab: "picked",
    mine: true
  },
  { email: "staff@example.com", role: "staff_full", tab: "to_pick", mine: true }
] as const;

test.beforeAll(() => {
  if (!demoPassword)
    throw new Error("MOCK_OIDC_DEMO_PASSWORD is required for browser tests");
});

async function openStaffSignIn(page: Page): Promise<void> {
  await page.goto("/admin/sign-in");
  await page.getByRole("link", { name: "Sign in to Operations" }).click();
  await expect(page.locator("#email")).toBeVisible();
}

async function submitLogin(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function signInStaff(page: Page, email: string): Promise<void> {
  await openStaffSignIn(page);
  await submitLogin(page, email, demoPassword);
  await expect(page).toHaveURL(/\/orders$/);
}

async function freshStaff(browser: Browser, email: string) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 }
  });
  const page = await context.newPage();
  await signInStaff(page, email);
  return { context, page };
}

async function me(context: BrowserContext) {
  return context.request.get(`${apiBaseUrl}/api/v1/me`);
}

test("SIGNIN-E01 each staff profile signs in, /me has its role, Orders opens on its own work list; after closing the browser a fresh one signs in again", async ({
  browser
}) => {
  test.setTimeout(180_000);
  for (const account of STAFF) {
    for (const round of ["first browser", "fresh browser"]) {
      await test.step(`${account.role}: ${round}`, async () => {
        const { context, page } = await freshStaff(browser, account.email);
        const profile = await me(context);
        expect(profile.status()).toBe(200);
        expect((await profile.json()).roles).toEqual([account.role]);
        await expect(
          page.getByRole("heading", { name: "Orders", exact: true })
        ).toBeVisible();
        const tab = page.getByTestId(`view-${account.tab}`);
        await expect(tab).toHaveAttribute("aria-pressed", "true");
        if (account.mine) {
          await expect(tab).toHaveAttribute("data-mine", "true");
          await expect(tab).toContainText("Your work");
        } else {
          await expect(page.locator('[data-mine="true"]')).toHaveCount(0);
        }
        // Closing the browser ends this cookie jar; the next round starts clean.
        await context.close();
      });
    }
  }

  await test.step("sign out, then sign in again in the same browser", async () => {
    const { context, page } = await freshStaff(browser, "owner@example.com");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    expect((await me(context)).status()).toBe(401);
    await signInStaff(page, "owner@example.com");
    expect((await me(context)).status()).toBe(200);
    await context.close();
  });
});

test("SIGNIN-E02 a wrong password, an unknown account and a customer in the staff portal get no workspace", async ({
  page,
  context
}) => {
  for (const [email, password] of [
    ["owner@example.com", `${demoPassword}-wrong`],
    ["nobody@example.com", demoPassword]
  ] as const) {
    await openStaffSignIn(page);
    await submitLogin(page, email, password);
    await expect(page.getByRole("alert")).toHaveText("Sign-in failed.");
    await expect(page.locator("#email")).toBeVisible();
    expect((await me(context)).status()).toBe(401);
  }

  await openStaffSignIn(page);
  await submitLogin(page, "customer-a@example.com", demoPassword);
  await expect(page).toHaveURL(/\/no-access$/);
  const profile = await me(context);
  expect((await profile.json()).roles).toEqual(["customer"]);
  const orders = await context.request.get(`${apiBaseUrl}/api/v1/orders`);
  expect(orders.status()).toBe(403);
});

test("SIGNIN-E03 a customer creates an account, closes the browser, and signs in again with the same credentials", async ({
  browser
}) => {
  const name = `Resilient customer ${randomUUID().slice(0, 8)}`;
  const email = `signin-e03-${randomUUID()}@example.com`;
  const password = `Chosen-${randomUUID()}`;

  const first = await browser.newContext();
  const page = await first.newPage();
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Create a Customer Account" }).click();
  await page.getByLabel("Full Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.locator("#new-password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/shop$/);
  const created = await (await me(first)).json();
  expect(created).toMatchObject({ roles: ["customer"], name });
  await first.close();

  const second = await browser.newContext();
  const again = await second.newPage();
  await again.goto("/sign-in");
  await again.getByRole("link", { name: "Sign in with Email" }).click();
  await submitLogin(again, email, password);
  await expect(again).toHaveURL(/\/shop$/);
  const back = await (await me(second)).json();
  // The same OrderFlow account, so My orders keeps its history.
  expect(back.id).toBe(created.id);
  await second.close();
});

test("SIGNIN-E04 a sign-in whose state was lost comes back to the sign-in page with a message and a reference; signing in again works", async ({
  page,
  context
}) => {
  await openStaffSignIn(page);
  await context.clearCookies({ name: /_state_/ });
  await submitLogin(page, "owner@example.com", demoPassword);
  await expect(page).toHaveURL(/\/admin\/sign-in\?sign_in_error=/);
  const notice = page.getByTestId("sign-in-error");
  await expect(notice).toContainText("Please sign in again");
  await expect(notice).toContainText(/Reference: [0-9a-f-]{36}/);
  expect((await me(context)).status()).toBe(401);

  await page.getByRole("link", { name: "Sign in to Operations" }).click();
  await submitLogin(page, "owner@example.com", demoPassword);
  await expect(page).toHaveURL(/\/orders$/);
});

test("SIGNIN-E05 an expired or unknown sign-in page explains itself and links back, without a server error", async ({
  page
}) => {
  const response = await page.goto(
    `${issuerUrl}/interaction/expiredexpiredexpired1`
  );
  expect(response?.status()).toBe(400);
  await expect(
    page.getByRole("heading", { name: "This sign-in page has expired" })
  ).toBeVisible();
  await expect(page.getByText(/Reference: [0-9a-f-]{36}/)).toBeVisible();
  const back = page.getByRole("link", { name: "Back to OrderFlow" });
  const webOrigin = new URL(process.env.E2E_BASE_URL ?? "http://localhost:5173")
    .origin;
  expect(new URL((await back.getAttribute("href")) ?? "").origin).toBe(
    webOrigin
  );
  await back.click();
  expect(new URL(page.url()).origin).toBe(webOrigin);
});

test("SIGNIN-E06 two sign-in tabs in one browser both complete", async ({
  context
}) => {
  const first = await context.newPage();
  const second = await context.newPage();
  await openStaffSignIn(first);
  await openStaffSignIn(second);
  await submitLogin(first, "picker@example.com", demoPassword);
  await expect(first).toHaveURL(/\/orders$/);
  await submitLogin(second, "inspector@example.com", demoPassword);
  await expect(second).toHaveURL(/\/orders$/);
  // The later sign-in owns the browser's session now.
  expect((await (await me(context)).json()).roles).toEqual(["staff_inspector"]);
});

test("SIGNIN-E07 handoff: the picker's steps move the order from To Pick to the inspector's Picked list, the inspector's to Inspected, and dispatch to Dispatched", async ({
  browser
}) => {
  test.setTimeout(240_000);
  const tag = `E2EH${randomUUID().slice(0, 5)}`;
  const owner = await freshStaff(browser, "owner@example.com");
  let orderNumber = "";

  const listsHolding = async (context: BrowserContext) => {
    const found: string[] = [];
    for (const view of ["to_pick", "picked", "inspected", "dispatched"]) {
      const response = await context.request.get(
        `${apiBaseUrl}/api/v1/orders`,
        { params: { view, q: orderNumber } }
      );
      expect(response.status()).toBe(200);
      const body = (await response.json()) as {
        items: Array<{ order_number: string }>;
      };
      if (body.items.some((row) => row.order_number === orderNumber))
        found.push(view);
    }
    return found;
  };
  const openOrder = async (page: Page) => {
    await page
      .getByLabel("Search by order number or customer name")
      .fill(orderNumber);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page
      .getByTestId("queue-row")
      .filter({ hasText: orderNumber })
      .first()
      .click();
  };
  const mark = async (page: Page, step: number) => {
    await page.getByRole("button", { name: `Mark step ${step} done` }).click();
    await expect(page.getByRole("region", { name: "Checklist" })).toContainText(
      `${step} of 5 steps done`
    );
  };

  await test.step("Owner records a paid manual order: it is in To Pick only", async () => {
    const page = owner.page;
    await page.getByRole("link", { name: "New manual order" }).click();
    const form = page.getByRole("form", { name: "New manual order" });
    await form.getByLabel("Customer name").fill(`${tag} Handoff`);
    await form.getByLabel("Phone").fill("+923005550707");
    await form.getByLabel("Delivery address").fill("Shop 7, Mall Road, Lahore");
    await form.getByLabel("Product 1").selectOption({ index: 1 });
    await form.getByRole("button", { name: "Create order" }).click();
    const done = page
      .getByRole("status")
      .filter({ hasText: "waiting for payment" });
    await expect(done).toBeVisible();
    orderNumber = ((await done.innerText()).match(/OF-\d{6,}/) ?? [""])[0];
    await page.getByRole("link", { name: `Open ${orderNumber}` }).click();
    const confirm = page.getByRole("form", { name: "Confirm payment" });
    await confirm.getByLabel("Reference").fill("CASH-E2E-HANDOFF");
    await confirm.getByRole("button", { name: "Confirm payment" }).click();
    await expect(confirm).toHaveCount(0);
    expect(await listsHolding(owner.context)).toEqual(["to_pick"]);
  });

  await test.step("Picker does steps 1 and 2 only; the order leaves To Pick and joins Picked", async () => {
    const picker = await freshStaff(browser, "picker@example.com");
    expect(await listsHolding(picker.context)).toEqual(["to_pick"]);
    await openOrder(picker.page);
    await mark(picker.page, 1);
    await mark(picker.page, 2);
    await expect(
      picker.page.getByRole("button", { name: "Mark step 3 done" })
    ).toHaveCount(0);
    expect(await listsHolding(picker.context)).toEqual(["picked"]);
    await picker.context.close();
  });

  await test.step("Inspector opens on Picked, finds it there, does steps 3 to 5; it moves to Inspected", async () => {
    const inspector = await freshStaff(browser, "inspector@example.com");
    await expect(inspector.page.getByTestId("view-picked")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(await listsHolding(inspector.context)).toEqual(["picked"]);
    await openOrder(inspector.page);
    await expect(
      inspector.page.getByTestId("queue-row").filter({ hasText: orderNumber })
    ).toHaveAttribute("data-stage", "picked");
    await expect(
      inspector.page.getByRole("button", { name: "Undo step 2" })
    ).toHaveCount(0);
    for (const step of [3, 4, 5]) await mark(inspector.page, step);
    expect(await listsHolding(inspector.context)).toEqual(["inspected"]);
    await inspector.context.close();
  });

  await test.step("Owner dispatches it from Inspected; it moves to Dispatched", async () => {
    const page = owner.page;
    await page.goto("/orders?view=inspected");
    await openOrder(page);
    const form = page.getByRole("form", { name: "Dispatch order" });
    await form.getByLabel("Tracking number").fill(`HND-${tag.slice(4)}X`);
    await form.getByLabel(/Courier/).fill("TCS");
    await form.getByRole("button", { name: "Dispatch order" }).click();
    await page.getByRole("button", { name: "Confirm dispatch" }).click();
    await expect(form).toHaveCount(0);
    expect(await listsHolding(owner.context)).toEqual(["dispatched"]);
  });
  await owner.context.close();
});
