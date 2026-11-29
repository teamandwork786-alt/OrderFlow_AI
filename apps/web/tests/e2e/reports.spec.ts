import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";

const demoPassword = process.env.MOCK_OIDC_DEMO_PASSWORD;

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

/**
 * Scenario 68: the demo path in mock mode. A customer signs in, orders and
 * pays; staff complete the checklist; the Owner dispatches and marks delivery;
 * the Reports page then shows the order. Everything here is synthetic mock data.
 */
test("5B-E01 to E07 demo path ends in the Reports page; Today, range and grouping; fits 375, 768 and 1280 px; keyboard use; who sees Reports", async ({
  browser
}) => {
  test.setTimeout(420_000);
  const tag = `E2EP${randomUUID().slice(0, 5)}`;
  const tracking = `TRK-${randomUUID().slice(0, 8)}`;
  let orderNumber = "";

  const customerContext = await browser.newContext();
  const customer = await customerContext.newPage();

  await test.step("5B-E01 (scenario 68) the customer signs in, orders and pays with the mock gateway", async () => {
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
    await customer.getByLabel("Phone").fill("+923001230068");
    await customer.getByLabel("Email").fill("demo-path@example.com");
    await customer
      .getByLabel("Delivery address")
      .fill("House 68, Street 8, Gulberg, Lahore");
    await customer.getByRole("button", { name: "Place order" }).click();
    await expect(customer).toHaveURL(/\/my-orders\/OF-[0-9]{6,}$/);
    orderNumber = customer.url().split("/").pop() ?? "";
    await customer.getByRole("link", { name: "Pay now" }).click();
    await customer
      .getByRole("button", { name: "Simulate successful payment" })
      .click();
    await expect(customer.getByText("Payment received")).toBeVisible();
  });

  await test.step("5B-E02 (scenario 68) staff complete the five-step checklist; the Owner dispatches and marks it delivered", async () => {
    const staff = await asStaff(browser, "staff@example.com");
    await openOrder(staff.page, orderNumber);
    for (let step = 1; step <= 5; step += 1) {
      await staff.page
        .getByRole("button", { name: `Mark step ${step} done` })
        .click();
      await expect(
        staff.page.getByRole("region", { name: "Checklist" })
      ).toContainText(`${step} of 5 steps done`);
    }
    await staff.context.close();

    const owner = await asStaff(browser, "owner@example.com");
    const page = owner.page;
    await openOrder(page, orderNumber);
    const form = page.getByRole("form", { name: "Dispatch order" });
    await form.getByLabel("Tracking number").fill(tracking);
    await form.getByRole("button", { name: "Dispatch order" }).click();
    await page.getByRole("button", { name: "Confirm dispatch" }).click();
    await expect(
      page.getByRole("region", { name: "Dispatch and delivery" })
    ).toContainText(tracking);
    const delivery = page.getByRole("form", { name: "Confirm delivery" });
    await delivery.getByLabel(/Delivery note/).fill("Demo path delivery");
    await delivery.getByRole("button", { name: "Mark as delivered" }).click();
    await expect(
      page.getByRole("region", { name: "Dispatch and delivery" })
    ).toContainText("Delivery is permanent");
    await owner.context.close();
  });

  const ownerSession = await asStaff(browser, "owner@example.com");

  await test.step("5B-E03 (scenario 68) the Reports page opens on Today and lists the order with a turnaround", async () => {
    const page = ownerSession.page;
    await page
      .getByRole("navigation", { name: "Workspace" })
      .getByRole("link", { name: "Reports" })
      .click();
    await expect(page).toHaveURL(/\/reports$/);
    await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Today" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    const report = page.getByTestId("dispatch-report");
    await expect(report).toBeVisible();
    const row = page
      .getByTestId("report-rows")
      .locator(`[data-order="${orderNumber}"]`);
    await expect(row).toBeVisible();
    await expect(row).not.toContainText("Excluded");
    await expect(row).toContainText(/under 1 min|\d+ min|\d+ h/);
    await expect(page.getByTestId("kpi-dispatched")).toBeVisible();
    await expect(page.getByTestId("kpi-delivered")).toBeVisible();
    await expect(page.getByTestId("kpi-average")).not.toContainText("N/A");
    await expect(page.getByTestId("report-excluded")).toContainText(
      /Excluded \d+ orders? without both timestamps/
    );
  });

  await test.step("5B-E04 an empty range shows zero counts, N/A and the excluded line (scenario 26)", async () => {
    const page = ownerSession.page;
    await page.getByLabel("From").fill("2001-01-01");
    await page.getByLabel("To").fill("2001-01-03");
    await page.getByRole("button", { name: "Show range" }).click();
    await expect(page.getByTestId("report-range")).toContainText(
      "2001-01-01 to 2001-01-03"
    );
    await expect(page.getByTestId("report-range")).toContainText(
      "No orders were verified or dispatched in this range."
    );
    await expect(page.getByTestId("kpi-dispatched")).toContainText("0");
    await expect(page.getByTestId("kpi-average")).toContainText("N/A");
    await expect(page.getByTestId("kpi-median")).toContainText("N/A");
    await expect(page.getByTestId("report-excluded")).toContainText(
      "Excluded 0 orders without both timestamps"
    );
    await expect(page.getByTestId("report-no-rows")).toBeVisible();
    await expect(page.getByTestId("refunds-empty")).toBeVisible();
  });

  await test.step("5B-E05 grouping: Daily, Weekly (Monday) and Monthly tables; a bad range is explained", async () => {
    const page = ownerSession.page;
    await page.getByLabel("From").fill("2001-01-01");
    await page.getByLabel("To").fill("2001-01-15");
    await page.getByRole("button", { name: "Show range" }).click();
    await page.getByRole("button", { name: "Daily" }).click();
    await expect(
      page.getByTestId("report-buckets").locator("tbody tr")
    ).toHaveCount(15);
    await page.getByRole("button", { name: "Weekly" }).click();
    const weeks = page.getByTestId("report-buckets");
    await expect(weeks).toContainText("Weeks start on Monday");
    // 1 Jan 2001 is a Monday: weeks start 1, 8 and 15 January.
    await expect(weeks.locator("tbody tr")).toHaveCount(3);
    await expect(weeks.locator("tbody tr").first()).toContainText("2001-01-01");
    await page.getByRole("button", { name: "Monthly" }).click();
    await expect(
      page.getByTestId("report-buckets").locator("tbody tr")
    ).toHaveCount(1);
    await page.getByRole("button", { name: "No grouping" }).click();
    await expect(page.getByTestId("report-buckets")).toHaveCount(0);

    await page.getByLabel("From").fill("2001-02-01");
    await page.getByLabel("To").fill("2001-01-01");
    await page.getByRole("button", { name: "Show range" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "The To date must not be before the From date."
    );
    // Back to Today for the next steps.
    await page.getByRole("button", { name: "Today" }).click();
    await expect(page.getByTestId("report-rows")).toContainText(orderNumber);
  });

  await test.step("5B-E06 the page works with the keyboard and fits 375, 768 and 1280 px", async () => {
    const page = ownerSession.page;
    // The grouping chips are real buttons: Tab moves along them and Enter picks one.
    await page.getByRole("button", { name: "No grouping" }).focus();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Daily" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Daily" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    // The range form submits from the keyboard.
    await page.getByRole("button", { name: "Show range" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("report-range")).toContainText("Showing");
    for (const size of [
      { width: 375, height: 800 },
      { width: 768, height: 900 },
      { width: 1280, height: 900 }
    ]) {
      await page.setViewportSize(size);
      await page.goto("/reports");
      await expect(page.getByTestId("dispatch-report")).toBeVisible();
      await expect(page.getByTestId("kpi-dispatched")).toBeVisible();
      await page.getByRole("button", { name: "Weekly" }).click();
      await expect(page.getByTestId("report-buckets")).toBeVisible();
      await noHorizontalScroll(page);
    }
  });

  await test.step("5B-E07 only Owner, Admin and the report capability see Reports; staff and customers are sent away", async () => {
    const admin = await asStaff(browser, "admin@example.com");
    await expect(
      admin.page
        .getByRole("navigation", { name: "Workspace" })
        .getByRole("link", { name: "Reports" })
    ).toBeVisible();
    await admin.context.close();

    for (const email of ["staff@example.com", "picker@example.com"]) {
      const staff = await asStaff(browser, email);
      await expect(
        staff.page
          .getByRole("navigation", { name: "Workspace" })
          .getByRole("link", { name: "Reports" })
      ).toHaveCount(0);
      await staff.page.goto("/reports");
      await expect(staff.page).toHaveURL(/\/no-access$/);
      await staff.context.close();
    }

    await customer.goto("/reports");
    await expect(customer).not.toHaveURL(/\/reports$/);
  });

  await customerContext.close();
  await ownerSession.context.close();
});
