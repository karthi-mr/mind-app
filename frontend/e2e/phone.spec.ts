import { createHmac } from "node:crypto";
import { devices, expect, test } from "@playwright/test";
import { expectAccessible, newBlankMap, signUp } from "./helpers";

test.describe("on a phone", () => {
  const { defaultBrowserType: _, ...phone } = devices["Pixel 7"];
  test.use(phone);

  test("builds a map by touch, and nothing runs off the screen", async ({ page }) => {
    await signUp(page);
    const fits = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(await fits()).toBe(true);
    await page.getByRole("button", { name: "Menu", exact: true }).tap();
    await expect(page.getByRole("button", { name: "My tasks" })).toBeInViewport();
    await expectAccessible(page);
    await page.getByRole("button", { name: "My tasks" }).tap();
    await expect(page.getByRole("button", { name: "Calendar" })).toBeHidden();

    await page.goto("/maps");
    await newBlankMap(page);
    expect(await fits()).toBe(true);
    // The central topic starts selected or not, depending on the view: tap it to be sure.
    await page.locator("[data-topic-id]").first().tap();
    const bar = page.getByRole("toolbar", { name: "Touch editing" });
    await bar.getByRole("button", { name: "Add a subtopic" }).tap();
    await page.getByLabel("Topic text").fill("Made by touch");
    await page.keyboard.press("Enter");
    await expect(page.getByText("Made by touch", { exact: true })).toBeInViewport();

    // Double tap opens the text editor, and it stays open.
    const topic = page.locator("[data-topic-id]", { hasText: "Made by touch" });
    await topic.tap();
    await topic.tap();
    await expect(page.getByLabel("Topic text")).toBeFocused();
    await page.getByLabel("Topic text").fill("Changed by touch");
    await page.keyboard.press("Enter");

    await bar.getByRole("button", { name: "Topic details" }).tap();
    await expect(page.getByRole("complementary", { name: "Inspector" })).toBeInViewport();
    await expectAccessible(page);
    await page.getByRole("button", { name: "Hide inspector" }).first().tap();
    // The saved message has no room up here; a reload shows whether it was kept.
    await page.waitForTimeout(3000);
    await page.reload();
    await expect(page.getByText("Changed by touch", { exact: true })).toBeVisible();
  });
});

test("the top bar keeps the map's title readable at every width", async ({ page }) => {
  await signUp(page);
  await newBlankMap(page);
  for (const width of [390, 768, 1024, 1279, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const bar = await page.locator("header").evaluate((el) => ({
      overflow: el.scrollWidth - el.clientWidth,
      title: el.querySelector("input")!.getBoundingClientRect().width,
    }));
    expect(bar.overflow, `overflow at ${width}`).toBeLessThanOrEqual(0);
    expect(bar.title, `title at ${width}`).toBeGreaterThan(90);
  }
});

/** The authenticator app's side of RFC 6238. */
function totp(secret: string, offset = 0): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret].map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + offset));
  const mac = createHmac("sha1", key).update(counter).digest();
  const at = mac[mac.length - 1]! & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

test("two-step sign-in, from setup to a recovery code", async ({ page }) => {
  const { email, password } = await signUp(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Set up" }).click();
  const section = page.getByRole("region", { name: "Two-step sign-in" });
  await section.getByLabel("Your password").fill(password);
  await section.getByRole("button", { name: "Continue" }).click();
  await expect(section.getByAltText(/QR code/)).toBeVisible();
  await expectAccessible(page);
  const secret = (await section.locator("code").innerText()).replace(/\s/g, "");
  await section.getByLabel("6-digit code").fill(totp(secret, -1));
  await section.getByRole("button", { name: "Turn on" }).click();
  const recovery = await section.getByRole("listitem").first().innerText();
  await section.getByRole("button", { name: "I've saved them" }).click();
  await expect(section.getByText("10 recovery codes left.")).toBeVisible();

  const signIn = async (code: string) => {
    await page.context().clearCookies();
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByLabel("Code").fill(code);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/maps$/);
  };
  await signIn(totp(secret));
  await signIn(recovery);
});
