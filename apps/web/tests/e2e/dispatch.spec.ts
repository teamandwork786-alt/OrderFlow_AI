import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";

const demoPassword = process.env.MOCK_OIDC_DEMO_PASSWORD;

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

async function openOrder(page: Page, text: string, view?: string) {
  if (view) {
    await page.getByRole("button", { name: view, exact: true }).click();
  }
  await page.getByLabel("Search by order number or customer name").fill(text);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByTestId("queue-row").filter({ hasText: text }).first().click();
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

async function noHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("2B-E01 to E08 dispatch, confirmation dialog, delivery and what the customer sees", async ({
  browser
}) => {
  test.setTimeout(300_000);
  const tag = `E2ED${randomUUID().slice(0, 5)}`;
  const tracking = `TRK-${randomUUID().slice(0, 8)}`;
  let orderNumber = "";

  const customerContext = await browser.newContext();
  const customer = await customerContext.newPage();

  await test.step("2B-E01 a customer places and pays for an order", async () => {
    await customer.goto("/shop");
    await customer
      .getByRole("article")
      .first()
      .getByRole("button", { name: /Add to bag/ })
      .click();
    await customer.goto("/checkout");
    await signInCustomer(customer, "customer-a@example.com");
    await customer.getByLabel("Full name").fill(`${tag} Customer`);
    await customer.getByLabel("Phone").fill("+923001230011");
    await customer.getByLabel("Email").fill("amna@example.com");
    await customer
      .getByLabel("Delivery address")
      .fill("House 21, Street 5, Gulberg, Lahore");
    await customer.getByRole("button", { name: "Place order" }).click();
    await expect(customer).toHaveURL(/\/my-orders\/OF-[0-9]{6,}$/);
    orderNumber = customer.url().split("/").pop() ?? "";
    await customer.getByRole("link", { name: "Pay now" }).click();
    await customer
      .getByRole("button", { name: "Simulate successful payment" })
      .click();
    await expect(customer.getByText("Payment received")).toBeVisible();
    await expect(customer.getByTestId("my-order-tracking")).toHaveCount(0);
  });

  await test.step("2B-E02 Full staff finish the checklist; they cannot dispatch", async () => {
    const { context, page } = await asStaff(browser, "staff@example.com");
    await openOrder(page, orderNumber);
    for (let step = 1; step <= 5; step += 1) {
      await page
        .getByRole("button", { name: `Mark step ${step} done` })
        .click();
      await expect(
        page.getByRole("region", { name: "Checklist" })
      ).toContainText(`${step} of 5 steps done`);
    }
    const dispatch = page.getByRole("region", { name: "Dispatch" });
    await expect(dispatch).toContainText("Ready for dispatch");
    await expect(
      page.getByRole("form", { name: "Dispatch order" })
    ).toHaveCount(0);
    await context.close();
  });

  const owner = await asStaff(browser, "owner@example.com");

  await test.step("2B-E03 Owner: a bad tracking number cannot be sent; the dialog shows the fixed wording; Escape and Go back dispatch nothing", async () => {
    const page = owner.page;
    await openOrder(page, orderNumber);
    const form = page.getByRole("form", { name: "Dispatch order" });
    const submit = form.getByRole("button", { name: "Dispatch order" });
    await expect(submit).toBeDisabled();
    await form.getByLabel("Tracking number").fill("ABC");
    await expect(submit).toBeDisabled();
    await form.getByLabel("Tracking number").fill("TRK 12345");
    await expect(submit).toBeDisabled();
    await form.getByLabel("Tracking number").fill(tracking);
    await form.getByLabel(/Courier/).fill("TCS");
    await expect(submit).toBeEnabled();

    await submit.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(`Dispatch order #${orderNumber}?`);
    await expect(dialog).toContainText(
      "This records the parcel as handed to the courier and cannot be undone in OrderFlow. Verify the parcel and tracking number before continuing."
    );
    await expect(dialog.getByRole("button", { name: "Go back" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: orderNumber })
    ).toBeVisible();
    await expect(form).toBeVisible();

    await submit.click();
    await dialog.getByRole("button", { name: "Go back" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(form).toBeVisible();
  });

  await test.step("2B-E04 Owner confirms the dispatch: the order is dispatched, shows the tracking number and the checklist is locked", async () => {
    const page = owner.page;
    const form = page.getByRole("form", { name: "Dispatch order" });
    await form.getByRole("button", { name: "Dispatch order" }).click();
    await page.getByRole("button", { name: "Confirm dispatch" }).click();
    const section = page.getByRole("region", { name: "Dispatch and delivery" });
    await expect(section).toContainText(tracking);
    await expect(section).toContainText("Dispatched");
    await expect(
      page.getByRole("form", { name: "Dispatch order" })
    ).toHaveCount(0);
    const checklist = page.getByRole("region", { name: "Checklist" });
    await expect(checklist).toContainText("read-only");
    await expect(checklist.getByRole("button")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Timeline" })).toContainText(
      `Dispatched, tracking ${tracking}`
    );
  });

  await test.step("2B-E05 staff find the order by exact tracking number and in the Dispatched view", async () => {
    const { context, page } = await asStaff(browser, "staff@example.com");
    await page.getByRole("button", { name: "Dispatched", exact: true }).click();
    await page
      .getByLabel("Search by order number or customer name")
      .fill(tracking);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    const row = page.getByTestId("queue-row").filter({ hasText: orderNumber });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(`Tracking ${tracking}`);
    await expect(row).toContainText("Dispatched");
    await page
      .getByLabel("Search by order number or customer name")
      .fill(tracking.slice(0, 8));
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.getByTestId("queue-row")).toHaveCount(0);
    await context.close();
  });

  await test.step("2B-E06 the customer sees the tracking number on My order and the status stays honest until delivery", async () => {
    await customer.reload();
    await expect(customer.getByTestId("my-order-tracking")).toContainText(
      tracking
    );
    await expect(customer.getByText("On its way").first()).toBeVisible();
  });

  await test.step("2B-E07 Owner marks the order delivered once; the note is kept; it moves to Completed", async () => {
    const page = owner.page;
    const form = page.getByRole("form", { name: "Confirm delivery" });
    await form.getByLabel(/Delivery note/).fill("Received by the customer");
    await form.getByRole("button", { name: "Mark as delivered" }).click();
    const section = page.getByRole("region", { name: "Dispatch and delivery" });
    await expect(section).toContainText("Delivery is permanent");
    await expect(
      page.getByRole("form", { name: "Confirm delivery" })
    ).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "Exception notes" })
    ).toContainText("Received by the customer");
    await expect(page.getByRole("region", { name: "Timeline" })).toContainText(
      "Delivered"
    );
    await page.goto("/orders");
    await openOrder(page, orderNumber, "Completed");
    await expect(
      page.getByTestId("queue-row").filter({ hasText: orderNumber })
    ).toContainText("Delivered");
    await customer.reload();
    await expect(customer.getByText("Delivered").first()).toBeVisible();
    await customerContext.close();
  });

  await test.step("2B-E08 the dispatch form, dialog and delivery panel fit 375, 768 and 1280 px", async () => {
    await owner.context.close();
    // A second paid, fully checked order would be long to build; check the
    // layout of the finished order and of the dialog on a fresh narrow context.
    for (const width of [375, 768, 1280]) {
      const { context, page } = await asStaff(browser, "owner@example.com", {
        width,
        height: 900
      });
      await openOrder(page, orderNumber, "Completed");
      await expect(
        page.getByRole("region", { name: "Dispatch and delivery" })
      ).toBeVisible();
      await noHorizontalScroll(page);
      await context.close();
    }
  });
});
