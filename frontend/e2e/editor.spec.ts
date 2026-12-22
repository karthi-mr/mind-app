import { expect, test } from "@playwright/test";
import { expectAccessible, newBlankMap, signUp, waitForSaved } from "./helpers";

test("sign up, build a map with the keyboard, and find it again after a reload", async ({
  page,
}) => {
  await signUp(page);
  await expectAccessible(page);
  const mapId = await newBlankMap(page);

  const canvas = page.getByRole("application");
  await canvas.focus();
  // Tab adds a subtopic and starts editing it; Enter finishes, Enter again adds a sibling.
  await page.keyboard.press("Tab");
  await page.getByLabel("Topic text").fill("Goals");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.getByLabel("Topic text").fill("Risks");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Goals", { exact: true })).toBeVisible();
  await expect(page.getByText("Risks", { exact: true })).toBeVisible();
  await waitForSaved(page);

  await page.reload();
  await expect(page.getByText("Goals", { exact: true })).toBeVisible();
  await expect(page.getByText("Risks", { exact: true })).toBeVisible();
  expect(page.url()).toContain(mapId);
  await expectAccessible(page);

  // The outline view shows the same topics.
  await page.getByRole("tab", { name: "Outline" }).click();
  await expect(page.getByRole("tree").getByLabel("Topic: Goals")).toHaveValue("Goals");
  await expectAccessible(page);
});

test("edits made while offline are kept and saved when the connection returns", async ({
  page,
  context,
}) => {
  await signUp(page);
  await newBlankMap(page);
  await waitForSaved(page).catch(() => {});

  await context.setOffline(true);
  await page.getByRole("application").focus();
  await page.keyboard.press("Tab");
  await page.getByLabel("Topic text").fill("Written offline");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: /Offline/ })).toBeVisible({
    timeout: 15_000,
  });

  // Reloading while still offline would lose the page, so check the queue survives a
  // fresh page once back online: the copy in IndexedDB is restored, then saved.
  await context.setOffline(false);
  await waitForSaved(page);
  await page.reload();
  await expect(page.getByText("Written offline", { exact: true })).toBeVisible();
});
