import { expect, test } from "@playwright/test";
import { expectAccessible, newBlankMap, signUp, waitForSaved } from "./helpers";

test("import an outline as a new map", async ({ page }) => {
  await signUp(page);
  const chooser = page.waitForEvent("filechooser");
  await page
    .getByRole("button", { name: /Import/ })
    .first()
    .click();
  await (
    await chooser
  ).setFiles({
    name: "Trip.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Trip\n\n- Flights\n- Hotel\n  - Booking\n"),
  });
  await expect(page).toHaveURL(/\/maps\/[0-9a-f-]{36}/);
  await expect(page.getByText("Flights", { exact: true })).toBeVisible();
  await expect(page.getByText("Booking", { exact: true })).toBeVisible();
});

test("share a read-only link that works signed out", async ({ page, browser }) => {
  await signUp(page);
  await newBlankMap(page);
  await page.getByRole("application").focus();
  await page.keyboard.press("Tab");
  await page.getByLabel("Topic text").fill("Shared idea");
  await page.keyboard.press("Enter");
  await waitForSaved(page);

  await page.getByRole("button", { name: "Map menu" }).click();
  await page.getByRole("menuitem", { name: "Share link…" }).click();
  await page.getByRole("button", { name: "Create link and copy it" }).click();
  const url = await page.getByLabel("Share link").first().inputValue();
  expect(url).toMatch(/\/s\//);

  const visitor = await browser.newContext();
  const view = await visitor.newPage();
  await view.goto(url);
  await expect(view.getByText("Shared idea", { exact: true })).toBeVisible();
  await expectAccessible(view);
  await visitor.close();
});

test("trash, restore and empty the trash", async ({ page }) => {
  await signUp(page);
  await newBlankMap(page);
  await page.getByLabel("Map title").fill("Throwaway");
  await page.getByLabel("Map title").press("Enter");
  await page.getByRole("link", { name: "Back to all maps" }).click();

  await page.getByRole("button", { name: "Actions for Throwaway" }).click();
  await page.getByRole("menuitem", { name: /Move to trash/ }).click();
  await page.getByRole("button", { name: "Trash", exact: true }).click();
  await expect(page.getByText("Throwaway", { exact: true })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Actions for Throwaway" }).click();
  await page.getByRole("menuitem", { name: "Restore" }).click();
  await expect(page.getByText("Throwaway", { exact: true })).toBeHidden();

  await page.getByRole("button", { name: "All maps", exact: true }).click();
  await page.getByRole("button", { name: "Actions for Throwaway" }).click();
  await page.getByRole("menuitem", { name: /Move to trash/ }).click();
  await page.getByRole("button", { name: "Trash", exact: true }).click();
  await page.getByRole("button", { name: "Empty trash", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Empty trash" }).click();
  await expect(page.getByText("Throwaway", { exact: true })).toBeHidden();
});
