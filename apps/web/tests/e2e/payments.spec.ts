import { createHmac, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const apiBaseUrl = process.env.VITE_API_BASE_URL ?? "http://localhost:3000";
const demoPassword = process.env.MOCK_OIDC_DEMO_PASSWORD;
const webhookSecret = process.env.PAYMENT_WEBHOOK_SECRET;

async function signInCustomer(page: Page, email: string): Promise<void> {
  if (!demoPassword)
    throw new Error("MOCK_OIDC_DEMO_PASSWORD is required for browser tests");
  await page.getByRole("link", { name: "Sign in with Email" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(demoPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
}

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

async function searchQueue(page: Page, text: string): Promise<void> {
  await page.getByLabel("Search by order number or customer name").fill(text);
  await page.getByRole("button", { name: "Search", exact: true }).click();
}

async function noHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("1F-E01 to E06 customer pays, staff see it, Owner confirms and reviews", async ({
  page,
  browser
}) => {
  if (!webhookSecret) throw new Error("PAYMENT_WEBHOOK_SECRET is required");
  const tag = `E2EP${randomUUID().slice(0, 5)}`;
  let paidNumber = "";
  let manualNumber = "";

  await test.step("1F-E01 a customer places an order, pays on the demo page and sees it paid", async () => {
    await page.goto("/shop");
    await page
      .getByRole("article")
      .first()
      .getByRole("button", { name: /Add to bag/ })
      .click();
    await page.goto("/checkout");
    await signInCustomer(page, "customer-a@example.com");
    await expect(page).toHaveURL(/\/checkout$/);
    await page.getByLabel("Full name").fill(`${tag} Customer`);
    await page.getByLabel("Phone").fill("+923001230001");
    await page.getByLabel("Email").fill("amna@example.com");
    await page
      .getByLabel("Delivery address")
      .fill("House 12, Street 4, Gulberg, Lahore");
    await page.getByRole("button", { name: "Place order" }).click();
    await expect(page).toHaveURL(/\/my-orders\/OF-[0-9]{6,}$/);
    paidNumber = page.url().split("/").pop() ?? "";
    await expect(page.getByText("Awaiting payment")).toBeVisible();
    await page.getByRole("link", { name: "Pay now" }).click();
    await expect(page).toHaveURL(new RegExp(`/pay/${paidNumber}$`));
    await expect(page.getByTestId("demo-banner")).toContainText("Demo payment");
    await expect(page.getByText(/Amount due:/)).toContainText("PKR");
    await page
      .getByRole("button", { name: "Simulate successful payment" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/my-orders/${paidNumber}$`));
    await expect(page.getByText("Payment received")).toBeVisible();
    await expect(page.getByRole("link", { name: "Pay now" })).toHaveCount(0);
  });

  await test.step("1F-E02 the paid order joins the staff queue as Verified by gateway; Owner sees the payment event", async () => {
    const owner = await browser.newContext();
    const ownerPage = await owner.newPage();
    await signInStaff(ownerPage, "owner@example.com");
    await searchQueue(ownerPage, paidNumber);
    const row = ownerPage
      .getByTestId("queue-row")
      .filter({ hasText: paidNumber });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Verified: Gateway");
    await row.click();
    const payment = ownerPage.getByRole("region", { name: "Payment" });
    await expect(payment).toContainText("Gateway");
    await expect(
      payment.getByRole("heading", { name: "Payment events" })
    ).toBeVisible();
    await expect(payment.getByText("Applied")).toBeVisible();
    await owner.close();
  });

  await test.step("1F-E03 staff see the method but no payment events or confirm form", async () => {
    const context = await browser.newContext();
    const staff = await context.newPage();
    await signInStaff(staff, "staff@example.com");
    await searchQueue(staff, paidNumber);
    const row = staff.getByTestId("queue-row").filter({ hasText: paidNumber });
    await expect(row).toContainText("Verified: Gateway");
    await row.click();
    const payment = staff.getByRole("region", { name: "Payment" });
    await expect(payment).toContainText("Gateway");
    await expect(
      payment.getByRole("heading", { name: "Payment events" })
    ).toHaveCount(0);
    await expect(
      staff.getByRole("form", { name: "Confirm payment" })
    ).toHaveCount(0);
    await context.close();
  });

  const owner = await browser.newContext();
  const ownerPage = await owner.newPage();
  await signInStaff(ownerPage, "owner@example.com");

  await test.step("1F-E04 Owner confirms a manual payment: card numbers are refused, a receipt reference works", async () => {
    await ownerPage.getByRole("link", { name: "New manual order" }).click();
    const form = ownerPage.getByRole("form", { name: "New manual order" });
    await form.getByLabel("Customer name").fill(`${tag} Walk-in`);
    await form.getByLabel("Phone").fill("+923005550303");
    await form
      .getByLabel("Delivery address")
      .fill("Shop 3, Main Bazaar, Lahore");
    await form.getByLabel("Product 1").selectOption({ index: 1 });
    await form.getByRole("button", { name: "Create order" }).click();
    const done = ownerPage
      .getByRole("status")
      .filter({ hasText: "waiting for payment" });
    await expect(done).toBeVisible();
    manualNumber = ((await done.innerText()).match(/OF-\d{6,}/) ?? [""])[0];
    await ownerPage.getByRole("link", { name: `Open ${manualNumber}` }).click();

    const confirm = ownerPage.getByRole("form", { name: "Confirm payment" });
    await confirm.getByLabel("Payment method").selectOption("RAAST");
    await confirm.getByLabel("Reference").fill("4111 1111 1111 1111");
    await confirm.getByRole("button", { name: "Confirm payment" }).click();
    await expect(ownerPage.getByRole("alert")).toContainText(
      "not a card number"
    );
    await expect(
      ownerPage.getByRole("form", { name: "Confirm payment" })
    ).toBeVisible();

    await confirm.getByLabel("Reference").fill("RAAST-E2E-1");
    // Keyboard: Enter in the field submits the form.
    await confirm.getByLabel("Reference").press("Enter");
    await expect(
      ownerPage.getByRole("form", { name: "Confirm payment" })
    ).toHaveCount(0);
    const payment = ownerPage.getByRole("region", { name: "Payment" });
    await expect(payment).toContainText("Raast");
    await expect(payment).toContainText("RAAST-E2E-1");
    await expect(ownerPage.getByText("Verified").first()).toBeVisible();
  });

  await test.step("1F-E05 a second payment for a paid order is a payment issue until the Owner reviews it", async () => {
    const raw = JSON.stringify({
      event_id: `e2e_${randomUUID()}`,
      order_number: manualNumber,
      amount: "1.00",
      currency: "PKR"
    });
    const signature = `sha256=${createHmac("sha256", webhookSecret)
      .update(raw)
      .digest("hex")}`;
    const response = await ownerPage.request.post(
      `${apiBaseUrl}/api/v1/webhooks/payments`,
      {
        headers: {
          "Content-Type": "application/json",
          "X-Signature": signature
        },
        data: raw
      }
    );
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({
      status: "REJECTED",
      reason: "ORDER_NOT_PAYABLE"
    });
    await ownerPage.reload();
    await expect(ownerPage.getByText("Payment issue").first()).toBeVisible();
    const payment = ownerPage.getByRole("region", { name: "Payment" });
    await expect(payment).toContainText("Rejected");
    await expect(payment).toContainText("cancelled or already paid");
    await payment.getByRole("button", { name: "Mark as reviewed" }).click();
    await expect(payment.getByText(/Reviewed /)).toBeVisible();
    await expect(ownerPage.getByText("Payment issue")).toHaveCount(0);
  });

  await test.step("1F-E06 the pay page and the confirm form fit a 375 px screen", async () => {
    await owner.close();
    const narrow = await browser.newContext({
      viewport: { width: 375, height: 800 }
    });
    const small = await narrow.newPage();
    await small.goto("/shop");
    await small
      .getByRole("article")
      .first()
      .getByRole("button", { name: /Add to bag/ })
      .click();
    await small.goto("/checkout");
    await signInCustomer(small, "customer-b@example.com");
    await small.getByLabel("Full name").fill(`${tag} Narrow`);
    await small.getByLabel("Phone").fill("+923001230002");
    await small.getByLabel("Email").fill("bilal@example.com");
    await small
      .getByLabel("Delivery address")
      .fill("Flat 2, Block C, Clifton, Karachi");
    await small.getByRole("button", { name: "Place order" }).click();
    await expect(small).toHaveURL(/\/my-orders\/OF-[0-9]{6,}$/);
    await small.getByRole("link", { name: "Pay now" }).click();
    await expect(
      small.getByRole("button", { name: "Simulate successful payment" })
    ).toBeVisible();
    await noHorizontalScroll(small);
    await narrow.close();

    const staffContext = await browser.newContext({
      viewport: { width: 375, height: 800 }
    });
    const staff = await staffContext.newPage();
    await signInStaff(staff, "owner@example.com");
    await searchQueue(staff, manualNumber);
    await staff
      .getByTestId("queue-row")
      .filter({ hasText: manualNumber })
      .click();
    await expect(staff.getByRole("region", { name: "Payment" })).toBeVisible();
    await noHorizontalScroll(staff);
    await staffContext.close();
  });
});
