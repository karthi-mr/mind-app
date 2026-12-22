import { expect, test } from "@playwright/test";
import { expectAccessible, newBlankMap, signUp, waitForSaved } from "./helpers";

test("installs as an app, and opens a map seen before without a connection", async ({
  page,
  context,
}) => {
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ name: "MindForge", display: "standalone", start_url: "/maps" });

  await signUp(page);
  const mapId = await newBlankMap(page);
  await page.getByRole("application").focus();
  await page.keyboard.press("Tab");
  await page.getByLabel("Topic text").fill("Packing list");
  await page.keyboard.press("Enter");
  await waitForSaved(page);

  // Once the service worker is in charge, opening the map keeps a copy of it.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await expect(page.getByText("Packing list", { exact: true })).toBeVisible();
  const kept = await page.evaluate(async () => {
    const cache = await caches.open("mf-data");
    return (await cache.keys()).map((r) => new URL(r.url).pathname);
  });
  expect(kept).toContain(`/api/maps/${mapId}`);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Packing list", { exact: true })).toBeVisible();
  await context.setOffline(false);

  // Signing out forgets the copy.
  await page.goto("/maps");
  await page.getByRole("button", { name: /Account menu/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect
    .poll(() => page.evaluate(async () => (await caches.keys()).includes("mf-data")))
    .toBe(false);
});

test("My tasks lists tasks from every map, and ticks them done", async ({ page }) => {
  await signUp(page);
  await newBlankMap(page);
  await page.getByRole("application").focus();
  await page.keyboard.press("Tab");
  await page.getByLabel("Topic text").fill("Book the venue");
  await page.keyboard.press("Enter");

  // Give it a due date of today in the inspector's Topic tab.
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  if (!(await inspector.isVisible()))
    await page.getByRole("button", { name: "Show inspector" }).click();
  await inspector.getByRole("tab", { name: "Topic" }).click();
  await inspector.getByRole("button", { name: /add task info/i }).click();
  const today = await page.evaluate(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  await inspector.getByLabel("Due").fill(today);
  await waitForSaved(page);

  await page.goto("/maps?tasks=1");
  const todayList = page.getByRole("list", { name: "Today" });
  await expect(todayList.getByText("Book the venue")).toBeVisible();
  await expectAccessible(page);
  await todayList.getByRole("checkbox", { name: "Mark done: Book the venue" }).check();
  await expect(page.getByText("Book the venue")).toHaveCount(0);

  // It's done in the map itself, too.
  await page.getByLabel("Show done").check();
  await page.getByRole("link", { name: /Book the venue/ }).click();
  await expect(page.getByRole("application")).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Inspector" }).getByRole("checkbox", { name: "Done" }),
  ).toBeChecked();
});
