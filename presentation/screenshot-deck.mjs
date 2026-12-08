import { chromium } from "playwright";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexPath = path.join(__dirname, "index.html");
const previewDir = path.join(__dirname, "preview");
const fileUrl = `file://${indexPath}`;

const TOTAL = 11;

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
  await page.waitForTimeout(150);
  const out = path.join(previewDir, `slide-${String(i).padStart(2, "0")}.png`);
  await page.locator("#stage").screenshot({ path: out });
}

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