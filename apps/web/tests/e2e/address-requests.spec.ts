import { expect, test, type Browser, type Page } from "@playwright/test";

const demoPassword = process.env.MOCK_OIDC_DEMO_PASSWORD;
const OLD_ADDRESS = "House 12, Street 4, Gulberg, Lahore";
const FIRST_ADDRESS = "Flat 9, Block C, Clifton, Karachi 75600";
const SECOND_ADDRESS = "Plot 21, Street 6, F-7/2, Islamabad";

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

async function openOrder(page: Page, orderNumber: string): Promise<void> {
  await page.goto("/orders");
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

async function placeOrder(page: Page): Promise<string> {
  if (!demoPassword)
    throw new Error("MOCK_OIDC_DEMO_PASSWORD is required for browser tests");
  await page.goto("/shop");
  await page
    .getByRole("article")
    .first()
    .getByRole("button", { name: /Add to bag/ })
    .click();
  await page.goto("/checkout");
  await page.getByRole("link", { name: "Sign in with Email" }).click();
  await page.getByLabel("Email").fill("customer-a@example.com");
  await page.getByLabel("Password").fill(demoPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await page.getByLabel("Full name").fill("Amna Khan");
  await page.getByLabel("Phone").fill("+923001234567");
  await page.getByLabel("Email").fill("amna@example.com");
  await page.getByLabel("Delivery address").fill(OLD_ADDRESS);
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page).toHaveURL(/\/my-orders\/OF-[0-9]{6,}$/);
  const number = page.url().split("/").pop() ?? "";
  await page.getByRole("link", { name: "Pay now" }).click();
  await page
    .getByRole("button", { name: "Simulate successful payment" })
    .click();
  await expect(page).toHaveURL(new RegExp(`/my-orders/${number}$`));
  await expect(page.getByText("Payment received")).toBeVisible();
  return number;
}

test.use({ actionTimeout: 20_000 });

test("4A-E01 to E07 customer asks, staff are held out, Owner declines then applies", async ({
  browser
}) => {
  const shopper = await browser.newContext({
    viewport: { width: 1280, height: 900 }
  });
  const shop = await shopper.newPage();
  const owner = await asStaff(browser, "owner@example.com");
  const staff = await asStaff(browser, "staff@example.com");
  let orderNumber = "";

  await test.step("setup: a customer order, paid by the demo gateway, with steps 1 and 2 done", async () => {
    orderNumber = await placeOrder(shop);
    await openOrder(staff.page, orderNumber);
    await staff.page.getByRole("button", { name: "Mark step 1 done" }).click();
    await staff.page.getByRole("button", { name: "Mark step 2 done" }).click();
    await expect(staff.page.getByText("2 of 5 steps done.")).toBeVisible();
  });

  await test.step("4A-E01 the customer reports a wrong address (scenario 38)", async () => {
    await shop.goto(`/my-orders/${orderNumber}`);
    await expect(shop.getByText(OLD_ADDRESS)).toBeVisible();
    await shop.getByRole("button", { name: "Report a wrong address" }).click();
    const form = shop.getByRole("form", { name: "Report a wrong address" });
    const send = form.getByRole("button", { name: "Send request" });
    await expect(send).toBeDisabled();
    await form.getByLabel("Correct delivery address").fill(FIRST_ADDRESS);
    await send.click();
    const open = shop.getByTestId("address-request-open");
    await expect(open).toContainText("Address change requested");
    await expect(open).toContainText(FIRST_ADDRESS);
    // The delivery address does not change until the shop decides.
    await expect(shop.getByText(OLD_ADDRESS)).toBeVisible();
    await expect(
      shop.getByRole("button", { name: "Report a wrong address" })
    ).toHaveCount(0);
    await shop.reload();
    await expect(shop.getByTestId("address-request-open")).toBeVisible();
  });

  await test.step("4A-E02 staff who had the order open are told it is on hold and cannot work on it (scenarios 49, 53)", async () => {
    const { page } = staff;
    await page.getByRole("button", { name: "Mark step 3 done" }).click();
    await expect(page.getByRole("alert").first()).toContainText("On hold");
    await expect(page.getByTestId("order-on-hold")).toBeVisible();
    await page.goto("/orders");
    await page
      .getByLabel("Search by order number or customer name")
      .fill(orderNumber);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(
      page.getByTestId("queue-row").filter({ hasText: orderNumber })
    ).toHaveCount(0);
    await page.getByTestId("view-flags").click();
    await expect(
      page.getByTestId("attention-ADDRESS_CHANGE_REQUEST")
    ).toHaveCount(0);
  });

  await test.step("4A-E03 Owner finds it under Address change and sees both addresses with the warning (scenarios 50, 53)", async () => {
    const { page } = owner;
    await page.goto("/orders");
    await page.getByTestId("view-flags").click();
    const chip = page.getByTestId("attention-ADDRESS_CHANGE_REQUEST");
    await expect(chip).toBeVisible();
    await chip.click();
    await page
      .getByTestId("queue-row")
      .filter({ hasText: orderNumber })
      .click();
    const block = page.getByTestId("address-request");
    await expect(block.getByTestId("address-current")).toHaveText(OLD_ADDRESS);
    await expect(block.getByTestId("address-proposed")).toHaveText(
      FIRST_ADDRESS
    );
    await expect(block).toContainText("resets the 2 checklist steps");
  });

  await test.step("4A-E04 declining needs a reason; the customer sees it and progress is kept (scenario 50)", async () => {
    const { page } = owner;
    await page
      .getByTestId("address-request")
      .getByRole("button", { name: "Decline", exact: true })
      .click();
    const form = page.getByRole("form", { name: "Decline the address change" });
    const submit = form.getByRole("button", {
      name: "Decline address change"
    });
    await expect(submit).toBeDisabled();
    await form
      .getByLabel(/Reason/)
      .fill("The courier map matches this address");
    await submit.click();
    await expect(page.getByText("2 of 5 steps done.")).toBeVisible();
    await expect(page.getByTestId("address-request")).toContainText(
      "Earlier address requests (1)"
    );

    await shop.reload();
    await expect(shop.getByTestId("address-request-declined")).toContainText(
      "The courier map matches this address"
    );
    await expect(
      shop.getByRole("button", { name: "Report a wrong address" })
    ).toBeVisible();
    // Staff see the order again, with both steps still done.
    await openOrder(staff.page, orderNumber);
    await expect(staff.page.getByText("2 of 5 steps done.")).toBeVisible();
  });

  await test.step("4A-E05 a second request is applied by keyboard: new address, checklist reset, order back to Paid (scenarios 38, 50)", async () => {
    await shop.getByRole("button", { name: "Report a wrong address" }).click();
    const form = shop.getByRole("form", { name: "Report a wrong address" });
    await form.getByLabel("Correct delivery address").fill(SECOND_ADDRESS);
    await form.getByRole("button", { name: "Send request" }).click();
    await expect(shop.getByTestId("address-request-open")).toContainText(
      SECOND_ADDRESS
    );

    const { page } = owner;
    await openOrder(page, orderNumber);
    await expect(page.getByTestId("address-proposed")).toHaveText(
      SECOND_ADDRESS
    );
    const apply = page.getByRole("button", { name: "Apply new address" });
    await apply.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("address-request")).not.toContainText(
      "The customer asked to change the delivery address"
    );
    await expect(page.getByText("0 of 5 steps done.")).toBeVisible();
    await expect(
      page.getByRole("definition").filter({ hasText: SECOND_ADDRESS }).first()
    ).toBeVisible();
    await expect(page.getByTestId("address-request")).toContainText(
      "Earlier address requests (2)"
    );

    await shop.reload();
    await expect(shop.getByTestId("address-request-applied")).toBeVisible();
    await expect(shop.getByText(SECOND_ADDRESS)).toBeVisible();
    await expect(shop.getByText(OLD_ADDRESS)).toHaveCount(0);

    // Staff are back in business under a fresh checklist.
    await openOrder(staff.page, orderNumber);
    await expect(staff.page.getByText("0 of 5 steps done.")).toBeVisible();
    await staff.page.getByRole("button", { name: "Mark step 1 done" }).click();
    await expect(staff.page.getByText("1 of 5 steps done.")).toBeVisible();
  });

  await test.step("4A-E06 the customer order page and the Owner review fit 375, 768 and 1280 px (scenario 53)", async () => {
    for (const size of [
      { width: 375, height: 800 },
      { width: 768, height: 900 },
      { width: 1280, height: 900 }
    ]) {
      const narrow = await browser.newContext({ viewport: size });
      const page = await narrow.newPage();
      await page.goto("/sign-in");
      await page.getByRole("link", { name: "Sign in with Email" }).click();
      await page.getByLabel("Email").fill("customer-a@example.com");
      await page.getByLabel("Password").fill(demoPassword ?? "");
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.goto("/help/address-change");
      await page
        .getByTestId("address-help-orders")
        .getByRole("link", { name: orderNumber })
        .click();
      await expect(page.getByTestId("address-change")).toBeVisible();
      await page
        .getByRole("button", { name: "Report a wrong address" })
        .click();
      await expect(page.getByLabel("Correct delivery address")).toBeVisible();
      await noHorizontalScroll(page);
      await narrow.close();
    }
  });

  await owner.context.close();
  await staff.context.close();
  await shopper.close();
});
