import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { mintSession } from "./mint-session.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const screensDir = path.join(__dirname, "screens");
const BASE = "http://localhost:8082";

const REQUESTOR = "sarah.jenkins@eagles.oc.edu";
const AREA_ADMIN = "athletics.admin@eagles.oc.edu";
const MAINTENANCE = "maint@eagles.oc.edu";

if (!fs.existsSync(screensDir)) {
  fs.mkdirSync(screensDir, { recursive: true });
}

async function saveShot(locator, filename) {
  const outPath = path.join(screensDir, filename);
  const buffer = await locator.screenshot({ type: "png" });
  const optimized = await sharp(buffer)
    .png({ compressionLevel: 9, palette: true, quality: 82 })
    .toBuffer();
  if (optimized.length > 400 * 1024) {
    const resized = await sharp(buffer)
      .resize({ width: 1280, withoutEnlargement: true })
      .png({ compressionLevel: 9, palette: true, quality: 80 })
      .toBuffer();
    fs.writeFileSync(outPath, resized);
  } else {
    fs.writeFileSync(outPath, optimized);
  }
  const kb = Math.round(fs.statSync(outPath).size / 1024);
  console.log(`Wrote ${filename} (${kb} KB)`);
}

async function loginAs(page, user) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.evaluate((payload) => {
    localStorage.setItem("user", JSON.stringify(payload));
  }, user);
}

async function openAuthenticated(page, user, route) {
  await loginAs(page, user);
  await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
  await page.waitForSelector(".v-application", { timeout: 20000 });
  await page.waitForTimeout(600);
}

function appLocator(page) {
  return page.locator(".v-application");
}

function formatLocalDateTime(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const browser = await chromium.launch({ channel: "chrome" });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

let deckReservationId = null;

try {
  const requestor = mintSession(REQUESTOR);
  const admin = mintSession(AREA_ADMIN);
  const maintenance = mintSession(MAINTENANCE);

  // --- Slide 4: requestor flow ---
  await openAuthenticated(page, requestor, "/reservations");
  await saveShot(appLocator(page), "slide-04-1.png");

  await page.getByRole("button", { name: "Add Reservation" }).click();
  const dialog = page.locator(".v-overlay--active .v-card");
  await dialog.getByText("Request Vehicle", { exact: true }).waitFor();

  const dayOffset = 18 + Math.floor((Date.now() / 1000) % 40);
  const start = new Date();
  start.setDate(start.getDate() + dayOffset);
  start.setHours(9, 0, 0, 0);
  const end = new Date(start);
  end.setHours(17, 0, 0, 0);

  const vehicleValue = await dialog.getByLabel("Vehicles *").inputValue();
  if (!vehicleValue?.trim()) {
    await dialog.locator(".v-field--appended").first().click({ force: true });
    await page.waitForTimeout(400);
    await page.locator(".v-overlay--active .v-list-item").first().click();
    await page.keyboard.press("Escape");
  }

  await dialog.getByLabel("Destination *").fill("University of Central Oklahoma");
  await dialog.getByLabel("Start Date & Time *").fill(formatLocalDateTime(start));
  await dialog.getByLabel("End Date & Time *").fill(formatLocalDateTime(end));
  await dialog.getByLabel("Passengers").fill("4");
  const purposeField = dialog.getByLabel("Purpose of Trip");
  if (!(await purposeField.inputValue())?.includes("Presentation deck")) {
    await purposeField.fill("Presentation deck demo trip");
  }
  await page.waitForTimeout(300);
  await saveShot(appLocator(page), "slide-04-2.png");

  const createResponse = page.waitForResponse(
    (r) => r.url().includes("/reservations") && r.request().method() === "POST",
    { timeout: 20000 }
  );
  await dialog.getByRole("button", { name: "Submit Request" }).click({ force: true });
  const created = await createResponse;
  if (!created.ok()) {
    throw new Error(`Create reservation failed: ${created.status()} ${await created.text()}`);
  }
  const createdBody = await created.json();
  deckReservationId = String(createdBody.id);
  await page.waitForTimeout(1000);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.locator(".v-chip").filter({ hasText: "Pending" }).first().click();
  const pendingItem = page
    .locator(".v-list-item")
    .filter({ hasText: "Presentation deck demo trip" })
    .or(page.locator(".v-list-item").filter({ hasText: "University of Central Oklahoma" }))
    .first();
  await pendingItem.waitFor({ timeout: 15000 });
  await pendingItem.click();
  await page.waitForTimeout(500);
  await saveShot(appLocator(page), "slide-04-3.png");

  // --- Slide 5: admin approval ---
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  await openAuthenticated(page, admin, "/management");
  await page.getByRole("tab", { name: "Pending Approvals" }).click();
  await page.waitForTimeout(800);
  await saveShot(appLocator(page), "slide-05-1.png");

  const pendingCard = deckReservationId
    ? page.locator(".pending-reservation-card").filter({ hasText: `#${deckReservationId}` }).first()
    : page.locator(".pending-reservation-card").first();
  await pendingCard.scrollIntoViewIfNeeded();
  await pendingCard.click({ force: true });
  const adminDialog = page.locator(".v-overlay--active .v-card").last();
  await adminDialog.getByRole("button", { name: "Approve" }).waitFor();
  await saveShot(appLocator(page), "slide-05-2.png");

  await adminDialog.getByRole("button", { name: "Approve" }).click();
  await page.waitForTimeout(1500);
  await pendingCard.getByText("Approved", { exact: false }).waitFor({ timeout: 10000 }).catch(() => {});
  await saveShot(appLocator(page), "slide-05-3.png");

  // --- Slide 6: trip statuses + maintenance ---
  await openAuthenticated(page, requestor, "/reservations");
  await page.locator(".v-chip-group .v-chip").filter({ hasText: "In Progress" }).click();
  await page.waitForTimeout(500);
  await page.locator(".v-list-item").first().click();
  await page.waitForTimeout(400);
  await saveShot(appLocator(page), "slide-06-1.png");

  await page.locator(".v-chip-group .v-chip").filter({ hasText: "Completed" }).click();
  await page.waitForTimeout(500);
  await page.locator(".v-list-item").first().click();
  await page.waitForTimeout(400);
  await saveShot(appLocator(page), "slide-06-2.png");

  await openAuthenticated(page, maintenance, "/management");
  await page.getByRole("tab", { name: "Maintenance" }).click();
  await page.waitForTimeout(1000);
  await saveShot(appLocator(page), "slide-06-3.png");

  // --- Extras ---
  await openAuthenticated(page, admin, "/management");
  await page.getByRole("tab", { name: "Weekly Calendar" }).click();
  await page.waitForTimeout(1000);
  await saveShot(appLocator(page), "extra-weekly-calendar.png");

  await openAuthenticated(page, requestor, "/reservations");
  await page.getByRole("button", { name: "Open assistant" }).click();
  await page.waitForTimeout(800);
  await saveShot(appLocator(page), "extra-assistant-drawer.png");
} finally {
  await browser.close();
}

if (errors.length) {
  console.error("Page errors:", errors);
  process.exit(1);
}

console.log("Capture complete.");