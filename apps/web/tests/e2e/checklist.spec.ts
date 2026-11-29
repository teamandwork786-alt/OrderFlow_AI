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

async function openOrder(page: Page, orderNumber: string): Promise<void> {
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

test("2A-E01 to E07 checklist, notes, timeline, Admin staff mode, attention", async ({
  browser
}) => {
  // Many staff sign-ins in one flow: allow more than the 60 s default.
  test.setTimeout(240_000);
  const tag = `E2EC${randomUUID().slice(0, 5)}`;
  let orderNumber = "";

  await test.step("2A-E01 Owner creates a manual order and confirms payment so it can be prepared", async () => {
    const { context, page } = await asStaff(browser, "owner@example.com");
    await page.getByRole("link", { name: "New manual order" }).click();
    const form = page.getByRole("form", { name: "New manual order" });
    await form.getByLabel("Customer name").fill(`${tag} Checklist`);
    await form.getByLabel("Phone").fill("+923005550404");
    await form.getByLabel("Delivery address").fill("Shop 9, Mall Road, Lahore");
    await form.getByLabel("Product 1").selectOption({ index: 1 });
    await form.getByRole("button", { name: "Create order" }).click();
    const done = page
      .getByRole("status")
      .filter({ hasText: "waiting for payment" });
    await expect(done).toBeVisible();
    orderNumber = ((await done.innerText()).match(/OF-\d{6,}/) ?? [""])[0];
    await page.getByRole("link", { name: `Open ${orderNumber}` }).click();
    const confirm = page.getByRole("form", { name: "Confirm payment" });
    await confirm.getByLabel("Reference").fill("CASH-E2E-2A");
    await confirm.getByRole("button", { name: "Confirm payment" }).click();
    await expect(
      page.getByRole("form", { name: "Confirm payment" })
    ).toHaveCount(0);
    await context.close();
  });

  await test.step("2A-E02 Picker/Packer: steps unlock in order, undo only the latest, step 4 is read-only", async () => {
    const { context, page } = await asStaff(browser, "picker@example.com");
    await openOrder(page, orderNumber);
    const checklist = page.getByRole("region", { name: "Checklist" });
    await expect(checklist).toContainText("0 of 5 steps done");
    await expect(
      page.getByRole("progressbar", { name: "Checklist progress" }).first()
    ).toHaveAttribute("aria-valuenow", "0");

    // Step 2 is locked until step 1 is done.
    await page.getByTestId("step-2").locator("summary").click();
    await expect(page.getByTestId("step-2")).toContainText(
      "Complete step 1 first"
    );
    await expect(
      page.getByRole("button", { name: "Mark step 2 done" })
    ).toHaveCount(0);

    await page.getByRole("button", { name: "Mark step 1 done" }).click();
    await expect(checklist).toContainText("1 of 5 steps done");
    await expect(
      page.getByTestId("queue-row").filter({ hasText: orderNumber })
    ).toContainText("Preparing");
    await page.getByRole("button", { name: "Mark step 2 done" }).click();
    await expect(checklist).toContainText("2 of 5 steps done");

    // Only the latest step can be undone, then done again.
    await expect(page.getByRole("button", { name: "Undo step 1" })).toHaveCount(
      0
    );
    await page.getByRole("button", { name: "Undo step 2" }).click();
    await expect(checklist).toContainText("1 of 5 steps done");
    await page.getByRole("button", { name: "Mark step 2 done" }).click();
    await expect(checklist).toContainText("2 of 5 steps done");

    // Step 3 belongs to the Inspector: read-only for this profile.
    await expect(page.getByTestId("step-3")).toContainText("Needs inspector");
    await expect(
      page.getByRole("button", { name: "Mark step 3 done" })
    ).toHaveCount(0);
    await context.close();
  });

  await test.step("2A-E03 notes are append-only and the timeline lists what happened", async () => {
    const { context, page } = await asStaff(browser, "picker@example.com");
    await openOrder(page, orderNumber);
    const notes = page.getByRole("region", { name: "Exception notes" });
    await notes
      .getByRole("textbox", { name: /Add a note/ })
      .fill("Frame corner is chipped; photographed.");
    await notes.getByRole("button", { name: "Add note" }).click();
    await expect(
      notes.getByRole("list", { name: "Exception notes" })
    ).toContainText("Frame corner is chipped");
    await expect(
      notes.getByRole("button", { name: /edit|delete/i })
    ).toHaveCount(0);
    const timeline = page.getByRole("region", { name: "Timeline" });
    await expect(timeline).toContainText("Order placed");
    await expect(timeline).toContainText("Payment confirmed manually");
    await expect(timeline).toContainText("Checklist step completed: step 1");
    await expect(timeline).toContainText("Checklist step undone: step 2");
    await expect(timeline).toContainText("Note added");
    await context.close();
  });

  await test.step("2A-E04 Inspector finishes steps 3 to 5 by keyboard; the order is ready for dispatch", async () => {
    const { context, page } = await asStaff(browser, "inspector@example.com");
    await openOrder(page, orderNumber);
    const checklist = page.getByRole("region", { name: "Checklist" });
    await expect(checklist).toContainText("2 of 5 steps done");
    // Steps 1 and 2 belong to the picker: no buttons for them here.
    await expect(page.getByRole("button", { name: "Undo step 2" })).toHaveCount(
      0
    );
    const step3 = page.getByRole("button", { name: "Mark step 3 done" });
    await step3.focus();
    await page.keyboard.press("Enter");
    await expect(checklist).toContainText("3 of 5 steps done");
    const step4 = page.getByRole("button", { name: "Mark step 4 done" });
    await step4.focus();
    await expect(step4).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(checklist).toContainText("4 of 5 steps done");
    const step5 = page.getByRole("button", { name: "Mark step 5 done" });
    await step5.focus();
    await page.keyboard.press("Space");
    await expect(checklist).toContainText("Ready for dispatch");
    await expect(
      page.getByRole("progressbar", { name: "Checklist progress" }).first()
    ).toHaveAttribute("aria-valuenow", "5");
    await context.close();
  });

  await test.step("2A-E05 Admin cannot work the checklist until the Owner turns on Admin staff mode", async () => {
    const admin = await asStaff(browser, "admin@example.com");
    await openOrder(admin.page, orderNumber);
    await expect(
      admin.page.getByRole("button", { name: "Undo step 5" })
    ).toHaveCount(0);
    await admin.page.goto("/admin/settings");
    const modeAsAdmin = admin.page.getByRole("form", {
      name: "Admin staff mode"
    });
    await expect(modeAsAdmin).toContainText("Only the Owner can change this");

    const owner = await asStaff(browser, "owner@example.com");
    await owner.page.goto("/admin/settings");
    const mode = owner.page.getByRole("form", { name: "Admin staff mode" });
    await expect(mode).toContainText("Off");
    await mode
      .getByLabel("Reason for changing Admin staff mode")
      .fill("E2E: cover a busy day");
    await mode
      .getByRole("button", { name: "Turn on Admin staff mode" })
      .click();
    await expect(mode).toContainText("On.");

    await admin.page.goto("/orders");
    await openOrder(admin.page, orderNumber);
    await expect(
      admin.page.getByRole("button", { name: "Undo step 5" })
    ).toBeVisible();

    // Restore the default so other tests start from the same state.
    await mode
      .getByLabel("Reason for changing Admin staff mode")
      .fill("E2E: back to default");
    await mode
      .getByRole("button", { name: "Turn off Admin staff mode" })
      .click();
    await expect(mode).toContainText("Off");
    await admin.context.close();
    await owner.context.close();
  });

  await test.step("2A-E06 Needs attention shows only the groups a profile may see and filters the queue", async () => {
    const picker = await asStaff(browser, "picker@example.com");
    await picker.page.getByTestId("view-flags").click();
    const group = picker.page.getByRole("group", { name: "Needs attention" });
    await expect(group.getByTestId("attention-SLA_OVERDUE")).toBeVisible();
    await expect(group.getByTestId("attention-PAYMENT_ISSUE")).toHaveCount(0);
    await group.getByTestId("attention-SLA_OVERDUE").click();
    await expect(group.getByTestId("attention-SLA_OVERDUE")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(picker.page).toHaveURL(/reason=SLA_OVERDUE/);
    await picker.context.close();

    const owner = await asStaff(browser, "owner@example.com");
    await owner.page.getByTestId("view-flags").click();
    const ownerGroup = owner.page.getByRole("group", {
      name: "Needs attention"
    });
    await expect(
      ownerGroup.getByTestId("attention-PAYMENT_ISSUE")
    ).toBeVisible();
    await expect(ownerGroup.getByTestId("attention-SLA_OVERDUE")).toBeVisible();
    await owner.context.close();
  });

  await test.step("2A-E07 the checklist, notes and timeline fit 375, 768 and 1280 px", async () => {
    for (const width of [375, 768, 1280]) {
      const { context, page } = await asStaff(browser, "owner@example.com", {
        width,
        height: 900
      });
      await openOrder(page, orderNumber);
      await expect(
        page.getByRole("region", { name: "Checklist" })
      ).toBeVisible();
      await expect(
        page.getByRole("region", { name: "Timeline" })
      ).toBeVisible();
      await noHorizontalScroll(page);
      await context.close();
    }
  });
});
