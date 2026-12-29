import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { expect, type Page, test } from "@playwright/test";
import { expectAccessible, newBlankMap, signUp, waitForSaved } from "./helpers";

// A pretend microphone, so voice notes can be recorded.
test.use({
  launchOptions: {
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  },
});

async function addTopics(page: Page, ...titles: string[]) {
  await page.getByRole("application").focus();
  await page.keyboard.press("Tab");
  for (const [i, title] of titles.entries()) {
    if (i) await page.keyboard.press("Enter");
    await page.getByLabel("Topic text").fill(title);
    await page.keyboard.press("Enter");
  }
}

/** Everything drawn on a PDF's pages, with its compressed parts opened up. */
function pdfContent(path: string): string {
  const raw = readFileSync(path);
  const out: string[] = [];
  let at = 0;
  for (;;) {
    const start = raw.indexOf("stream\n", at);
    if (start < 0) break;
    const end = raw.indexOf("endstream", start);
    try {
      out.push(inflateSync(raw.subarray(start + 7, end)).toString("latin1"));
    } catch {
      /* not a compressed stream */
    }
    at = end + 9;
  }
  return out.join("\n");
}

test("custom fields, table, linked tasks, and a PDF with real text", async ({ page }) => {
  await signUp(page);
  await newBlankMap(page);
  await addTopics(page, "Design", "Build", "வணக்கம்");

  await page.keyboard.press("Control+Alt+6");
  await page.getByRole("button", { name: "Fields…" }).click();
  await page.getByLabel("New field name").fill("Cost");
  await page.getByLabel("New field type").selectOption("number");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByLabel("Cost of Design").fill("1200");
  await page.getByLabel("Cost of Design").press("Enter");
  await page.getByLabel("Cost of Build").fill("300");
  await page.getByLabel("Cost of Build").press("Enter");
  await expect(page.getByText("Σ 1,500", { exact: true })).toBeVisible();
  await page.getByLabel("Start date of Design").fill("2026-01-05");
  await page.getByLabel("Due date of Design").fill("2026-01-06");
  await page.getByLabel("Start date of Build").fill("2026-01-07");
  await page.getByLabel("Due date of Build").fill("2026-01-08");
  await expectAccessible(page);

  // Build waits for Design.
  await page.getByLabel("Title of Build").focus();
  await page.locator("#mf-task-waits").selectOption({ label: "Design" });
  await page.keyboard.press("Escape");
  await page.locator("[data-main-view]").focus();
  await page.keyboard.press("Control+Alt+3");
  await expect(page.locator("[data-gantt-link]")).toHaveCount(1);
  await expectAccessible(page);
  await waitForSaved(page);
  // An equation, which has to become a picture, mustn't cost the rest of the PDF its text.
  const id = /maps\/([0-9a-f-]+)/.exec(page.url())![1];
  const [first] = await (await page.request.get(`/api/maps/${id}/sheets`)).json();
  const { content, revision } = await (await page.request.get(`/api/sheets/${first.id}`)).json();
  content.topics.t_root.equation = "\\frac{a}{b}";
  const put = await page.request.put(`/api/sheets/${first.id}`, { data: { content, revision } });
  expect(put.status()).toBe(200);
  await page.reload();
  await expect(page.getByText("Cost: 1,200")).toBeVisible();

  const save = async (format: RegExp) => {
    await page.getByRole("button", { name: "Map menu" }).click();
    await page.getByRole("menuitem", { name: /^Export/ }).click();
    await page.getByRole("dialog").getByLabel(format).click();
    const download = page.waitForEvent("download");
    await page.getByRole("dialog").getByRole("button", { name: "Export", exact: true }).click();
    const file = await download;
    await expect(page.getByRole("dialog")).toBeHidden();
    return { name: file.suggestedFilename(), path: await file.path() };
  };
  const pdf = await save(/^PDF/);
  const drawn = pdfContent(pdf.path);
  expect(drawn).toContain("Design");
  expect(drawn).toContain("Build");
  await expect(page.getByText(/left out/)).toBeHidden();
  // Tamil isn't in PDF's own fonts: it's there as a small picture instead.
  expect(readFileSync(pdf.path).toString("latin1")).toContain("/Subtype /Image");
  const word = await save(/^Word/);
  expect(word.name).toMatch(/\.docx$/);
  expect(readFileSync(word.path).subarray(0, 2).toString()).toBe("PK");
});

test("study a branch as flashcards", async ({ page }) => {
  await signUp(page);
  await newBlankMap(page);
  await addTopics(page, "Nucleus", "Membrane");
  await page.getByRole("button", { name: "Study", exact: true }).click();
  const study = page.getByRole("dialog", { name: /^Study/ });
  if (await study.getByText("Nothing to study here yet").isVisible()) {
    // The last topic was selected and has nothing under it: study the whole sheet.
    await page.keyboard.press("Escape");
    await page.locator('[data-topic-id="t_root"]').click();
    await page.getByRole("button", { name: "Study", exact: true }).click();
  }
  await expect(study.getByText("2 things to remember.")).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press("Space");
  await expect(study.getByText("Nucleus")).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press("2");
  await expect(study.getByText("Done for now")).toBeVisible();
});

test("record a voice note and play it", async ({ page }) => {
  await signUp(page);
  await newBlankMap(page);
  await addTopics(page, "Idea");
  await page.getByRole("button", { name: "Record a voice note" }).click();
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: /Stop and save/ }).click();
  const player = page.locator("audio");
  await expect(player).toBeVisible();
  const played = await player.evaluate(async (el: HTMLAudioElement) => {
    el.muted = true;
    await el.play();
    await new Promise((r) => setTimeout(r, 500));
    return el.currentTime;
  });
  expect(played).toBeGreaterThan(0);
  await waitForSaved(page);
});

test("clip a page while signed out", async ({ page, browser }) => {
  const { email, password } = await signUp(page);
  const other = await (await browser.newContext()).newPage();
  await other.goto("/clip#t=Good%20page&u=https%3A%2F%2Fexample.com%2F&s=Chosen%20words");
  await other.getByLabel("Email").fill(email);
  await other.getByLabel("Password").fill(password);
  await other.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(other.getByLabel("Title")).toHaveValue("Good page");
  await expectAccessible(other);
  await other.getByRole("button", { name: "Save clip" }).click();
  await other.getByRole("link", { name: "Open the map" }).click();
  await expect(other.getByText("Good page", { exact: true })).toBeVisible();
  await other.context().close();
});

test("add a passkey, sign in with it, remove it", async ({ page }) => {
  const { password } = await signUp(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await page.goto("/settings");
  await page.getByRole("button", { name: "Add a passkey" }).click();
  await page.getByLabel("Name", { exact: true }).last().fill("Test laptop");
  await page.getByLabel("Your password").last().fill(password);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Test laptop")).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: /^Account menu/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(page).toHaveURL(/\/maps$/);

  await page.goto("/settings");
  await page.getByRole("button", { name: "Remove Test laptop" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("list", { name: "Your passkeys" })).toBeHidden();
});

test("find words inside an attached file", async ({ page }) => {
  await signUp(page);
  await newBlankMap(page);
  await addTopics(page, "Paperwork");
  await page.getByLabel("Choose files to attach").setInputFiles({
    name: "lease.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("The landlord repaints the flat every spring."),
  });
  await expect(page.getByTitle("lease.txt")).toBeVisible();
  await waitForSaved(page);
  await page.goto("/maps");
  await page.getByLabel("Search maps").fill("repaints");
  const hit = page.getByRole("link", { name: /lease\.txt/ });
  await expect(hit).toContainText("landlord");
  await expectAccessible(page);
  await hit.click();
  await expect(page.getByTitle("lease.txt")).toBeVisible();
});

test("workload by person, and handing a task over", async ({ page }) => {
  await signUp(page);
  await newBlankMap(page);
  await addTopics(page, "Paint", "Tile");
  const today = new Date().toISOString().slice(0, 10);
  await page.keyboard.press("Control+Alt+6");
  for (const [title, who] of [
    ["Paint", "Asha"],
    ["Tile", "Ravi"],
  ] as const) {
    await page.getByLabel(`Due date of ${title}`).fill(today);
    await page.getByLabel(`Assignee of ${title}`).fill(who);
    await page.getByLabel(`Assignee of ${title}`).press("Enter");
  }
  await waitForSaved(page);
  await page.goto("/maps");
  await page.getByRole("button", { name: "Workload" }).click();
  await page.getByLabel("Tasks in a full week").fill("1");
  await page.getByRole("button", { name: "Ravi, This week: 1 task, full" }).click();
  await expectAccessible(page);
  await page.getByLabel("Assigned to: Tile").selectOption("Asha");
  await expect(
    page.getByRole("button", { name: "Asha, This week: 2 tasks, too much" }),
  ).toBeVisible();
  await expectAccessible(page);
});
