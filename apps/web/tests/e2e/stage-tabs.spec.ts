import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const demoPassword = process.env.MOCK_OIDC_DEMO_PASSWORD;

const STAGES = [
  "to_pick",
  "picked",
  "inspected",
  "dispatched",
  "completed"
] as const;
type Tab = (typeof STAGES)[number];

async function signIn(page: Page, email: string): Promise<void> {
  if (!demoPassword)
    throw new Error("MOCK_OIDC_DEMO_PASSWORD is required for browser tests");
  await page.goto("/admin/sign-in");
  await page.getByRole("link", { name: "Sign in to Operations" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(demoPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/orders$/);
}

/** The live count on a stage tab (its `data-count`). */
async function count(page: Page, tab: Tab): Promise<number> {
  const tabButton = page.getByTestId(`view-${tab}`);
  await expect(tabButton).toHaveAttribute("data-count", /^\d+$/);
  return Number(await tabButton.getAttribute("data-count"));
}

async function counts(page: Page): Promise<Record<Tab, number>> {
  const result = {} as Record<Tab, number>;
  for (const tab of STAGES) result[tab] = await count(page, tab);
  return result;
}

test("STG-E01 stage tabs: counts and the row's stage follow checklist work, undo, dispatch and delivery without a reload", async ({
  browser
}) => {
  test.setTimeout(120_000);
  const tag = `E2ES${randomUUID().slice(0, 5)}`;
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 }
  });
  const page = await context.newPage();
  await signIn(page, "owner@example.com");

  await test.step("STG-E01a the five stage tabs replace Pending; Owner keeps Awaiting payment and Cancelled", async () => {
    const views = page.getByRole("group", { name: "Order views" });
    const names = ["To Pick", "Picked", "Inspected", "Dispatched", "Delivered"];
    // Five stages, then Flags.
    await expect(views.getByRole("button")).toHaveCount(6);
    await expect(views.getByRole("button").last()).toHaveAccessibleName(
      "Flags"
    );
    for (const [index, name] of names.entries()) {
      const tab = views.getByRole("button", { name, exact: true });
      await expect(tab).toBeVisible();
      await expect(tab).toHaveAttribute("data-count", /^\d+$/);
      await expect(tab).toHaveAttribute("data-testid", `view-${STAGES[index]}`);
    }
    await expect(page.getByRole("button", { name: "Pending" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Completed" })).toHaveCount(
      0
    );
    await expect(page.getByTestId("view-to_pick")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    // Awaiting payment, Cancelled and the five attention groups live under Flags.
    await expect(
      page.getByRole("button", { name: "Awaiting payment" })
    ).toHaveCount(0);
    await expect(page.getByTestId("attention-PAYMENT_ISSUE")).toHaveCount(0);
    await page.getByTestId("view-flags").click();
    await expect(page.getByTestId("view-flags")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(page.getByTestId("view-flags")).toHaveAttribute(
      "data-count",
      /^\d+$/
    );
    await expect(page.getByTestId("view-to_pick")).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    await expect(page.getByText("Choose a flag above")).toBeVisible();
    const other = page.getByRole("group", {
      name: "Payment and cancellation views"
    });
    await expect(other.getByRole("button")).toHaveText([
      "Awaiting payment",
      "Cancelled"
    ]);
    for (const reason of [
      "PAYMENT_ISSUE",
      "OFFLINE_CONFLICT",
      "SLA_OVERDUE",
      "ADDRESS_CHANGE_REQUEST",
      "STOCK_ISSUE"
    ]) {
      await expect(page.getByTestId(`attention-${reason}`)).toBeVisible();
    }
    await page.getByTestId("view-to_pick").click();
    await expect(page.getByTestId("attention-PAYMENT_ISSUE")).toHaveCount(0);
  });

  let orderNumber = "";
  let before = {} as Record<Tab, number>;
  await test.step("STG-E01b a newly paid order lands in To Pick", async () => {
    before = await counts(page);
    await page.getByRole("link", { name: "New manual order" }).click();
    const form = page.getByRole("form", { name: "New manual order" });
    await form.getByLabel("Customer name").fill(`${tag} Stage`);
    await form.getByLabel("Phone").fill("+923005550606");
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
    await confirm.getByLabel("Reference").fill("CASH-E2E-STG");
    await confirm.getByRole("button", { name: "Confirm payment" }).click();
    await expect(confirm).toHaveCount(0);
    await expect.poll(() => count(page, "to_pick")).toBe(before.to_pick + 1);
    await page
      .getByLabel("Search by order number or customer name")
      .fill(orderNumber);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(
      page.getByTestId("queue-row").filter({ hasText: orderNumber })
    ).toHaveAttribute("data-stage", "to_pick");
  });

  const row = () =>
    page.getByTestId("queue-row").filter({ hasText: orderNumber });
  const mark = async (step: number, action: "Mark" | "Undo") => {
    await page
      .getByRole("button", {
        name: action === "Mark" ? `Mark step ${step} done` : `Undo step ${step}`
      })
      .click();
  };

  await test.step("STG-E01c steps 1 and 2 move it to Picked; undo moves it back", async () => {
    await mark(1, "Mark");
    await expect(row()).toHaveAttribute("data-stage", "to_pick");
    await mark(2, "Mark");
    await expect(row()).toHaveAttribute("data-stage", "picked");
    await expect(row()).toContainText("Picked");
    await expect.poll(() => count(page, "picked")).toBe(before.picked + 1);
    await expect.poll(() => count(page, "to_pick")).toBe(before.to_pick);
    await mark(2, "Undo");
    await expect(row()).toHaveAttribute("data-stage", "to_pick");
    await expect.poll(() => count(page, "to_pick")).toBe(before.to_pick + 1);
    await expect.poll(() => count(page, "picked")).toBe(before.picked);
  });

  await test.step("STG-E01d all five steps move it to Inspected; undoing step 5 returns it to Picked", async () => {
    for (const step of [2, 3, 4, 5]) {
      await mark(step, "Mark");
      await expect(
        page.getByRole("region", { name: "Checklist" })
      ).toContainText(`${step} of 5 steps done`);
    }
    await expect(row()).toHaveAttribute("data-stage", "inspected");
    await expect
      .poll(() => count(page, "inspected"))
      .toBe(before.inspected + 1);
    await mark(5, "Undo");
    await expect(row()).toHaveAttribute("data-stage", "picked");
    await expect.poll(() => count(page, "inspected")).toBe(before.inspected);
    await mark(5, "Mark");
    await expect(row()).toHaveAttribute("data-stage", "inspected");
  });

  await test.step("STG-E01e dispatch moves it to Dispatched, delivery to Delivered", async () => {
    const form = page.getByRole("form", { name: "Dispatch order" });
    await form.getByLabel("Tracking number").fill(`STG-${tag.slice(4)}`);
    await form.getByLabel(/Courier/).fill("TCS");
    await form.getByRole("button", { name: "Dispatch order" }).click();
    await page.getByRole("button", { name: "Confirm dispatch" }).click();
    await expect(form).toHaveCount(0);
    await expect
      .poll(() => count(page, "dispatched"))
      .toBe(before.dispatched + 1);
    await expect.poll(() => count(page, "inspected")).toBe(before.inspected);

    await page.getByRole("button", { name: "Mark as delivered" }).click();
    await expect(
      page.getByRole("form", { name: "Confirm delivery" })
    ).toHaveCount(0);
    await expect
      .poll(() => count(page, "completed"))
      .toBe(before.completed + 1);
    await expect.poll(() => count(page, "dispatched")).toBe(before.dispatched);

    await page.getByTestId("view-completed").click();
    await page
      .getByLabel("Search by order number or customer name")
      .fill(orderNumber);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(row()).toHaveAttribute("data-stage", "delivered");
  });

  await test.step("STG-E01f a picker sees the stage tabs but not Owner-only views", async () => {
    const pickerContext = await browser.newContext();
    const picker = await pickerContext.newPage();
    await signIn(picker, "picker@example.com");
    await expect(
      picker.getByRole("group", { name: "Order views" }).getByRole("button")
    ).toHaveCount(6);
    await expect(picker.getByTestId("view-flags")).toBeVisible();
    await picker.getByTestId("view-flags").click();
    await expect(picker.getByTestId("attention-SLA_OVERDUE")).toBeVisible();
    await expect(
      picker.getByRole("group", { name: "Payment and cancellation views" })
    ).toHaveCount(0);
    await expect(picker.getByTestId("attention-PAYMENT_ISSUE")).toHaveCount(0);
    await pickerContext.close();
  });

  await context.close();
});
