import { expect, test, type Page } from "@playwright/test";

const demoPassword = process.env.MOCK_OIDC_DEMO_PASSWORD;
const ADDRESS = "House 12, Street 4, Gulberg, Lahore";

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
  await expect(page).toHaveURL(/\/(orders|no-access)$/);
}

async function placeOrderAsCustomer(page: Page): Promise<string> {
  await page.goto("/shop");
  await page
    .getByRole("article")
    .first()
    .getByRole("button", { name: /Add to bag/ })
    .click();
  await page.goto("/checkout");
  await signInCustomer(page, "customer-a@example.com");
  await expect(page).toHaveURL(/\/checkout$/);
  await page.getByLabel("Full name").fill("Amna Khan");
  await page.getByLabel("Phone").fill("+923001234567");
  await page.getByLabel("Email").fill("amna@example.com");
  await page.getByLabel("Delivery address").fill(ADDRESS);
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page).toHaveURL(/\/my-orders\/OF-[0-9]{6,}$/);
  return page.url().split("/").pop() ?? "";
}

test("1C-E01 to E04 confirmation email, outbox and status link", async ({
  page,
  browser
}) => {
  const orderNumber = await placeOrderAsCustomer(page);
  let trackingPath = "";

  await test.step("1C-E01 Owner reads the confirmation email in Admin & Health", async () => {
    const context = await browser.newContext();
    const owner = await context.newPage();
    await signInStaff(owner, "owner@example.com");
    await owner.getByRole("link", { name: "Admin & Health" }).click();
    await owner.getByRole("link", { name: "Email outbox" }).click();
    await expect(owner).toHaveURL(/\/admin\/email-outbox$/);
    await expect(
      owner.getByRole("heading", { name: "Email outbox" })
    ).toBeVisible();
    const item = owner
      .getByTestId("outbox-item")
      .filter({ hasText: orderNumber });
    await expect(item).toHaveCount(1);
    await expect(item).toContainText("amna@example.com");
    await expect(item).toContainText("Stored");
    const body = await item.locator(".outbox-body").innerText();
    expect(body).not.toContain("Gulberg");
    expect(body).not.toContain("+92300");
    const link = body.split("\n").find((line) => line.includes("/track?"));
    if (!link) throw new Error("The email has no tracking link.");
    const url = new URL(link.trim());
    trackingPath = `${url.pathname}${url.search}`;
    await context.close();
  });

  await test.step("1C-E02 anyone with the link sees status only, without signing in", async () => {
    const context = await browser.newContext();
    const visitor = await context.newPage();
    await visitor.goto(trackingPath);
    await expect(visitor.getByTestId("track-order-number")).toHaveText(
      orderNumber
    );
    await expect(visitor.getByTestId("track-status")).toContainText(
      "Awaiting payment"
    );
    await expect(visitor.getByText("Not yet").first()).toBeVisible();
    const text = await visitor.locator("body").innerText();
    expect(text).not.toContain("Gulberg");
    expect(text).not.toContain("Amna");
    expect(text).not.toContain("+92300");
    await expect(visitor.locator('meta[name="referrer"]')).toHaveAttribute(
      "content",
      "no-referrer"
    );
    await expect(visitor.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/
    );
    await context.close();
  });

  await test.step("1C-E03 a wrong token and an unknown order show the same message", async () => {
    const context = await browser.newContext();
    const visitor = await context.newPage();
    const wrong = `/track?order=${orderNumber}&token=${"0".repeat(32)}`;
    await visitor.goto(wrong);
    await expect(visitor.getByRole("alert")).toContainText(
      "We could not find that order"
    );
    const first = await visitor.getByRole("alert").innerText();
    await visitor.goto(`/track?order=OF-999999&token=${"0".repeat(32)}`);
    await expect(visitor.getByRole("alert")).toHaveText(first);
    await visitor.goto("/track");
    await expect(visitor.getByRole("alert")).toHaveText(first);
    await context.close();
  });

  await test.step("1C-E04 staff without system.manage do not see the outbox", async () => {
    const context = await browser.newContext();
    const staff = await context.newPage();
    await signInStaff(staff, "staff@example.com");
    await expect(
      staff.getByRole("link", { name: "Admin & Health" })
    ).toHaveCount(0);
    await staff.goto("/admin/email-outbox");
    await expect(staff).toHaveURL(/\/no-access$/);
    await expect(staff.getByText(orderNumber)).toHaveCount(0);
    await context.close();
  });
});

test("1C-E05 the status link page and outbox are usable at phone width", async ({
  browser
}) => {
  const context = await browser.newContext({
    viewport: { width: 375, height: 700 }
  });
  const page = await context.newPage();
  await page.goto(`/track?order=OF-999999&token=${"0".repeat(32)}`);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  expect(overflow).toBe(false);
  await signInStaff(page, "admin@example.com");
  await page.goto("/admin/email-outbox");
  await expect(page.getByTestId("outbox-item").first()).toBeVisible();
  const outboxOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  expect(outboxOverflow).toBe(false);
  await context.close();
});
