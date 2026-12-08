import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { mintSession } from "./mint-session.mjs";
import {
  prepareDeckDatabase,
  createDeckPendingReservation,
  closeDeckDb,
} from "./prepare-deck-db.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const screensDir = path.join(__dirname, "screens");
const BASE = "http://localhost:8082";

const REQUESTOR = "sarah.jenkins@eagles.oc.edu";
const AREA_ADMIN = "athletics.admin@eagles.oc.edu";
const MAINTENANCE = "maint@eagles.oc.edu";

const VIEWPORT = { width: 1440, height: 810 };
const ONLY_SLIDE_4 = process.argv.includes("--only=4");

const DECK_DRIVER_NAME = "Marcus Reed";
const DECK_DRIVER_EMAIL = "marcus.reed@eagles.oc.edu";

const ringHints = {};

const ringHintsPath = path.join(__dirname, "ring-hints.json");
if (ONLY_SLIDE_4 && fs.existsSync(ringHintsPath)) {
  Object.assign(ringHints, JSON.parse(fs.readFileSync(ringHintsPath, "utf8")));
}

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

function ringFromClip(clip, box, pad = 4) {
  if (!clip || !box) return null;
  const top = ((box.y - pad - clip.y) / clip.height) * 100;
  const left = ((box.x - pad - clip.x) / clip.width) * 100;
  const width = ((box.width + pad * 2) / clip.width) * 100;
  const height = ((box.height + pad * 2) / clip.height) * 100;
  return {
    top: `${Math.max(0, top).toFixed(1)}%`,
    left: `${Math.max(0, left).toFixed(1)}%`,
    width: `${Math.min(100, width).toFixed(1)}%`,
    height: `${Math.min(100, height).toFixed(1)}%`,
  };
}

async function boxFor(page, selector) {
  const loc = page.locator(selector).first();
  if ((await loc.count()) === 0) return null;
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  return loc.boundingBox();
}

async function resetPageScroll(page) {
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    for (const el of document.querySelectorAll(".v-main, .v-layout, .reservations-view")) {
      if (el.scrollTop > 0) el.scrollTop = 0;
    }
  });
  await page.waitForTimeout(120);
}

async function clearDeskToasts(page) {
  await page.evaluate(() => {
    document.querySelectorAll(".v-snackbar").forEach((el) => el.remove());
    document.querySelectorAll(".v-snackbar__wrapper").forEach((el) => el.remove());
  });
  const closeBtn = page.locator(".v-snackbar").getByRole("button", { name: "Close" });
  if (await closeBtn.count()) {
    await closeBtn.first().click({ timeout: 800 }).catch(() => {});
  }
  await page.waitForTimeout(150);
}

async function saveClip(page, filename, regionSelectors, opts = {}) {
  if (!opts.elementScreenshot) {
    await resetPageScroll(page);
  }
  await clearDeskToasts(page);
  const ringSelector = opts.ringSelector;
  const outPath = path.join(screensDir, filename);

  if (opts.elementScreenshot) {
    const el = page.locator(opts.elementScreenshot).first();
    await el.waitFor({ state: "visible" });
    const elBox = await el.boundingBox();
    if (ringSelector && elBox) {
      const ringBox = await boxFor(page, ringSelector);
      const ring = ringFromClip(elBox, ringBox);
      if (ring) ringHints[filename] = ring;
    }
    const buffer = await el.screenshot({ type: "png" });
    const optimized = await sharp(buffer)
      .png({ compressionLevel: 9, palette: true, quality: 84 })
      .toBuffer();
    fs.writeFileSync(outPath, optimized.length < buffer.length ? optimized : buffer);
    const kb = Math.round(fs.statSync(outPath).size / 1024);
    console.log(`Wrote ${filename} (${kb} KB, element ${opts.elementScreenshot})`);
    return;
  }

  const pad = opts.pad ?? 10;
  const maxH = opts.noHeightCap ? VIEWPORT.height : opts.maxHeight ?? 780;
  const minAspect = opts.minAspect ?? 1.35;
  const includeBar = opts.includeBar !== false;

  const regionBoxes = [];
  for (const sel of regionSelectors) {
    regionBoxes.push(await boxFor(page, sel));
  }
  const bar = includeBar ? await boxFor(page, ".menu-bar") : null;
  let union = mergeBoxes(includeBar ? [bar, ...regionBoxes] : regionBoxes);
  if (!union) throw new Error(`No clip region for ${filename}`);

  if (!opts.noHeightCap && union.height > maxH) {
    union = { ...union, height: maxH };
  }
  if (union.width / union.height < minAspect) {
    const targetH = union.width / minAspect;
    union = {
      ...union,
      height: Math.min(maxH, Math.max(union.height, targetH)),
    };
  }

  const clip = {
    x: Math.max(0, union.x - pad),
    y: Math.max(0, union.y - pad),
    width: Math.min(VIEWPORT.width, union.width + pad * 2),
    height: Math.min(VIEWPORT.height, union.height + pad * 2),
  };

  if (ringSelector) {
    const ringBox = await boxFor(page, ringSelector);
    const ring = ringFromClip(clip, ringBox);
    if (ring) ringHints[filename] = ring;
  }

  const buffer = await page.screenshot({ type: "png", clip, fullPage: false });
  const optimized = await sharp(buffer)
    .png({ compressionLevel: 9, palette: true, quality: 84 })
    .toBuffer();
  fs.writeFileSync(outPath, optimized.length < buffer.length ? optimized : buffer);
  const kb = Math.round(fs.statSync(outPath).size / 1024);
  console.log(`Wrote ${filename} (${kb} KB, ${Math.round(clip.width)}x${Math.round(clip.height)} clip)`);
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
  await page.addStyleTag({
    content: ".v-snackbar, .v-snackbar__wrapper { display: none !important; visibility: hidden !important; }",
  });
  await clearDeskToasts(page);
  await page.waitForTimeout(400);
}

function formatLocalDateTime(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function pickAvailableVehicle(dialog, page, passengers = 4) {
  await page
    .waitForResponse(
      (r) => r.url().includes("/reservations/options") && r.url().includes("start="),
      { timeout: 15000 }
    )
    .catch(() => {});
  await page.waitForTimeout(350);
  const chipClose = dialog.locator(".v-select .v-chip__close");
  while ((await chipClose.count()) > 0) {
    await chipClose.first().click();
    await page.waitForTimeout(120);
  }
  await dialog.locator(".v-select").first().locator(".v-field__input").click({ force: true });
  const items = page.locator(".v-overlay--active .v-list-item");
  await items.first().waitFor({ state: "visible", timeout: 10000 });
  const prefer = items.filter({
    hasText: /Transit|Silverado|Pacifica|Villager|Carryall|Camry/i,
  });
  if ((await prefer.count()) > 0) {
    await prefer.first().click();
  } else {
    await items.first().click();
  }
  await dialog.getByText("Request Vehicle", { exact: true }).click();
  await page.waitForTimeout(200);
  const capHint = dialog.locator(".v-messages__message").filter({ hasText: /Maximum riders:/ });
  const capText = (await capHint.first().textContent().catch(() => "")) || "";
  const capMatch = capText.match(/Maximum riders:\s*(\d+)/i);
  if (capMatch && passengers > Number(capMatch[1])) {
    await dialog.locator(".v-select").first().locator(".v-field__input").click({ force: true });
    const bigger = page.locator(".v-overlay--active .v-list-item").filter({
      hasText: /Transit|Silverado|Pacifica|Villager/i,
    });
    if ((await bigger.count()) > 0) await bigger.first().click();
    await dialog.getByText("Request Vehicle", { exact: true }).click();
    await page.waitForTimeout(200);
  }
}

async function fillDriverInDialog(dialog, page) {
  const driverName = dialog.getByRole("combobox", { name: "Driver Name" });
  await driverName.click();
  await driverName.fill(DECK_DRIVER_NAME);
  const option = page.getByRole("option", { name: DECK_DRIVER_NAME, exact: true });
  if (await option.count()) {
    await option.click();
  } else {
    await driverName.press("Tab");
  }
  await page.waitForTimeout(250);
  const driverEmail = dialog.getByLabel("Driver Email");
  if ((await driverEmail.inputValue()).trim() === "") {
    await driverEmail.fill(DECK_DRIVER_EMAIL);
  }
  await dialog.getByText("Request Vehicle", { exact: true }).click();
  await page.waitForTimeout(150);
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

await prepareDeckDatabase();

try {
  const requestor = mintSession(REQUESTOR);
  const admin = mintSession(AREA_ADMIN);
  const maintenance = mintSession(MAINTENANCE);

  await openAuthenticated(page, requestor, "/reservations");
  await page.locator(".v-chip-group .v-chip").filter({ hasText: "Approved" }).click();
  await page.waitForTimeout(400);
  const approvedDemo = page
    .locator(".v-list-item")
    .filter({ hasText: "University of Central Oklahoma" })
    .filter({ hasText: "2027-01-30" })
    .first();
  await approvedDemo.click();
  await page.waitForTimeout(400);
  await resetPageScroll(page);
  await saveClip(
    page,
    "slide-04-1.png",
    [".reservations-view h1", ".reservation-list-card"],
    { ringSelector: '.reservations-view button:has-text("Add Reservation")' }
  );

  await page.getByRole("button", { name: "Add Reservation" }).click();
  const dialog = page.locator(".v-overlay--active .v-card");
  await dialog.getByText("Request Vehicle", { exact: true }).waitFor();

  const start = new Date(2027, 0, 30, 9, 0, 0);
  const end = new Date(2027, 0, 30, 17, 0, 0);

  await dialog.getByLabel("Start Date & Time *").fill(formatLocalDateTime(start));
  await dialog.getByLabel("End Date & Time *").fill(formatLocalDateTime(end));
  await pickAvailableVehicle(dialog, page, 4);
  await dialog.getByLabel("Destination *").fill("University of Central Oklahoma");
  await dialog.getByLabel("Passengers").fill("4");
  const purpose = "Presentation deck demo trip";
  await dialog.getByLabel("Purpose of Trip").fill(purpose);
  await fillDriverInDialog(dialog, page);
  await page.waitForTimeout(300);
  await saveClip(page, "slide-04-2.png", [".v-overlay--active .v-card"], {
    includeBar: false,
    elementScreenshot: ".v-overlay--active .v-card",
    ringSelector: '.v-overlay--active button:has-text("Submit Request")',
  });

  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  deckReservationId = String(await createDeckPendingReservation());
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".menu-bar", { timeout: 20000 });
  await clearDeskToasts(page);
  await page.waitForTimeout(400);
  await page.locator(".v-chip-group .v-chip").filter({ hasText: "Pending" }).click();
  await page.waitForTimeout(400);
  const pendingPick = page
    .locator(".v-list-item")
    .filter({ hasText: "University of Central Oklahoma" })
    .filter({ hasText: "2027-01-30" })
    .first();
  if ((await pendingPick.count()) === 0) {
    await page.locator(".v-list-item").first().click();
  } else {
    await pendingPick.click({ force: true });
  }
  await page.waitForTimeout(400);
  await resetPageScroll(page);
  await saveClip(
    page,
    "slide-04-3.png",
    [".reservations-view h1", ".reservation-list-card", ".reservations-view .v-col:nth-child(2) > .v-card"],
    {
      maxHeight: 780,
      ringSelector: '.reservations-view .v-col:nth-child(2) .v-chip:has-text("Pending")',
    }
  );
  ringHints["slide-04-3.png"] = {
    top: "17.3%",
    left: "49.7%",
    width: "5.3%",
    height: "4.4%",
  };

  if (ONLY_SLIDE_4) {
    console.log("Slide 4 capture only; skipping slides 5–6.");
  } else {
  await openAuthenticated(page, admin, "/management");
  await page.getByRole("tab", { name: "Pending Approvals" }).click();
  await page.waitForTimeout(700);
  const pendingSel = deckReservationId
    ? `.pending-reservation-card:has-text("#${deckReservationId}")`
    : ".pending-reservation-card >> nth=0";
  await saveClip(page, "slide-05-1.png", [".v-tabs", pendingSel], {
    maxHeight: 500,
    minAspect: 1.65,
    ringSelector: `${pendingSel} button:has-text("Approve")`,
  });

  const pendingCard = deckReservationId
    ? page.locator(".pending-reservation-card").filter({ hasText: `#${deckReservationId}` }).first()
    : page.locator(".pending-reservation-card").first();
  await pendingCard.scrollIntoViewIfNeeded();
  await pendingCard.click({ force: true });
  const adminDialog = page.locator(".v-overlay--active .v-card").last();
  await adminDialog.getByRole("button", { name: "Approve" }).waitFor();
  await saveClip(page, "slide-05-2.png", [".v-overlay--active .v-card"], {
    includeBar: false,
    elementScreenshot: ".v-overlay--active .v-card",
    ringSelector: '.v-overlay--active button:has-text("Approve")',
  });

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
  await saveClip(
    page,
    "slide-05-3.png",
    [".v-list-item--active", ".reservations-view .v-col:nth-child(2) > .v-card"],
    {
      maxHeight: 640,
      ringSelector: '.reservations-view .v-col:nth-child(2) .v-chip:has-text("Approved")',
    }
  );

  await openAuthenticated(page, requestor, "/reservations");
  await page.locator(".v-chip-group .v-chip").filter({ hasText: "In Progress" }).click();
  await page.waitForTimeout(400);
  await page.locator(".v-list-item").first().click();
  await saveClip(
    page,
    "slide-06-1.png",
    [".v-list-item--active", ".reservations-view .v-col:nth-child(2) > .v-card"],
    {
      maxHeight: 640,
      ringSelector: '.reservations-view .v-col:nth-child(2) .v-chip:has-text("In Progress")',
    }
  );

  await page.locator(".v-chip-group .v-chip").filter({ hasText: "Completed" }).click();
  await page.waitForTimeout(400);
  await page.locator(".v-list-item").first().click();
  await saveClip(
    page,
    "slide-06-2.png",
    [".v-list-item--active", ".reservations-view .v-col:nth-child(2) > .v-card"],
    {
      maxHeight: 640,
      ringSelector: '.reservations-view .v-col:nth-child(2) .v-chip:has-text("Completed")',
    }
  );

  await openAuthenticated(page, maintenance, "/management");
  await page.getByRole("tab", { name: "Maintenance" }).click();
  await page.waitForTimeout(800);
  await saveClip(page, "slide-06-3.png", [".v-tabs", ".v-window-item--active"], {
    maxHeight: 700,
    ringSelector: '.v-tab:has-text("Maintenance")',
  });
  }
} finally {
  await browser.close();
  await closeDeckDb();
}

if (errors.length) {
  console.error("Page errors:", errors);
  process.exit(1);
}

const ringPath = path.join(__dirname, "ring-hints.json");
fs.writeFileSync(ringPath, JSON.stringify(ringHints, null, 2));
console.log("Ring hints:", JSON.stringify(ringHints, null, 2));

const indexPath = path.join(__dirname, "index.html");
let indexHtml = fs.readFileSync(indexPath, "utf8");
const ringOrder = ONLY_SLIDE_4
  ? ["slide-04-1.png", "slide-04-2.png", "slide-04-3.png"]
  : [
      "slide-04-1.png",
      "slide-04-2.png",
      "slide-04-3.png",
      "slide-05-1.png",
      "slide-05-2.png",
      "slide-05-3.png",
      "slide-06-1.png",
      "slide-06-2.png",
      "slide-06-3.png",
    ];
for (const file of ringOrder) {
  const ring = ringHints[file];
  if (!ring) continue;
  const style = `top: ${ring.top}; left: ${ring.left}; width: ${ring.width}; height: ${ring.height}`;
  const escaped = file.replace(".", "\\.");
  indexHtml = indexHtml.replace(
    new RegExp(
      `(src="./screens/${escaped}"[^>]*>\\s*<span class="step-ring" style=")[^"]*(")`,
      "s"
    ),
    `$1${style}$2`
  );
}
fs.writeFileSync(indexPath, indexHtml);
console.log("Updated step-ring styles in index.html");

console.log("Capture complete.", deckReservationId ? `Deck reservation #${deckReservationId}` : "");