import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";

const demoPassword = process.env.MOCK_OIDC_DEMO_PASSWORD;
const ownerUrl = process.env.DATABASE_URL_OWNER;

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

/** Paid orders cannot be created through the app until Slice 1F: use a fixture. */
async function insertPaidOrder(name: string, phone: string): Promise<string> {
  if (!ownerUrl)
    throw new Error("DATABASE_URL_OWNER is required for this test");
  const pool = new Pool({ connectionString: ownerUrl });
  try {
    const inserted = await pool.query<{ id: string; order_number: string }>(
      `INSERT INTO orders (public_token, source, recipient_name, recipient_phone,
         delivery_address, lifecycle_status, payment_verified_at,
         subtotal_pkr, delivery_charge_pkr, total_pkr)
       VALUES ($1, 'MANUAL', $2, $3, 'Flat 7, Block B, Clifton, Karachi',
         'PREPARING', now(), 900, 0, 900)
       RETURNING id, order_number`,
      [randomBytes(16).toString("hex"), name, phone]
    );
    const row = inserted.rows[0];
    if (!row) throw new Error("fixture missing");
    for (let step = 1; step <= 5; step += 1) {
      await pool.query(
        `INSERT INTO checklist_steps (order_id, step_number, is_completed, completed_at)
         VALUES ($1, $2, $3, $4)`,
        [row.id, step, step <= 2, step <= 2 ? new Date().toISOString() : null]
      );
    }
    return row.order_number;
  } finally {
    await pool.end();
  }
}

test("1E-E01 to E06 staff queue, manual order, search and scope", async ({
  page,
  browser
}) => {
  const tag = `E2E${randomUUID().slice(0, 6)}`;
  const customerName = `${tag} Walk-in`;
  let manualNumber = "";

  await test.step("1E-E01 Owner enters a manual order", async () => {
    await signInStaff(page, "owner@example.com");
    await page.getByRole("link", { name: "New manual order" }).click();
    await expect(page).toHaveURL(/\/orders\/new$/);
    const form = page.getByRole("form", { name: "New manual order" });
    await form.getByLabel("Customer name").fill(customerName);
    await form.getByLabel("Phone").fill("+923005550101");
    await form
      .getByLabel("Delivery address")
      .fill("Shop 3, Main Bazaar, Lahore");
    await form.getByLabel("Reference (optional").fill("WhatsApp chat");
    await form.getByLabel("Product 1").selectOption({ index: 1 });
    await form.getByLabel("Quantity").fill("2");
    await expect(page.getByTestId("manual-total")).toContainText("Total PKR");
    await form.getByRole("button", { name: "Create order" }).click();
    const done = page
      .getByRole("status")
      .filter({ hasText: "waiting for payment" });
    await expect(done).toBeVisible();
    manualNumber = ((await done.innerText()).match(/OF-\d{6,}/) ?? [""])[0];
    expect(manualNumber).toMatch(/^OF-/);
  });

  await test.step("1E-E02 Owner finds it under Awaiting payment, not under Pending", async () => {
    await page.goto("/orders");
    await page.getByLabel("Search by order number or customer name").fill(tag);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.getByTestId("queue-row")).toHaveCount(0);
    await page.getByTestId("view-flags").click();
    await page.getByRole("button", { name: "Awaiting payment" }).click();
    const row = page.getByTestId("queue-row").filter({ hasText: manualNumber });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Awaiting payment");
    await expect(row).toContainText("Pending payment");
    await expect(row).toContainText("0 of 5");
    await expect(row).toContainText("Manual");
    await row.click();
    await expect(
      page.getByRole("heading", { name: manualNumber })
    ).toBeVisible();
    await expect(page.getByText("Shop 3, Main Bazaar, Lahore")).toBeVisible();
    await expect(page.getByText("WhatsApp chat")).toBeVisible();
  });

  const paidNumber = await insertPaidOrder(`${tag} Paid`, "+923005550202");

  await test.step("1E-E03 Staff never see the unpaid order or the Owner-only controls", async () => {
    const context = await browser.newContext();
    const staff = await context.newPage();
    await signInStaff(staff, "staff@example.com");
    await expect(
      staff.getByRole("link", { name: "New manual order" })
    ).toHaveCount(0);
    await staff.getByTestId("view-flags").click();
    await expect(
      staff.getByRole("button", { name: "Awaiting payment" })
    ).toHaveCount(0);
    await expect(staff.getByRole("button", { name: "Cancelled" })).toHaveCount(
      0
    );
    await staff
      .getByLabel("Search by order number or customer name")
      .fill(manualNumber);
    await staff.getByRole("button", { name: "Search", exact: true }).click();
    await expect(staff.getByText("No orders to show here.")).toBeVisible();
    await context.close();
  });

  await test.step("1E-E04 Staff see the paid order with status, progress and detail", async () => {
    const context = await browser.newContext();
    const staff = await context.newPage();
    await signInStaff(staff, "staff@example.com");
    await staff.getByLabel("Search by order number or customer name").fill(tag);
    await staff.getByRole("button", { name: "Search", exact: true }).click();
    const row = staff.getByTestId("queue-row").filter({ hasText: paidNumber });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Verified");
    await expect(row).toContainText("Preparing");
    await expect(row).toContainText("2 of 5");
    await row.click();
    await expect(
      staff.getByRole("heading", { name: paidNumber })
    ).toBeVisible();
    await expect(
      staff.getByText("Flat 7, Block B, Clifton, Karachi")
    ).toBeVisible();
    await expect(staff.getByText("2 of 5 steps done.")).toBeVisible();
    await context.close();
  });

  await test.step("1E-E05 Phone search needs the whole number", async () => {
    const context = await browser.newContext();
    const staff = await context.newPage();
    await signInStaff(staff, "staff@example.com");
    const box = staff.getByLabel("Search by full phone number");
    await box.fill("+92300555020");
    await staff.getByRole("button", { name: "Find by phone" }).click();
    await expect(staff.getByText("No orders to show here.")).toBeVisible();
    await box.fill("+92 300 5550202");
    await staff.getByRole("button", { name: "Find by phone" }).click();
    await expect(
      staff.getByTestId("queue-row").filter({ hasText: paidNumber })
    ).toHaveCount(1);
    expect(staff.url()).not.toContain("5550202");
    await context.close();
  });

  await test.step("1E-E06 Keyboard use and a narrow phone screen", async () => {
    const context = await browser.newContext({
      viewport: { width: 375, height: 800 }
    });
    const staff = await context.newPage();
    await signInStaff(staff, "staff@example.com");
    await staff
      .getByLabel("Search by order number or customer name")
      .fill(paidNumber);
    await staff.keyboard.press("Enter");
    const row = staff.getByTestId("queue-row").filter({ hasText: paidNumber });
    await expect(row).toHaveCount(1);
    const overflow = () =>
      staff.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth
      );
    expect(await overflow()).toBe(false);
    await row.focus();
    await staff.keyboard.press("Enter");
    await expect(
      staff.getByRole("heading", { name: paidNumber })
    ).toBeVisible();
    // On a narrow screen the detail replaces the queue.
    await expect(
      staff.getByRole("heading", { name: "Orders", exact: true })
    ).toBeHidden();
    expect(await overflow()).toBe(false);
    await staff.getByRole("link", { name: "Back to the queue" }).click();
    await expect(
      staff.getByRole("heading", { name: "Orders", exact: true })
    ).toBeVisible();
    await context.close();
  });
});

test("1E-E07 initial queue render with 100 active orders is under 3 seconds (opt-in)", async ({
  page
}) => {
  test.skip(
    process.env.E2E_PERF !== "1",
    "Adds 100 synthetic orders to the database; run with E2E_PERF=1."
  );
  const tag = `E2EPERF${randomUUID().slice(0, 6)}`;
  for (let index = 0; index < 100; index += 1) {
    await insertPaidOrder(`${tag} ${index}`, "+923005550303");
  }
  await signInStaff(page, "staff@example.com");
  const started = Date.now();
  await page.goto("/orders");
  await expect(page.getByTestId("queue-row").first()).toBeVisible();
  const elapsed = Date.now() - started;
  console.log(`1E-E07 initial queue render: ${elapsed} ms (first page of 25)`);
  expect(elapsed).toBeLessThan(3000);
});
