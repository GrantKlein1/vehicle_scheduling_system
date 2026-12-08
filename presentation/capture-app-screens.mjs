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

const VIEWPORT = { width: 1440, height: 810 };

if (!fs.existsSync(screensDir)) {
  fs.mkdirSync(screensDir, { recursive: true });
}

function mergeBoxes(boxes) {
  const valid = boxes.filter(Boolean);
  if (valid.length === 0) return null;
  const x1 = Math.min(...valid.map((b) => b.x));
  const y1 = Math.min(...valid.map((b) => b.y));
  const x2 = Math.max(...valid.map((b) => b.x + b.width));
  const y2 = Math.max(...valid.map((b) => b.y + b.height));
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

async function boxFor(page, selector) {
  const loc = page.locator(selector).first();
  if ((await loc.count()) === 0) return null;
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  return loc.boundingBox();
}

async function saveClip(page, filename, regionSelectors, opts = {}) {
  const pad = opts.pad ?? 10;
  const maxH = opts.maxHeight ?? 780;
  const minAspect = opts.minAspect ?? 1.35;

  const bar = await boxFor(page, ".menu-bar");
  const regionBoxes = [];
  for (const sel of regionSelectors) {
    regionBoxes.push(await boxFor(page, sel));
  }
  let union = mergeBoxes([bar, ...regionBoxes]);
  if (!union) throw new Error(`No clip region for ${filename}`);

  if (union.height > maxH) {
    union = { ...union, height: maxH };
  }
  if (union.width / union.height < minAspect) {
    const targetH = union.width / minAspect;
    union = { ...union, height: Math.min(maxH, Math.max(union.height, targetH)) };
  }

  const clip = {
    x: Math.max(0, union.x - pad),
    y: Math.max(0, union.y - pad),
    width: Math.min(VIEWPORT.width, union.width + pad * 2),
    height: Math.min(VIEWPORT.height, union.height + pad * 2),
  };

  const outPath = path.join(screensDir, filename);
  const buffer = await page.screenshot({ type: "png", clip, fullPage: false });
  let pipeline = sharp(buffer);
  const meta = await pipeline.metadata();
  if (meta.width && meta.height && meta.width / meta.height < 1.2) {
    const targetW = Math.round(meta.height * 1.5);
    pipeline = sharp(buffer).resize({ width: targetW, fit: "contain", background: "#ffffff" });
  }
  const optimized = await pipeline
    .png({ compressionLevel: 9, palette: true, quality: 84 })
    .toBuffer();
  fs.writeFileSync(outPath, optimized.length < buffer.length ? optimized : buffer);
  const kb = Math.round(fs.statSync(outPath).size / 1024);
  console.log(`Wrote ${filename} (${kb} KB, ${clip.width}x${clip.height} clip)`);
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
  await page.waitForSelector(".menu-bar", { timeout: 20000 });
  await page.waitForTimeout(500);
}

function formatLocalDateTime(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const browser = await chromium.launch({ channel: "chrome" });
const context = await browser.newContext({
  viewport: VIEWPORT,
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

  await openAuthenticated(page, requestor, "/reservations");
  await saveClip(page, "slide-04-1.png", [
    ".reservations-view h1",
    ".reservations-view .v-card",
    ".reservation-list-card",
  ]);

  await page.getByRole("button", { name: "Add Reservation" }).click();
  const dialog = page.locator(".v-overlay--active .v-card");
  await dialog.getByText("Request Vehicle", { exact: true }).waitFor();

  const dayOffset = 22 + Math.floor((Date.now() / 1000) % 35);
  const start = new Date();
  start.setDate(start.getDate() + dayOffset);
  start.setHours(9, 0, 0, 0);
  const end = new Date(start);
  end.setHours(17, 0, 0, 0);

  await dialog.getByLabel("Destination *").fill("University of Central Oklahoma");
  await dialog.getByLabel("Start Date & Time *").fill(formatLocalDateTime(start));
  await dialog.getByLabel("End Date & Time *").fill(formatLocalDateTime(end));
  await dialog.getByLabel("Passengers").fill("4");
  const purpose = `Presentation deck demo ${Date.now()}`;
  await dialog.getByLabel("Purpose of Trip").fill(purpose);
  await page.waitForTimeout(300);
  await saveClip(page, "slide-04-2.png", [".v-overlay--active .v-card"], { maxHeight: 720 });

  await dialog.getByRole("button", { name: "Submit Request" }).waitFor({ state: "visible" });
  const createResponse = page.waitForResponse(
    (r) => r.url().includes("/reservations") && r.request().method() === "POST",
    { timeout: 30000 }
  );
  await dialog.getByRole("button", { name: "Submit Request" }).click({ force: true });
  const created = await createResponse;
  if (!created.ok()) {
    throw new Error(`Create reservation failed: ${created.status()} ${await created.text()}`);
  }
  deckReservationId = String((await created.json()).id);
  await page.waitForTimeout(900);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.locator(".v-chip").filter({ hasText: "Pending" }).first().click();
  const pendingPick = page
    .locator(".v-list-item")
    .filter({ hasText: "University of Central Oklahoma" })
    .first();
  if ((await pendingPick.count()) === 0) {
    await page.locator(".v-list-item").first().click();
  } else {
    await pendingPick.click();
  }
  await page.waitForTimeout(400);
  await saveClip(page, "slide-04-3.png", [
    ".reservation-list-card",
    ".reservations-view .v-col:nth-child(2) > .v-card",
  ], { maxHeight: 760 });

  await openAuthenticated(page, admin, "/management");
  await page.getByRole("tab", { name: "Pending Approvals" }).click();
  await page.waitForTimeout(700);
  const pendingSel = deckReservationId
    ? `.pending-reservation-card:has-text("#${deckReservationId}")`
    : ".pending-reservation-card >> nth=0";
  await saveClip(
    page,
    "slide-05-1.png",
    [".v-tabs", pendingSel],
    { maxHeight: 500, minAspect: 1.65 }
  );

  const pendingCard = deckReservationId
    ? page.locator(".pending-reservation-card").filter({ hasText: `#${deckReservationId}` }).first()
    : page.locator(".pending-reservation-card").first();
  await pendingCard.scrollIntoViewIfNeeded();
  await pendingCard.click({ force: true });
  const adminDialog = page.locator(".v-overlay--active .v-card").last();
  await adminDialog.getByRole("button", { name: "Approve" }).waitFor();
  await saveClip(page, "slide-05-2.png", [".v-overlay--active .v-card"], { maxHeight: 700 });

  await adminDialog.getByRole("button", { name: "Approve" }).click();
  await page.waitForTimeout(1200);
  await page.keyboard.press("Escape");

  await openAuthenticated(page, requestor, "/reservations");
  await page.locator(".v-chip-group .v-chip").filter({ hasText: "Approved" }).click();
  await page.waitForTimeout(400);
  const approvedItem = deckReservationId
    ? page.locator(".v-list-item").filter({ hasText: `#${deckReservationId}` }).first()
    : page.locator(".v-list-item").first();
  if ((await approvedItem.count()) === 0) {
    await page.locator(".v-list-item").first().click();
  } else {
    await approvedItem.click();
  }
  await page.waitForTimeout(400);
  await saveClip(page, "slide-05-3.png", [
    ".v-list-item--active",
    ".reservations-view .v-col:nth-child(2) > .v-card",
  ], { maxHeight: 640 });

  await openAuthenticated(page, requestor, "/reservations");
  await page.locator(".v-chip-group .v-chip").filter({ hasText: "In Progress" }).click();
  await page.waitForTimeout(400);
  await page.locator(".v-list-item").first().click();
  await saveClip(page, "slide-06-1.png", [
    ".v-list-item--active",
    ".reservations-view .v-col:nth-child(2) > .v-card",
  ], { maxHeight: 640 });

  await page.locator(".v-chip-group .v-chip").filter({ hasText: "Completed" }).click();
  await page.waitForTimeout(400);
  await page.locator(".v-list-item").first().click();
  await saveClip(page, "slide-06-2.png", [
    ".v-list-item--active",
    ".reservations-view .v-col:nth-child(2) > .v-card",
  ], { maxHeight: 640 });

  await openAuthenticated(page, maintenance, "/management");
  await page.getByRole("tab", { name: "Maintenance" }).click();
  await page.waitForTimeout(800);
  await saveClip(page, "slide-06-3.png", [".management-view .v-tabs", ".v-window-item--active"], {
    maxHeight: 700,
  });
} finally {
  await browser.close();
}

if (errors.length) {
  console.error("Page errors:", errors);
  process.exit(1);
}

console.log("Capture complete.", deckReservationId ? `Deck reservation #${deckReservationId}` : "");