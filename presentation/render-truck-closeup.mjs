import { chromium } from "playwright";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const deckUrl = `file://${path.join(__dirname, "index.html")}`;
const scale = 3;
const baseW = 336;
const outPath = path.join(__dirname, "preview", "truck-closeup.png");

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
await page.goto(deckUrl);
await page.waitForFunction(() => window.__deckTransition12?.vehicleMarkup);

const dims = await page.evaluate(({ s, baseW }) => {
  const w = baseW * s;
  const h = Math.round(w * (70 / 168));
  document.body.innerHTML = "";
  document.body.style.margin = "0";
  document.body.style.background = "#fff";
  document.body.style.minHeight = "100vh";
  document.body.style.display = "grid";
  document.body.style.placeItems = "center";

  const wrap = document.createElement("div");
  wrap.className = "deck-transition__vehicle-wrap";
  wrap.style.position = "relative";
  wrap.style.filter = "drop-shadow(0 6px 10px rgba(0, 0, 0, 0.22))";
  wrap.innerHTML = window.__deckTransition12.vehicleMarkup();
  const svg = wrap.querySelector("svg");
  if (svg) {
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
  }
  document.body.appendChild(wrap);
  return { w: w + 80, h: h + 80 };
}, { s: scale, baseW });

await page.setViewportSize({ width: dims.w, height: dims.h });
await page.screenshot({ path: outPath, type: "png" });
await browser.close();
console.log("Wrote", outPath);