import { chromium } from "playwright";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const deckUrl = `file://${path.join(__dirname, "index.html")}`;
const outDir = path.join(__dirname, "preview");
const shots = [
  { ms: 300, file: "transition-1-2-0300ms.png" },
  { ms: 900, file: "transition-1-2-0900ms.png" },
  { ms: 1500, file: "transition-1-2-1500ms.png" },
  { ms: 2100, file: "transition-1-2-2100ms.png" },
];

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(deckUrl);
await page.waitForFunction(() => window.__deck && window.__deckTransition12);
await page.evaluate(() => window.__deck.show(0));

await page.evaluate(() => {
  window.__deck.next();
  window.__transitionCaptureStart = performance.now();
});

const t0 = Date.now();
for (const shot of shots) {
  const wait = Math.max(0, shot.ms - (Date.now() - t0));
  await page.waitForTimeout(wait);
  await page.locator("#stage").screenshot({
    path: path.join(outDir, shot.file),
    type: "png",
  });
  console.log("Wrote", shot.file);
}

await page.waitForTimeout(800);
await browser.close();