import { chromium } from "playwright";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexPath = path.join(__dirname, "index.html");
const previewDir = path.join(__dirname, "preview");
const fileUrl = `file://${indexPath}`;

const TOTAL = 12;

if (!fs.existsSync(previewDir)) {
  fs.mkdirSync(previewDir, { recursive: true });
}

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--allow-file-access-from-files"],
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});

await page.setViewportSize({ width: 1920, height: 1080 });

for (let i = 1; i <= TOTAL; i += 1) {
  await page.goto(`${fileUrl}#${i}`, { waitUntil: "load" });
  if (i >= 4 && i <= 6) {
    await page
      .locator(".slide.is-active .flow-shot")
      .first()
      .waitFor({ state: "visible", timeout: 10000 });
    await page.evaluate(() => {
      const imgs = document.querySelectorAll(".slide.is-active .flow-shot");
      return Promise.all(
        [...imgs].map(
          (img) =>
            new Promise((resolve) => {
              if (img.complete && img.naturalWidth > 0) resolve();
              else {
                img.addEventListener("load", () => resolve(), { once: true });
                img.addEventListener("error", () => resolve(), { once: true });
              }
            })
        )
      );
    });
  }
  await page.waitForTimeout(200);
  const out = path.join(previewDir, `slide-${String(i).padStart(2, "0")}.png`);
  await page.locator("#stage").screenshot({ path: out });
}

const fontSizes = await page.evaluate(() => {
  const px = (el) => (el ? Math.round(parseFloat(getComputedStyle(el).fontSize)) : null);
  const scale = (() => {
    const wrap = document.getElementById("stage-wrap");
    if (!wrap) return 1;
    const t = getComputedStyle(wrap).transform;
    if (!t || t === "none") return 1;
    const m = t.match(/matrix\(([^)]+)\)/);
    if (!m) return 1;
    return parseFloat(m[1].split(",")[0]) || 1;
  })();
  const pickSlide = (n) => {
    document.querySelectorAll(".slide").forEach((s, i) => {
      s.classList.toggle("is-active", i === n - 1);
    });
  };
  pickSlide(2);
  const title = px(document.querySelector(".slide.is-active .slide-title"));
  const body = px(document.querySelector(".slide.is-active .lines-3 p"));
  pickSlide(4);
  const flowShot = px(document.querySelector(".slide.is-active .flow-shot"));
  const mockCaption = px(document.querySelector(".slide.is-active .flow-caption"));
  pickSlide(7);
  const diagLabel = px(document.querySelector(".slide.is-active .ht"));
  pickSlide(9);
  const bullet = px(document.querySelector(".slide.is-active .bullets li"));
  pickSlide(1);
  return {
    stageWrapScale: scale,
    slide2TitlePx: title,
    slide2BodyPx: body,
    slide4FlowShotWidthPx: flowShot,
    slide4CaptionPx: mockCaption,
    slide7DiagramTitlePx: diagLabel,
    slide9BulletPx: bullet,
  };
});

await page.goto(`${fileUrl}#1`);
await page.keyboard.press("ArrowRight");
await page.waitForTimeout(80);
const activeAfter = await page.evaluate(() => {
  const slides = document.querySelectorAll(".slide");
  return [...slides].findIndex((s) => s.classList.contains("is-active")) + 1;
});

await browser.close();

if (errors.length) {
  console.error("Console errors:", errors);
  process.exit(1);
}
if (activeAfter !== 2) {
  console.error("Keyboard navigation failed, expected slide 2, got", activeAfter);
  process.exit(1);
}
console.log(`Captured ${TOTAL} slides in ${previewDir}`);
console.log("Measured font sizes (computed on #stage at 1920×1080):");
console.log(JSON.stringify(fontSizes, null, 2));