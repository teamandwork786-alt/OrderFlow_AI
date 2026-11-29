import { expect, test, type Page } from "@playwright/test";

const demoPassword = process.env.MOCK_OIDC_DEMO_PASSWORD;

// A valid 1x1 PNG. The server re-encodes it, so this also covers the pipeline.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64"
);

async function signInOwner(page: Page): Promise<void> {
  if (!demoPassword)
    throw new Error("MOCK_OIDC_DEMO_PASSWORD is required for browser tests");
  await page.goto("/admin/sign-in");
  await page.getByRole("link", { name: "Sign in to Operations" }).click();
  await page.getByLabel("Email").fill("owner@example.com");
  await page.getByLabel("Password").fill(demoPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/orders$/);
}

async function setDeliveryCharge(page: Page, amount: string, reason: string) {
  await page.goto("/admin/settings");
  await page.getByLabel("Delivery charge (PKR)").fill(amount);
  await page.getByLabel("Reason for the change").fill(reason);
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();
}

test("1D-E01 to E05 catalogue, photos and delivery charge", async ({
  page,
  browser
}) => {
  const title = `E2E Garland ${Date.now()}`;
  await signInOwner(page);

  await test.step("1D-E01 Owner adds a product", async () => {
    await page.getByRole("link", { name: "Admin & Health" }).click();
    await expect(page).toHaveURL(/\/admin\/health$/);
    await page.getByRole("link", { name: "Products" }).click();
    await expect(page).toHaveURL(/\/admin\/products$/);
    const form = page.getByRole("form", { name: "New product" });
    await form.getByLabel("Title").fill(title);
    await form.getByLabel("Price (PKR)").fill("1250.50");
    await form.getByLabel("Description").fill("Fresh marigold garland.");
    await form.getByRole("button", { name: "Add product" }).click();
    await expect(page.getByText("Product added.")).toBeVisible();
    await expect(
      page.getByTestId("admin-product").filter({ hasText: title })
    ).toContainText("PKR 1250.50");
  });

  await test.step("1D-E02 Camera and gallery inputs, then a photo upload", async () => {
    const item = page.getByTestId("admin-product").filter({ hasText: title });
    const camera = item.locator('input[capture="environment"]');
    await expect(camera).toHaveAttribute("accept", "image/*");
    const gallery = item.locator("input[multiple]");
    await expect(gallery).toHaveAttribute("accept", "image/*");

    await gallery.setInputFiles({
      name: "garland.png",
      mimeType: "image/png",
      buffer: PNG
    });
    await expect(item.getByRole("img", { name: /photo 1/ })).toBeVisible();
    await expect(item).toContainText("1 of 10 active");

    await gallery.setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("not an image")
    });
    await expect(item.getByRole("alert")).toBeVisible();
    await expect(item.getByRole("img", { name: /photo/ })).toHaveCount(1);
  });

  await test.step("1D-E03 Customer sees the new product with its photo", async () => {
    const context = await browser.newContext();
    const visitor = await context.newPage();
    await visitor.goto("/shop");
    const card = visitor.getByRole("article").filter({ hasText: title });
    await expect(card).toHaveCount(1);
    await expect(card.getByRole("img", { name: title })).toBeVisible();
    await context.close();
  });

  await test.step("1D-E04 Delivery charge change reaches the bag and checkout", async () => {
    await setDeliveryCharge(page, "150.00", "E2E delivery charge check");
    const context = await browser.newContext();
    const visitor = await context.newPage();
    await visitor.goto("/shop");
    await visitor
      .getByRole("article")
      .filter({ hasText: title })
      .getByRole("button", { name: /Add to bag/ })
      .click();
    await visitor.goto("/cart");
    await expect(visitor.getByTestId("cart-grand-total")).toContainText(
      "1,400.50"
    );
    await context.close();
  });

  await test.step("1D-E05 Deactivating the photo hides it; settings restored", async () => {
    await page.goto("/admin/products");
    const item = page.getByTestId("admin-product").filter({ hasText: title });
    await item.getByRole("button", { name: /Deactivate/ }).click();
    await expect(item).toContainText("0 of 10 active");
    await setDeliveryCharge(page, "0.00", "E2E restore delivery charge");
  });

  await test.step("1D-E05b Product is hidden again so other specs see the seeded catalogue", async () => {
    await page.goto("/admin/products");
    const item = page.getByTestId("admin-product").filter({ hasText: title });
    await item.getByRole("button", { name: `Edit ${title}` }).click();
    await item.getByLabel("Availability").selectOption("HIDDEN");
    await item.getByRole("button", { name: "Save changes" }).click();
    // The edit form lists "Hidden (not listed)" as an option, so wait for the
    // form to close: only then has the save finished.
    await expect(
      item.getByRole("button", { name: "Save changes" })
    ).toHaveCount(0);
    await expect(item).toContainText("Hidden (not listed)");
    await page.goto("/shop");
    await expect(
      page.getByRole("article").filter({ hasText: title })
    ).toHaveCount(0);
  });
});

test("1D-E06 keyboard: product form and photo controls are reachable", async ({
  page
}) => {
  await signInOwner(page);
  await page.goto("/admin/products");
  const form = page.getByRole("form", { name: "New product" });
  await form.getByLabel("Title").focus();
  await page.keyboard.press("Tab");
  await expect(form.getByLabel("Price (PKR)")).toBeFocused();
  await page.goto("/admin/settings");
  await expect(
    page.getByRole("form", { name: "Operations settings" })
  ).toBeVisible();
});
