import { expect, test } from "@playwright/test";
import { newBlankMap, signUp, waitForSaved } from "./helpers";

test("two people edit the same map at once and see each other's changes", async ({ browser }) => {
  const owner = await (await browser.newContext()).newPage();
  const friend = await (await browser.newContext()).newPage();
  await signUp(owner);
  const friendAccount = await signUp(friend);
  const mapId = await newBlankMap(owner);
  await waitForSaved(owner).catch(() => {});

  // The owner shares the map with the friend's email.
  await owner.getByRole("button", { name: "Map menu" }).click();
  await owner.getByRole("menuitem", { name: /Share with people/ }).click();
  const dialog = owner.getByRole("dialog", { name: "Share with people" });
  await dialog.getByLabel("Email").fill(friendAccount.email);
  await dialog.getByRole("button", { name: "Share" }).click();
  await expect(dialog.getByText(friendAccount.email)).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();

  // The friend hears about it, and it shows up under "Shared with me", open for editing.
  await friend.goto("/maps?view=shared");
  await friend.getByRole("button", { name: "Notifications (1 unread)" }).click();
  await expect(friend.getByRole("menuitem", { name: /shared a map with you/ })).toBeVisible();
  await friend.keyboard.press("Escape");
  await friend
    .getByRole("link", { name: /Untitled map/ })
    .first()
    .click();
  await expect(friend).toHaveURL(new RegExp(mapId));
  await expect(friend.getByRole("application")).toBeVisible();

  // Each sees the other is here.
  await expect(owner.getByRole("group", { name: /Also here/ })).toBeVisible({ timeout: 10_000 });
  await expect(friend.getByRole("group", { name: /Also here/ })).toBeVisible();

  // Both add a topic at the same time; both end up with both topics.
  await owner.getByRole("application").focus();
  await owner.keyboard.press("Tab");
  await owner.getByLabel("Topic text").fill("From owner");
  await friend.getByRole("application").focus();
  await friend.keyboard.press("Tab");
  await friend.getByLabel("Topic text").fill("From friend");
  await owner.keyboard.press("Enter");
  await friend.keyboard.press("Enter");

  for (const page of [owner, friend]) {
    await expect(page.getByText("From owner", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("From friend", { exact: true })).toBeVisible({ timeout: 15_000 });
  }
  await waitForSaved(owner);
  await waitForSaved(friend);
  // And it stuck: a fresh load has both.
  await owner.reload();
  await expect(owner.getByText("From owner", { exact: true })).toBeVisible();
  await expect(owner.getByText("From friend", { exact: true })).toBeVisible();
});
