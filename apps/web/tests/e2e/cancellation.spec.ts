import { expect, test, type Browser, type Page } from "@playwright/test";

const demoPassword = process.env.MOCK_OIDC_DEMO_PASSWORD;
const ADDRESS = "House 12, Street 4, Gulberg, Lahore";
const NEW_ADDRESS = "Flat 9, Block C, Clifton, Karachi 75600";
const REASON = "Customer asked to cancel by phone";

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

async function openOrder(
  page: Page,
  orderNumber: string,
  view?: string
): Promise<void> {
  await page.goto(view ? `/orders?view=${view}` : "/orders");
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

async function placeOrder(page: Page, pay: boolean): Promise<string> {
  await page.goto("/shop");
  await page
    .getByRole("article")
    .first()
    .getByRole("button", { name: /Add to bag/ })
    .click();
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill("Sana Malik");
  await page.getByLabel("Phone").fill("+923001234568");
  await page.getByLabel("Email").fill("sana@example.com");
  await page.getByLabel("Delivery address").fill(ADDRESS);
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page).toHaveURL(/\/my-orders\/OF-[0-9]{6,}$/);
  const number = page.url().split("/").pop() ?? "";
  if (pay) {
    await page.getByRole("link", { name: "Pay now" }).click();
    await page
      .getByRole("button", { name: "Simulate successful payment" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/my-orders/${number}$`));
    await expect(page.getByText("Payment received")).toBeVisible();
  }
  return number;
}

test.use({ actionTimeout: 20_000 });

test("4B-E01 to E07 Owner cancels with a reason, the open address request is voided, staff and customer see it, all five groups show", async ({
  browser
}) => {
  if (!demoPassword)
    throw new Error("MOCK_OIDC_DEMO_PASSWORD is required for browser tests");
  const shopper = await browser.newContext({
    viewport: { width: 1280, height: 900 }
  });
  const shop = await shopper.newPage();
  const owner = await asStaff(browser, "owner@example.com");
  const staff = await asStaff(browser, "staff@example.com");
  let paidOrder = "";
  let unpaidOrder = "";
  let detailPath = "";

  await test.step("setup: customer signs in, one paid order with two steps done and an open address request, one unpaid order", async () => {
    await shop.goto("/checkout");
    await shop.getByRole("link", { name: "Sign in with Email" }).click();
    await shop.getByLabel("Email").fill("customer-b@example.com");
    await shop.getByLabel("Password").fill(demoPassword);
    await shop.getByRole("button", { name: "Sign in" }).click();
    paidOrder = await placeOrder(shop, true);
    await openOrder(staff.page, paidOrder);
    await staff.page.getByRole("button", { name: "Mark step 1 done" }).click();
    await staff.page.getByRole("button", { name: "Mark step 2 done" }).click();
    await expect(staff.page.getByText("2 of 5 steps done.")).toBeVisible();
    await shop.goto(`/my-orders/${paidOrder}`);
    await shop.getByRole("button", { name: "Report a wrong address" }).click();
    const form = shop.getByRole("form", { name: "Report a wrong address" });
    await form.getByLabel("Correct delivery address").fill(NEW_ADDRESS);
    await form.getByRole("button", { name: "Send request" }).click();
    await expect(shop.getByTestId("address-request-open")).toBeVisible();
    unpaidOrder = await placeOrder(shop, false);
  });

  await test.step("4B-E01 the Cancel dialog asks for a reason and states what it does (scenarios 15, 52)", async () => {
    const { page } = owner;
    await page.goto("/orders");
    await page.getByTestId("view-flags").click();
    await page.getByTestId("attention-ADDRESS_CHANGE_REQUEST").click();
    await page.getByTestId("queue-row").filter({ hasText: paidOrder }).click();
    const opener = page.getByRole("button", {
      name: "Cancel order",
      exact: true
    });
    await opener.click();
    const dialog = page.getByRole("dialog", { name: `Cancel ${paidOrder}?` });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("does not return any money");
    await expect(dialog).toContainText("open address request is closed");
    const confirm = dialog.getByRole("button", { name: "Cancel this order" });
    await expect(confirm).toBeDisabled();
    // Escape closes it without cancelling and returns focus to the opener.
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    await expect(page.getByTestId("cancelled-note")).toHaveCount(0);
  });

  await test.step("4B-E02 confirming by keyboard cancels, keeps the reason, closes the address request (scenarios 15, 52)", async () => {
    const { page } = owner;
    await page
      .getByRole("button", { name: "Cancel order", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: `Cancel ${paidOrder}?` });
    await dialog.getByLabel("Reason (required)").fill(REASON);
    await page.keyboard.press("Tab");
    await expect(
      dialog.getByRole("button", { name: "Cancel this order" })
    ).toBeFocused();
    await page.keyboard.press("Enter");
    const note = page.getByTestId("cancelled-note");
    await expect(note).toContainText("This order was cancelled");
    detailPath = new URL(page.url()).pathname;
    await expect(note).toContainText(REASON);
    await expect(
      page.getByRole("button", { name: "Cancel order", exact: true })
    ).toHaveCount(0);
    // The address request is closed: the decision block is gone, history says so.
    await expect(
      page.getByRole("button", { name: "Apply new address" })
    ).toHaveCount(0);
    await expect(page.getByTestId("address-request")).toContainText(
      "Earlier address requests (1)"
    );
    await page.reload();
    await expect(page.getByTestId("cancelled-note")).toContainText(REASON);
    await expect(page.getByRole("heading", { name: "Timeline" })).toBeVisible();
    await expect(
      page.getByText("Cancelled", { exact: true }).first()
    ).toBeVisible();
  });

  await test.step("4B-E03 it appears under the Cancelled filter, and the address group no longer holds it", async () => {
    const { page } = owner;
    await page.goto("/orders");
    await page.getByTestId("view-flags").click();
    await page.getByRole("button", { name: "Cancelled" }).click();
    await expect(
      page.getByTestId("queue-row").filter({ hasText: paidOrder })
    ).toContainText("Cancelled");
    await page.getByTestId("attention-ADDRESS_CHANGE_REQUEST").click();
    await expect(
      page.getByTestId("queue-row").filter({ hasText: paidOrder })
    ).toHaveCount(0);
  });

  await test.step("4B-E04 the customer sees Cancelled and cannot pay or ask again (scenario 15)", async () => {
    await shop.goto(`/my-orders/${paidOrder}`);
    await expect(
      shop.getByText("Cancelled", { exact: true }).first()
    ).toBeVisible();
    await expect(shop.getByTestId("address-change")).toHaveCount(0);
    await expect(shop.getByRole("link", { name: "Pay now" })).toHaveCount(0);
    await expect(shop.getByText(REASON)).toHaveCount(0);
  });

  await test.step("4B-E05 staff who worked on it can still read it, with the reason, but cannot cancel or continue", async () => {
    const { page } = staff;
    // Staff have no Cancelled list; a link to a cancelled order they worked still opens.
    await page.goto("/orders");
    await page
      .getByLabel("Search by order number or customer name")
      .fill(paidOrder);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.getByTestId("queue-row")).toHaveCount(0);
    await page.goto(detailPath);
    await expect(page.getByRole("heading", { name: paidOrder })).toBeVisible();
    await expect(page.getByTestId("cancelled-note")).toContainText(REASON);
    await expect(
      page.getByRole("button", { name: "Cancel order", exact: true })
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Mark step 3 done" })
    ).toHaveCount(0);
    await expect(page.getByText("The checklist is read-only")).toBeVisible();
  });

  await test.step("4B-E06 Needs attention shows all five groups to Owner and only Overdue to staff (scenario 41)", async () => {
    await owner.page.goto("/orders");
    await owner.page.getByTestId("view-flags").click();
    for (const reason of [
      "PAYMENT_ISSUE",
      "OFFLINE_CONFLICT",
      "SLA_OVERDUE",
      "ADDRESS_CHANGE_REQUEST",
      "STOCK_ISSUE"
    ]) {
      await expect(owner.page.getByTestId(`attention-${reason}`)).toBeVisible();
    }
    await staff.page.goto("/orders");
    await staff.page.getByTestId("view-flags").click();
    await expect(staff.page.getByTestId("attention-SLA_OVERDUE")).toBeVisible();
    for (const reason of [
      "PAYMENT_ISSUE",
      "OFFLINE_CONFLICT",
      "ADDRESS_CHANGE_REQUEST",
      "STOCK_ISSUE"
    ]) {
      await expect(staff.page.getByTestId(`attention-${reason}`)).toHaveCount(
        0
      );
    }
    await expect(
      staff.page.getByRole("button", { name: "Cancelled" })
    ).toHaveCount(0);
  });

  await test.step("4B-E07 an unpaid order is cancelled too; the dialog fits 375, 768 and 1280 px (scenario 52)", async () => {
    for (const size of [
      { width: 375, height: 800 },
      { width: 768, height: 900 }
    ]) {
      const narrow = await asStaff(browser, "owner@example.com", size);
      await openOrder(narrow.page, unpaidOrder, "awaiting_payment");
      await narrow.page
        .getByRole("button", { name: "Cancel order", exact: true })
        .click();
      const dialog = narrow.page.getByRole("dialog", {
        name: `Cancel ${unpaidOrder}?`
      });
      await expect(dialog).toBeVisible();
      const box = await dialog.boundingBox();
      expect(box).not.toBeNull();
      expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size.width);
      await noHorizontalScroll(narrow.page);
      await narrow.page.keyboard.press("Escape");
      await narrow.context.close();
    }
    const { page } = owner;
    await openOrder(page, unpaidOrder, "awaiting_payment");
    await page
      .getByRole("button", { name: "Cancel order", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: `Cancel ${unpaidOrder}?` });
    await expect(dialog).not.toContainText("does not return any money");
    await dialog.getByLabel("Reason (required)").fill("Never paid");
    await dialog.getByRole("button", { name: "Cancel this order" }).click();
    await expect(page.getByTestId("cancelled-note")).toContainText(
      "Never paid"
    );
    await shop.goto(`/my-orders/${unpaidOrder}`);
    await expect(
      shop.getByText("Cancelled", { exact: true }).first()
    ).toBeVisible();
    await expect(shop.getByRole("link", { name: "Pay now" })).toHaveCount(0);
  });

  await owner.context.close();
  await staff.context.close();
  await shopper.close();
});
