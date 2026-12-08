/**
 * Recapture slide-04-3 only: match 423b63d framing (list flush under app bar).
 */
import { execSync } from "node:child_process";
import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";
import { mintSession } from "./mint-session.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const screensDir = path.join(__dirname, "screens");
const backendRoot = path.join(__dirname, "../backend");
const BASE = "http://localhost:8082";
const REQUESTOR = "sarah.jenkins@eagles.oc.edu";
const VIEWPORT = { width: 1440, height: 810 };
const PURPOSE = "Presentation deck demo trip";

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
  return loc.boundingBox();
}

async function pinAppBarForCapture(page) {
  await page.addStyleTag({
    content: `
      .v-app-bar.menu-bar {
        position: fixed !important;
        top: 0 !important;
        left: 0 !important;
        right: 0 !important;
        z-index: 2400 !important;
      }
    `,
  });
  await page.waitForTimeout(80);
}

async function alignListUnderAppBar(page) {
  await page.evaluate(() => {
    const bar = document.querySelector(".menu-bar, .v-app-bar");
    const listCard = document.querySelector(".reservation-list-card");
    if (!bar || !listCard) return;
    const barH = bar.getBoundingClientRect().height || 64;
    const listTop = listCard.getBoundingClientRect().top + window.scrollY;
    const targetScroll = Math.max(0, listTop - barH - 2);
    window.scrollTo(0, targetScroll);
  });
  await page.waitForTimeout(320);
  const metrics = await page.evaluate(() => {
    const bar = document.querySelector(".menu-bar, .v-app-bar");
    const listCard = document.querySelector(".reservation-list-card");
    const h1 = document.querySelector(".reservations-view h1");
    const filterCard = document.querySelector(".reservations-view .v-chip-group")?.closest(".v-card");
    const barBottom = bar?.getBoundingClientRect().bottom ?? 0;
    const listTop = listCard?.getBoundingClientRect().top ?? 0;
    const h1Bottom = h1?.getBoundingClientRect().bottom ?? 0;
    const filterBottom = filterCard?.getBoundingClientRect().bottom ?? 0;
    return {
      scrollY: window.scrollY,
      gap: listTop - barBottom,
      h1BelowBar: h1Bottom > barBottom + 1,
      filterBelowBar: filterBottom > barBottom + 1,
    };
  });
  console.log("Scroll metrics:", metrics);
}

async function ensureDeckPendingTrip() {
  execSync("npm run seed", { cwd: backendRoot, stdio: "inherit" });
  const priorCwd = process.cwd();
  process.chdir(backendRoot);
  const envText = fs.readFileSync(path.join(backendRoot, ".env"), "utf8");
  for (const line of envText.split("\n")) {
    const m = line.match(/^([^#=]+)=(.+)$/);
    if (!m) continue;
    const key = m[1].trim();
    let val = m[2].trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    process.env[key] = val;
  }
  const { default: db } = await import(pathToFileURL(path.join(backendRoot, "app/models/index.js")).href);
  const { vehicleDisplayName } = await import(
    pathToFileURL(path.join(backendRoot, "app/services/reservationQueries.js")).href
  );
  await db.sequelize.authenticate();

  const sarah = await db.user.findOne({ where: { email: REQUESTOR } });
  const vehicle = await db.vehicle.findOne({
    where: { model: "Silverado", make: "Chevrolet", year: 2022 },
  });
  if (!sarah || !vehicle) throw new Error("Missing Sarah or 2022 Chevrolet Silverado in seed");

  const tripStart = new Date(2027, 0, 30, 9, 0, 0);
  const tripEnd = new Date(2027, 0, 30, 17, 0, 0);
  const attrs = {
    requestorId: sarah.id,
    status: "pending",
    vehicleId: vehicle.id,
    vehicleName: vehicleDisplayName(vehicle),
    destinationName: "University of Central Oklahoma",
    start: tripStart,
    end: tripEnd,
    areaName: "Athletics",
    purpose: PURPOSE,
    driverName: "Marcus Reed",
    driverEmail: "marcus.reed@eagles.oc.edu",
    passengers: 4,
  };

  const fillerDestinations = [
    "Paycom Center",
    "Science Museum Oklahoma",
    "Gaylord University Center",
    "Cox Convention Center",
    "Chickasaw Bricktown Ballpark",
    "Will Rogers World Airport",
    "BOK Center",
    "Oklahoma City Zoo",
  ];
  const crv = await db.vehicle.findOne({ where: { model: "CR-V", make: "Honda", year: 2022 } });
  const transit = await db.vehicle.findOne({ where: { model: "Transit", make: "Ford", year: 2023 } });
  let fillerIdx = 0;
  for (const dest of fillerDestinations) {
    const exists = await db.reservation.findOne({
      where: { requestorId: sarah.id, status: "pending", destinationName: dest },
    });
    if (exists) continue;
    const v = fillerIdx % 2 === 0 ? crv : transit;
    fillerIdx += 1;
    if (!v) continue;
    const start = new Date(2027, 1, 5 + fillerIdx, 9, 0, 0);
    const end = new Date(2027, 1, 5 + fillerIdx, 17, 0, 0);
    const row = await db.reservation.create({
      requestorId: sarah.id,
      status: "pending",
      vehicleId: v.id,
      vehicleName: vehicleDisplayName(v),
      destinationName: dest,
      start,
      end,
      areaName: "Athletics",
      purpose: `Athletics travel — ${dest}`,
      driverName: "Marcus Reed",
      driverEmail: "marcus.reed@eagles.oc.edu",
      passengers: 2,
    });
    await db.reservationVehicle.create({
      reservationId: row.id,
      vehicleId: v.id,
      vehicleName: vehicleDisplayName(v),
    });
  }

  let pending = await db.reservation.findOne({
    where: { requestorId: sarah.id, purpose: PURPOSE, status: "pending" },
  });
  if (pending) {
    await pending.update(attrs);
    await db.reservationVehicle.destroy({ where: { reservationId: pending.id } });
  } else {
    pending = await db.reservation.create(attrs);
  }
  await db.reservationVehicle.create({
    reservationId: pending.id,
    vehicleId: vehicle.id,
    vehicleName: vehicleDisplayName(vehicle),
  });

  await db.sequelize.close();
  process.chdir(priorCwd);
  console.log(`Deck pending reservation #${pending.id} ready (${PURPOSE}).`);
  return pending.id;
}

async function saveClip03(page, ringHints) {
  await pinAppBarForCapture(page);
  await alignListUnderAppBar(page);
  const filename = "slide-04-3.png";
  const ringSelector = '.reservations-view .v-col:nth-child(2) .v-chip:has-text("Pending")';
  const regionSelectors = [
    ".reservation-list-card",
    ".reservations-view .v-col:nth-child(2) > .v-card",
  ];
  const pad = 10;
  const maxH = 760;
  const minAspect = 1.35;
  const regionBoxes = [];
  for (const sel of regionSelectors) {
    regionBoxes.push(await boxFor(page, sel));
  }
  const bar = await boxFor(page, ".menu-bar");
  const listBox = regionBoxes[0];
  const detailBox = regionBoxes[1];
  if (!bar || !listBox || !detailBox) throw new Error("No clip region for slide-04-3");
  const bottom = Math.max(listBox.y + listBox.height, detailBox.y + detailBox.height);
  let height = bottom - bar.y;
  if (height > maxH) height = maxH;
  const width = VIEWPORT.width;
  if (width / height < minAspect) {
    height = Math.min(maxH, width / minAspect);
  }
  const clip = {
    x: Math.max(0, -pad),
    y: Math.max(0, bar.y - pad),
    width: Math.min(VIEWPORT.width, width + pad * 2),
    height: Math.min(VIEWPORT.height, height + pad * 2),
  };
  const ringBox = await boxFor(page, ringSelector);
  const ring = ringFromClip(clip, ringBox);
  if (ring) ringHints["slide-04-3.png"] = ring;

  const buffer = await page.screenshot({ type: "png", clip, fullPage: false });
  const optimized = await sharp(buffer)
    .png({ compressionLevel: 9, palette: true, quality: 84 })
    .toBuffer();
  const outPath = path.join(screensDir, filename);
  fs.writeFileSync(outPath, optimized.length < buffer.length ? optimized : buffer);
  const count = await page.locator(".reservation-list-card .v-list-item").count();
  console.log(
    `Wrote ${filename} (${Math.round(fs.statSync(outPath).size / 1024)} KB, ${Math.round(clip.width)}x${Math.round(clip.height)} clip, ${count} list items)`,
  );
  if (ring) console.log("Measured ring:", ring);
}

const pendingId = await ensureDeckPendingTrip();
const ringHints = JSON.parse(
  fs.readFileSync(path.join(__dirname, "ring-hints.json"), "utf8"),
);

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
  viewport: VIEWPORT,
  deviceScaleFactor: 2,
});
const requestor = mintSession(REQUESTOR);
await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
await page.evaluate((payload) => {
  localStorage.setItem("user", JSON.stringify(payload));
}, requestor);
await page.goto(`${BASE}/reservations`, { waitUntil: "networkidle" });
await page.waitForSelector(".menu-bar", { timeout: 20000 });
await page.addStyleTag({
  content: ".v-snackbar, .v-snackbar__wrapper { display: none !important; }",
});
await page.waitForTimeout(400);

await page.locator(".v-chip-group .v-chip").filter({ hasText: "Pending" }).click();
await page.waitForTimeout(500);
const item = page
  .locator(".v-list-item")
  .filter({ hasText: "University of Central Oklahoma" })
  .filter({ hasText: "2027-01-30" })
  .first();
if ((await item.count()) === 0) {
  throw new Error(`Pending UCO 2027-01-30 not found (expected #${pendingId})`);
}
await item.click({ force: true });
await page.waitForTimeout(400);
await item.evaluate((el) => {
  const list = el.closest(".v-list");
  if (list) list.scrollTop = Math.max(0, el.offsetTop - 4);
});

await saveClip03(page, ringHints);
await browser.close();

fs.writeFileSync(path.join(__dirname, "ring-hints.json"), `${JSON.stringify(ringHints, null, 2)}\n`);
console.log("Updated ring-hints.json slide-04-3 ring");