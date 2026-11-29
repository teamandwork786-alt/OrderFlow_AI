import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";

const demoPassword = process.env.MOCK_OIDC_DEMO_PASSWORD;
const LABEL =
  "Manual refund application tracking. No payment is issued by OrderFlow.";
const PAID_OUTSIDE = "Recorded as paid outside OrderFlow";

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

async function openOrder(page: Page, orderNumber: string, view?: string) {
  await page.goto("/orders");
  if (view) {
    await page.getByRole("button", { name: view, exact: true }).click();
  }
  await page
    .getByLabel("Search by order number or customer name")
    .fill(orderNumber);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByTestId("queue-row").filter({ hasText: orderNumber }).click();
  await expect(page.getByRole("heading", { name: orderNumber })).toBeVisible();
}

async function noHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.use({ actionTimeout: 20_000 });

test("5A-E01 to E08 staff record, Owner reviews, approves, records paid outside, declines; nothing changes the order; customers see nothing", async ({
  browser
}) => {
  test.setTimeout(420_000);
  const tag = `E2ER${randomUUID().slice(0, 5)}`;
  const tracking = `TRK-${randomUUID().slice(0, 8)}`;
  let orderNumber = "";

  const customerContext = await browser.newContext();
  const customer = await customerContext.newPage();

  await test.step("5A-E01 set up: a customer's paid order is packed, dispatched and delivered", async () => {
    await customer.goto("/shop");
    await customer
      .getByRole("article")
      .first()
      .getByRole("button", { name: /Add to bag/ })
      .click();
    await customer.goto("/checkout");
    await customer.getByRole("link", { name: "Sign in with Email" }).click();
    await customer.getByLabel("Email").fill("customer-b@example.com");
    await customer.getByLabel("Password").fill(demoPassword ?? "");
    await customer.getByRole("button", { name: "Sign in" }).click();
    await customer.getByLabel("Full name").fill(`${tag} Customer`);
    await customer.getByLabel("Phone").fill("+923001230055");
    await customer.getByLabel("Email").fill("bilal@example.com");
    await customer
      .getByLabel("Delivery address")
      .fill("House 30, Street 8, Gulberg, Lahore");
    await customer.getByRole("button", { name: "Place order" }).click();
    await expect(customer).toHaveURL(/\/my-orders\/OF-[0-9]{6,}$/);
    orderNumber = customer.url().split("/").pop() ?? "";
    await customer.getByRole("link", { name: "Pay now" }).click();
    await customer
      .getByRole("button", { name: "Simulate successful payment" })
      .click();
    await expect(customer.getByText("Payment received")).toBeVisible();

    const full = await asStaff(browser, "staff@example.com");
    await openOrder(full.page, orderNumber);
    // Before dispatch there is nothing to apply for.
    await expect(
      full.page.getByRole("region", { name: "Refund applications" })
    ).toHaveCount(0);
    for (let step = 1; step <= 5; step += 1) {
      await full.page
        .getByRole("button", { name: `Mark step ${step} done` })
        .click();
      await expect(
        full.page.getByRole("region", { name: "Checklist" })
      ).toContainText(`${step} of 5 steps done`);
    }
    await full.context.close();

    const owner = await asStaff(browser, "owner@example.com");
    await openOrder(owner.page, orderNumber);
    const form = owner.page.getByRole("form", { name: "Dispatch order" });
    await form.getByLabel("Tracking number").fill(tracking);
    await form.getByRole("button", { name: "Dispatch order" }).click();
    await owner.page.getByRole("button", { name: "Confirm dispatch" }).click();
    await expect(
      owner.page.getByRole("region", { name: "Dispatch and delivery" })
    ).toContainText(tracking);
    await owner.context.close();
  });

  const staff = await asStaff(browser, "staff@example.com");
  const ownerSession = await asStaff(browser, "owner@example.com");

  await test.step("5A-E02 staff record an application from the order: lines, a quantity cap, a required reason; the order stays Dispatched", async () => {
    const page = staff.page;
    await openOrder(page, orderNumber, "Dispatched");
    const section = page.getByRole("region", { name: "Refund applications" });
    await expect(section.getByTestId("refund-label")).toHaveText(LABEL);
    const form = section.getByRole("form", {
      name: `Refund application for ${orderNumber}`
    });
    const record = form.getByRole("button", {
      name: "Record refund application"
    });
    await expect(record).toBeDisabled();
    const quantity = form.getByRole("spinbutton").first();
    await quantity.fill("5");
    await expect(form).toContainText("A quantity is above what was ordered.");
    await expect(record).toBeDisabled();
    await quantity.fill("1");
    await expect(record).toBeDisabled();
    await form
      .getByLabel("Reason (required)")
      .fill("Item arrived with a crack");
    await form.getByLabel("Note (optional)").fill("Customer sent photos");
    await expect(record).toBeEnabled();
    await record.click();
    await expect(page.getByTestId("refund-recorded")).toContainText("RF-");
    await expect(section.getByTestId("order-refund")).toHaveCount(1);
    await expect(section.getByTestId("order-refund")).toContainText(
      "Submitted"
    );
    // One open application per order: the form is gone.
    await expect(form).toHaveCount(0);
    await expect(section).toContainText("is still open");
    // The order did not change.
    await expect(page.getByText("Dispatched").first()).toBeVisible();
    await expect(page.getByRole("region", { name: "Timeline" })).toContainText(
      "Refund application submitted"
    );
  });

  await test.step("5A-E03 the Refund Applications screen: fixed label, the application, no review buttons for staff", async () => {
    const page = staff.page;
    await page
      .getByRole("navigation", { name: "Workspace" })
      .getByRole("link", { name: "Refund Applications" })
      .click();
    await expect(page).toHaveURL(/\/refunds$/);
    await expect(page.getByTestId("refund-label")).toHaveText(LABEL);
    const card = page
      .getByTestId("refund-application")
      .filter({ hasText: orderNumber });
    await expect(card).toContainText("Submitted");
    await expect(card).toContainText("Item arrived with a crack");
    await expect(card).toContainText("Customer sent photos");
    await expect(card.getByRole("button")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("Refunded");
  });

  await test.step("5A-E04 Owner reviews: start review, approve with typed amounts, keyboard use", async () => {
    const page = ownerSession.page;
    await page.goto("/refunds");
    await expect(page.getByTestId("refund-label")).toHaveText(LABEL);
    const card = page
      .getByTestId("refund-application")
      .filter({ hasText: orderNumber });
    await card.getByRole("button", { name: "Start review" }).click();
    await expect(card).toContainText("Under review");
    // Keyboard: focus the Approve button and open its form with Enter.
    const approve = card.getByRole("button", { name: "Approve manually" });
    await approve.focus();
    await page.keyboard.press("Enter");
    const form = card.getByRole("form", { name: /^Approve RF-/ });
    await expect(form).toBeVisible();
    await expect(form).toContainText("OrderFlow issues no payment");
    const amount = form.getByLabel(/Approved amount in PKR/);
    await amount.fill("12abc");
    await expect(form).toContainText("Use digits with at most two decimals");
    await expect(
      form.getByRole("button", { name: "Approve manually" })
    ).toBeDisabled();
    await amount.fill("1");
    await form.getByLabel(/Note \(optional\)/).fill("Agreed by phone");
    await form.getByRole("button", { name: "Approve manually" }).click();
    await expect(card).toContainText("Approved manually");
    await expect(card).toContainText("Agreed by phone");
    await expect(card).toContainText("PKR 1.00");
    await expect(card.getByTestId("paid-outside-record")).toHaveCount(0);
  });

  await test.step("5A-E05 Owner records it as paid outside OrderFlow: bad references and amounts are refused, once only, the label shows, the status stays", async () => {
    const page = ownerSession.page;
    const card = page
      .getByTestId("refund-application")
      .filter({ hasText: orderNumber });
    await card
      .getByRole("button", { name: "Record as paid outside OrderFlow" })
      .click();
    const form = card.getByRole("form", { name: /as paid outside OrderFlow$/ });
    const submit = form.getByRole("button", {
      name: "Record as paid outside OrderFlow"
    });
    await expect(submit).toBeDisabled();
    await form.getByLabel(/Reference/).fill("Visa 4111 1111 1111 1111");
    await form.getByLabel(/Amount paid/).fill("1");
    await expect(form).toContainText("Do not enter a card or account number.");
    await expect(submit).toBeDisabled();
    await form.getByLabel(/Reference/).fill("Cash given at the shop");
    await form.getByLabel(/Amount paid/).fill("999999");
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(form.getByRole("alert")).toContainText("not allowed");
    await form.getByLabel(/Amount paid/).fill("1");
    await submit.click();
    const record = card.getByTestId("paid-outside-record");
    await expect(record).toContainText(PAID_OUTSIDE);
    await expect(record).toContainText("Cash given at the shop");
    await expect(card).toContainText("Approved manually");
    await expect(
      card.getByRole("button", { name: "Record as paid outside OrderFlow" })
    ).toHaveCount(0);
    await expect(
      card.getByRole("button", { name: "Close application" })
    ).toBeVisible();
  });

  await test.step("5A-E06 the order did not change; the timeline lists the refund events without amounts", async () => {
    const page = ownerSession.page;
    await openOrder(page, orderNumber, "Dispatched");
    await expect(
      page.getByRole("region", { name: "Dispatch and delivery" })
    ).toContainText("Dispatched");
    const timeline = page.getByRole("region", { name: "Timeline" });
    await expect(timeline).toContainText("Refund application submitted");
    await expect(timeline).toContainText("Refund application under review");
    await expect(timeline).toContainText(
      "Refund application approved manually"
    );
    await expect(timeline).toContainText(PAID_OUTSIDE);
    await expect(timeline).not.toContainText("PKR");
    const section = page.getByRole("region", { name: "Refund applications" });
    await expect(section.getByTestId("order-refund")).toContainText(
      PAID_OUTSIDE
    );
    await expect(page.locator("body")).not.toContainText("Refunded");
  });

  await test.step("5A-E07 close it, then a second application is declined with a note; both are in Declined and closed", async () => {
    const page = ownerSession.page;
    await page.goto("/refunds");
    const card = page
      .getByTestId("refund-application")
      .filter({ hasText: orderNumber });
    await card.getByRole("button", { name: "Close application" }).click();
    await expect(
      page.getByTestId("refund-application").filter({ hasText: orderNumber })
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Declined and closed" }).click();
    const closed = page
      .getByTestId("refund-application")
      .filter({ hasText: orderNumber });
    await expect(closed).toContainText("Closed");
    await expect(closed.getByTestId("paid-outside-record")).toContainText(
      PAID_OUTSIDE
    );

    // The order has no open application any more: staff record another.
    const staffPage = staff.page;
    await openOrder(staffPage, orderNumber, "Dispatched");
    const form = staffPage.getByRole("form", {
      name: `Refund application for ${orderNumber}`
    });
    await form.getByRole("spinbutton").first().fill("1");
    await form.getByLabel("Reason (required)").fill(`Second claim ${tag}`);
    await form
      .getByRole("button", { name: "Record refund application" })
      .click();
    await expect(staffPage.getByTestId("refund-recorded")).toBeVisible();

    await page.getByRole("button", { name: "Open", exact: true }).click();
    const second = page
      .getByTestId("refund-application")
      .filter({ hasText: `Second claim ${tag}` });
    await second.getByRole("button", { name: "Decline", exact: true }).click();
    const decline = second.getByRole("form", { name: /^Decline RF-/ });
    const send = decline.getByRole("button", { name: "Decline application" });
    await expect(send).toBeDisabled();
    await decline.getByLabel("Note (required)").fill("No damage in the photos");
    await send.click();
    await expect(second).toHaveCount(0);
    await page.getByRole("button", { name: "Declined and closed" }).click();
    const declined = page
      .getByTestId("refund-application")
      .filter({ hasText: `Second claim ${tag}` });
    await expect(declined).toContainText("Declined");
    await expect(declined).toContainText("No damage in the photos");
    await expect(
      declined.getByRole("button", { name: "Close application" })
    ).toBeVisible();
  });

  await test.step("5A-E08 customers never see refunds; screens fit 375, 768 and 1280 px", async () => {
    await customer.goto(`/my-orders/${orderNumber}`);
    await expect(
      customer
        .getByText("Delivered")
        .first()
        .or(customer.getByText("On its way").first())
    ).toBeVisible();
    await expect(customer.locator("body")).not.toContainText(/refund/i);
    await customer.goto("/refunds");
    await expect(customer).not.toHaveURL(/\/refunds$/);

    for (const size of [
      { width: 375, height: 800 },
      { width: 768, height: 900 },
      { width: 1280, height: 900 }
    ]) {
      const page = ownerSession.page;
      await page.setViewportSize(size);
      await page.goto("/refunds");
      await expect(page.getByTestId("refund-label")).toBeVisible();
      await page.getByRole("button", { name: "All", exact: true }).click();
      await expect(
        page.getByTestId("refund-application").first()
      ).toBeVisible();
      await noHorizontalScroll(page);
      await openOrder(page, orderNumber, "Dispatched");
      await expect(
        page.getByRole("region", { name: "Refund applications" })
      ).toBeVisible();
      await noHorizontalScroll(page);
    }
  });

  await customerContext.close();
  await staff.context.close();
  await ownerSession.context.close();
});
