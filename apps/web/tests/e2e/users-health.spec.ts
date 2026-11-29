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

async function noHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

async function findUser(page: Page, email: string) {
  await page.getByLabel("Search by name or email").fill(email);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const row = page.getByTestId("user-row").filter({ hasText: email });
  await expect(row).toHaveCount(1);
  return row;
}

test.use({ actionTimeout: 20_000 });

/**
 * Slice 5C (FR-14, scenario 32): the Health panel and Users and roles.
 * The steps use demo accounts and leave their roles as they were found.
 */
test("Slice 5C Owner and Admin manage roles and read system health", async ({
  browser
}) => {
  const owner = await asStaff(browser, "owner@example.com");

  await test.step("5C-E01 Admin & Health opens on the status panel with every counter", async () => {
    await owner.page.getByRole("link", { name: "Admin & Health" }).click();
    await expect(owner.page).toHaveURL(/\/admin\/health$/);
    await expect(
      owner.page.getByRole("heading", { name: "System health" })
    ).toBeVisible();
    for (const id of [
      "database",
      "last-payment",
      "rejected-payments",
      "offline-issues",
      "address-requests",
      "stock-holds",
      "stock-requests",
      "failed-emails",
      "override",
      "staff-mode",
      "payment-adapter",
      "email-adapter"
    ]) {
      await expect(owner.page.getByTestId(`health-${id}`)).toBeVisible();
    }
    await expect(owner.page.getByTestId("health-database")).toContainText(
      "Working"
    );
    await expect(owner.page.getByTestId("health-email-adapter")).toContainText(
      "Mock"
    );
  });

  await test.step("5C-E02 the Owner adds a role to an account and removes it again (scenario 32)", async () => {
    await owner.page.getByRole("link", { name: "Users and roles" }).click();
    await expect(owner.page).toHaveURL(/\/admin\/users$/);
    const row = await findUser(owner.page, "picker@example.test");
    await expect(row.getByTestId("role-cap_report")).toHaveCount(0);
    await row
      .getByLabel("Add a role to", { exact: false })
      .selectOption({ label: "Report capability" });
    await row.getByRole("button", { name: /Add role to/ }).click();
    await expect(row.getByTestId("role-cap_report")).toBeVisible();
    await expect(row.getByTestId("role-staff_picker_packer")).toBeVisible();
    // Removing asks first; keeping it changes nothing.
    await row
      .getByRole("button", { name: /Remove Report capability from/ })
      .click();
    await row.getByRole("button", { name: "Keep it" }).click();
    await expect(row.getByTestId("role-cap_report")).toBeVisible();
    await row
      .getByRole("button", { name: /Remove Report capability from/ })
      .click();
    await row.getByRole("button", { name: "Yes, remove it" }).click();
    await expect(row.getByTestId("role-cap_report")).toHaveCount(0);
    await expect(row.getByTestId("role-staff_picker_packer")).toBeVisible();
  });

  await test.step("5C-E03 a customer account is offered no staff role (scenario 32)", async () => {
    const row = await findUser(owner.page, "customer-a@example.test");
    await expect(row.getByTestId("role-customer")).toBeVisible();
    await expect(row.getByLabel("Add a role to", { exact: false })).toHaveCount(
      0
    );
    // A staff account is not offered the customer role.
    const staff = await findUser(owner.page, "picker@example.test");
    const options = await staff
      .getByLabel("Add a role to", { exact: false })
      .locator("option")
      .allTextContents();
    expect(options).not.toContain("Customer");
    expect(options).toContain("Owner");
  });

  await test.step("5C-E04 nobody edits their own roles", async () => {
    const row = await findUser(owner.page, "owner@example.test");
    await expect(row).toContainText("You");
    await expect(row.getByRole("button", { name: /Remove/ })).toHaveCount(0);
    await expect(row.getByLabel("Add a role to", { exact: false })).toHaveCount(
      0
    );
  });

  const admin = await asStaff(browser, "admin@example.com");

  await test.step("5C-E05 Admin cannot give or remove the Owner role (scenario 32)", async () => {
    await admin.page.goto("/admin/users");
    const picker = await findUser(admin.page, "picker@example.test");
    const options = await picker
      .getByLabel("Add a role to", { exact: false })
      .locator("option")
      .allTextContents();
    expect(options).not.toContain("Owner");
    expect(options).toContain("Admin");
    const ownerRow = await findUser(admin.page, "owner@example.test");
    await expect(ownerRow.getByTestId("role-owner")).toBeVisible();
    await expect(
      ownerRow.getByRole("button", { name: /Remove Owner/ })
    ).toHaveCount(0);
    // Admin sees the status panel too.
    await admin.page.getByRole("link", { name: "Health", exact: true }).click();
    await expect(admin.page.getByTestId("health-database")).toContainText(
      "Working"
    );
  });

  await test.step("5C-E06 other staff do not see Admin & Health or Users (scenario 32)", async () => {
    const staff = await asStaff(browser, "staff@example.com");
    await expect(
      staff.page.getByRole("link", { name: "Admin & Health" })
    ).toHaveCount(0);
    await staff.page.goto("/admin/users");
    await expect(staff.page).toHaveURL(/\/no-access$/);
    await staff.context.close();
  });

  await test.step("5C-E07 both screens fit 375, 768 and 1280 pixel widths", async () => {
    for (const size of [
      { width: 375, height: 800 },
      { width: 768, height: 900 },
      { width: 1280, height: 900 }
    ]) {
      const narrow = await asStaff(browser, "owner@example.com", size);
      await narrow.page.goto("/admin/health");
      await expect(narrow.page.getByTestId("health-database")).toBeVisible();
      await noHorizontalScroll(narrow.page);
      await narrow.page.goto("/admin/users");
      await expect(narrow.page.getByTestId("user-row").first()).toBeVisible();
      await noHorizontalScroll(narrow.page);
      await narrow.context.close();
    }
  });

  await test.step("5C-E08 the roles screen works from the keyboard", async () => {
    await owner.page.goto("/admin/users");
    const row = await findUser(owner.page, "picker@example.test");
    const select = row.getByLabel("Add a role to", { exact: false });
    await select.focus();
    await owner.page.keyboard.press("ArrowDown");
    await owner.page.keyboard.press("ArrowDown");
    const chosen = await select.inputValue();
    expect(chosen).not.toBe("");
    await owner.page.keyboard.press("Tab");
    await expect(
      row.getByRole("button", { name: /Add role to/ })
    ).toBeFocused();
    await owner.page.keyboard.press("Enter");
    await expect(row.getByTestId(`role-${chosen}`)).toBeVisible();
    const remove = row.getByRole("button", { name: /^Remove .* from/ });
    await row
      .getByTestId(`role-${chosen}`)
      .locator("..")
      .getByRole("button", { name: /Remove/ })
      .focus();
    await owner.page.keyboard.press("Enter");
    await owner.page.getByRole("button", { name: "Yes, remove it" }).focus();
    await owner.page.keyboard.press("Enter");
    await expect(row.getByTestId(`role-${chosen}`)).toHaveCount(0);
    expect(await remove.count()).toBeGreaterThanOrEqual(1);
  });

  await owner.context.close();
  await admin.context.close();
});
