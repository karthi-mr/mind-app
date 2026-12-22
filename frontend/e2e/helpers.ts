import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

let counter = 0;

/** A fresh account for each test, so tests never depend on each other. */
export async function signUp(page: Page): Promise<{ email: string; password: string }> {
  const email = `e2e-${process.pid}-${Date.now()}-${counter++}@example.com`;
  const password = "e2e-password-123";
  await page.goto("/register");
  await page.getByLabel("Name").fill("E2E Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/maps$/);
  return { email, password };
}

/** Creates a blank map from the dashboard and waits for the editor. */
export async function newBlankMap(page: Page): Promise<string> {
  await page.getByRole("button", { name: "New map" }).first().click();
  await page.getByRole("tab", { name: "Blank" }).click();
  await page.getByRole("button", { name: "Blank map" }).click();
  await expect(page).toHaveURL(/\/maps\/[0-9a-f-]{36}/);
  await expect(page.getByRole("application")).toBeVisible();
  return page.url().split("/maps/")[1]!.split(/[?#]/)[0]!;
}

/** Waits until autosave reports the map as saved. */
export async function waitForSaved(page: Page): Promise<void> {
  await expect(page.getByRole("status").filter({ hasText: /Saved/ })).toBeVisible({
    timeout: 15_000,
  });
}

/** Fails on serious or critical accessibility problems (WCAG 2 A/AA rules). */
export async function expectAccessible(page: Page, exclude: string[] = []): Promise<void> {
  let builder = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]);
  for (const sel of exclude) builder = builder.exclude(sel);
  const { violations } = await builder.analyze();
  const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(
    serious.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`),
  ).toEqual([]);
}
