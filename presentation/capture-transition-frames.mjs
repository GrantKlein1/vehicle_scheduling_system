import { chromium } from "playwright";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const deckUrl = `file://${path.join(__dirname, "index.html")}`;
const outDir = path.join(__dirname, "preview");
const shots = [
  { ms: 400, file: "transition-1-2-0400ms.png" },
  { ms: 1200, file: "transition-1-2-1200ms.png" },
  { ms: 300, file: "transition-1-2-0300ms.png" },
  { ms: 800, file: "transition-1-2-0800ms.png" },
  { ms: 1600, file: "transition-1-2-1600ms.png" },
  { ms: 2000, file: "transition-1-2-2000ms.png" },
  { ms: 2600, file: "transition-1-2-2600ms.png" },
  { ms: 2900, file: "transition-1-2-complete.png" },
];

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(deckUrl);
await page.waitForFunction(() => window.__deck && window.__deckTransition12);
await page.evaluate(() => window.__deck.show(0));

await page.evaluate(() => window.__deck.next());
const t0 = Date.now();
for (const shot of shots) {
  const wait = Math.max(0, shot.ms - (Date.now() - t0));
  await page.waitForTimeout(wait);
  await page.locator("#stage").screenshot({
    path: path.join(outDir, shot.file),
    type: "png",
  });
  const label = await page.evaluate(() => {
    const active = document.querySelector(".slide.is-active");
    const foot = active?.querySelector(".slide-footer")?.textContent?.trim() || "";
    const title = active?.querySelector(".slide-title, h1")?.textContent?.trim() || "";
    return { foot, title };
  });
  console.log("Wrote", shot.file, label);
}

await browser.close();