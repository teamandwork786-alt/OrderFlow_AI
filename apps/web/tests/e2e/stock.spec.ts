import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";

const demoPassword = process.env.MOCK_OIDC_DEMO_PASSWORD;
const HELD = "Checking availability, temporarily unavailable";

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

async function noHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.use({ actionTimeout: 20_000 });

test("3-E01 to E08 stock report, hold, decline, approve, back in stock", async ({
  browser
}) => {
  const tag = randomUUID().slice(0, 6);
  const title = `E2E Stock ${tag}`;
  const owner = await asStaff(browser, "owner@example.com");
  const staff = await asStaff(browser, "staff@example.com");
  const shopper = await browser.newContext({
    viewport: { width: 1280, height: 900 }
  });
  const shop = await shopper.newPage();
  let orderNumber = "";
  const card = () => shop.getByRole("article").filter({ hasText: title });

  await test.step("setup: a new product and a paid order that contains it", async () => {
    const { page } = owner;
    await page.goto("/admin/products");
    const form = page.getByRole("form", { name: "New product" });
    await form.getByLabel("Title").fill(title);
    await form.getByLabel("Price (PKR)").fill("640.00");
    await form.getByLabel("Description").fill("Stock test piece.");
    await form.getByRole("button", { name: "Add product" }).click();
    await expect(page.getByText("Product added.")).toBeVisible();

    await page.goto("/orders");
    await page.getByRole("link", { name: "New manual order" }).click();
    const order = page.getByRole("form", { name: "New manual order" });
    await order.getByLabel("Customer name").fill(`${tag} Stock`);
    await order.getByLabel("Phone").fill("+923005550101");
    await order
      .getByLabel("Delivery address")
      .fill("Shop 1, Mall Road, Lahore");
    const option = order
      .getByLabel("Product 1")
      .locator("option")
      .filter({ hasText: title });
    await order
      .getByLabel("Product 1")
      .selectOption((await option.getAttribute("value")) ?? "");
    await order.getByRole("button", { name: "Create order" }).click();
    const done = page
      .getByRole("status")
      .filter({ hasText: "waiting for payment" });
    await expect(done).toBeVisible();
    orderNumber = ((await done.innerText()).match(/OF-\d{6,}/) ?? [""])[0];
    await page.getByRole("link", { name: `Open ${orderNumber}` }).click();
    const confirm = page.getByRole("form", { name: "Confirm payment" });
    await confirm.getByLabel("Reference").fill("CASH-E2E-3");
    await confirm.getByRole("button", { name: "Confirm payment" }).click();
    await expect(
      page.getByRole("form", { name: "Confirm payment" })
    ).toHaveCount(0);

    await shop.goto("/shop");
    await expect(card()).toBeVisible();
    await expect(
      card().getByRole("button", { name: /Add to bag/ })
    ).toBeEnabled();
  });

  await test.step("3-E01 staff report the product from the order line (scenarios 55, 57)", async () => {
    const { page } = staff;
    await page.goto("/orders");
    await page
      .getByLabel("Search by order number or customer name")
      .fill(orderNumber);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page
      .getByTestId("queue-row")
      .filter({ hasText: orderNumber })
      .click();
    await expect(
      page.getByRole("heading", { name: orderNumber })
    ).toBeVisible();
    await page
      .getByRole("button", { name: `Report out of stock: ${title}` })
      .click();
    const form = page.getByRole("form", {
      name: `Report out of stock: ${title}`
    });
    await form.getByLabel("Reason (optional)").fill("Last piece cracked");
    await form.getByRole("button", { name: "Send report" }).click();
    // The line refreshes at once and shows the hold in place of the button.
    await expect(
      page.getByText("Held: report waiting for review")
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByText("Held: report waiting for review")
    ).toBeVisible();
  });

  await test.step("3-E02 the storefront keeps the product listed but unavailable (scenario 55)", async () => {
    await shop.reload();
    await expect(card()).toContainText(HELD);
    await expect(
      card().getByRole("button", { name: /Add to bag/ })
    ).toBeDisabled();
    await card()
      .getByRole("button", { name: /Quick view/ })
      .click();
    await expect(
      shop.getByRole("dialog").getByRole("button", { name: HELD })
    ).toBeDisabled();
    await shop.keyboard.press("Escape");
  });

  await test.step("3-E03 Owner sees the Stock issue group and the request, and declines with a note (scenarios 57, 58)", async () => {
    const { page } = owner;
    await page.goto("/orders");
    await page.getByTestId("view-flags").click();
    const chip = page.getByTestId("attention-STOCK_ISSUE");
    await expect(chip).toBeVisible();
    await chip.click();
    await expect(
      page.getByTestId("queue-row").filter({ hasText: orderNumber })
    ).toBeVisible();
    await page.goto("/admin/stock-requests");
    const item = page.getByTestId("stock-request").filter({ hasText: title });
    await expect(item).toContainText("Last piece cracked");
    await expect(item).toContainText("On hold until");
    await item.getByRole("button", { name: /^Decline/ }).click();
    const decline = page.getByRole("form", { name: `Decline ${title}` });
    await expect(
      decline.getByRole("button", { name: "Decline report" })
    ).toBeDisabled();
    await decline.getByLabel("Note (required)").fill("Two more on the shelf");
    await decline.getByRole("button", { name: "Decline report" }).click();
    await expect(
      page.getByTestId("stock-request").filter({ hasText: title })
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Reviewed" }).click();
    await expect(
      page.getByTestId("stock-request").filter({ hasText: title })
    ).toContainText("Two more on the shelf");
  });

  await test.step("3-E04 declining lifts the hold; ordering works again and the group clears", async () => {
    await shop.reload();
    await expect(card()).not.toContainText(HELD);
    await expect(
      card().getByRole("button", { name: /Add to bag/ })
    ).toBeEnabled();
    await owner.page.goto("/orders");
    await owner.page.getByTestId("view-flags").click();
    await owner.page.getByTestId("attention-STOCK_ISSUE").click();
    await expect(
      owner.page.getByTestId("queue-row").filter({ hasText: orderNumber })
    ).toHaveCount(0);
  });

  await test.step("3-E05 a second report, approved by keyboard, marks the product out of stock (scenario 57)", async () => {
    const { page } = staff;
    await page.goto("/orders");
    await page
      .getByLabel("Search by order number or customer name")
      .fill(orderNumber);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page
      .getByTestId("queue-row")
      .filter({ hasText: orderNumber })
      .click();
    await page
      .getByRole("button", { name: `Report out of stock: ${title}` })
      .click();
    await page.getByRole("button", { name: "Send report" }).click();
    await expect(
      page.getByText("Held: report waiting for review")
    ).toBeVisible();

    await owner.page.goto("/admin/stock-requests");
    const approve = owner.page
      .getByTestId("stock-request")
      .filter({ hasText: title })
      .getByRole("button", { name: /^Approve/ });
    await approve.focus();
    await owner.page.keyboard.press("Enter");
    await expect(
      owner.page.getByTestId("stock-request").filter({ hasText: title })
    ).toHaveCount(0);

    await shop.reload();
    await expect(card()).toContainText("Out of stock");
    await expect(
      card().getByRole("button", { name: /Add to bag/ })
    ).toBeDisabled();
    await owner.page.goto("/orders");
    await owner.page.getByTestId("view-flags").click();
    await owner.page.getByTestId("attention-STOCK_ISSUE").click();
    await expect(
      owner.page.getByTestId("queue-row").filter({ hasText: orderNumber })
    ).toBeVisible();
  });

  await test.step("3-E06 marking it back in stock restores ordering and clears the group", async () => {
    const { page } = owner;
    await page.goto("/admin/products");
    const item = page.getByTestId("admin-product").filter({ hasText: title });
    await item.getByRole("button", { name: `Edit ${title}` }).click();
    await item.getByLabel("Availability").selectOption("AVAILABLE");
    await item.getByRole("button", { name: "Save changes" }).click();
    await expect(item).toContainText("Available");
    await shop.reload();
    await expect(
      card().getByRole("button", { name: /Add to bag/ })
    ).toBeEnabled();
    await page.goto("/orders");
    await page.getByTestId("view-flags").click();
    await page.getByTestId("attention-STOCK_ISSUE").click();
    await expect(
      page.getByTestId("queue-row").filter({ hasText: orderNumber })
    ).toHaveCount(0);
  });

  await test.step("3-E07 Admin and Owner only: staff have no Stock requests page", async () => {
    await staff.page.goto("/admin/stock-requests");
    await expect(staff.page).toHaveURL(/\/no-access$/);
  });

  await test.step("3-E08 the Stock requests page and the order line fit 375 and 768 px", async () => {
    for (const size of [
      { width: 375, height: 800 },
      { width: 768, height: 900 }
    ]) {
      const narrow = await asStaff(browser, "owner@example.com", size);
      await narrow.page.goto("/admin/stock-requests");
      await expect(
        narrow.page.getByRole("heading", { name: "Stock requests" })
      ).toBeVisible();
      await noHorizontalScroll(narrow.page);
      await narrow.page.getByRole("button", { name: "Reviewed" }).click();
      await expect(
        narrow.page.getByTestId("stock-request").first()
      ).toBeVisible();
      await noHorizontalScroll(narrow.page);
      await narrow.context.close();
    }
  });

  await test.step("3-E09 clean up: the synthetic product is hidden again", async () => {
    const { page } = owner;
    await page.goto("/admin/products");
    const item = page.getByTestId("admin-product").filter({ hasText: title });
    await item.getByRole("button", { name: `Edit ${title}` }).click();
    await item.getByLabel("Availability").selectOption("HIDDEN");
    await item.getByRole("button", { name: "Save changes" }).click();
    await expect(item).toContainText("Hidden (not listed)");
  });

  await shopper.close();
  await owner.context.close();
  await staff.context.close();
});
