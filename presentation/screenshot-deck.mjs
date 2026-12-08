import { chromium } from "playwright";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexPath = path.join(__dirname, "index.html");
const previewDir = path.join(__dirname, "preview");
const fileUrl = `file://${indexPath}`;

const STEPPED_SLIDES = {
  4: 3,
  5: 3,
  6: 3,
  8: 6,
};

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

async function waitStepAssets(slideNum) {
  if (slideNum >= 4 && slideNum <= 6) {
    await page.locator(".slide.is-active .step-shot.is-active img").waitFor({ state: "visible" });
    await page.evaluate(() =>
      Promise.all(
        [...document.querySelectorAll(".slide.is-active .step-shot img")].map(
          (img) =>
            new Promise((resolve) => {
              if (img.complete && img.naturalWidth > 0) resolve();
              else {
                img.addEventListener("load", () => resolve(), { once: true });
                img.addEventListener("error", () => resolve(), { once: true });
              }
            })
        )
      )
    );
  }
  if (slideNum === 8) {
    await page.locator("#arch-routing-svg").waitFor({ state: "visible" });
  }
  await page.waitForTimeout(220);
}

async function gotoSlideStep(slideNum, stepIndex) {
  await page.goto(`${fileUrl}#${slideNum}`, { waitUntil: "load" });
  for (let i = 0; i < stepIndex; i += 1) {
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(120);
  }
  await waitStepAssets(slideNum);
}

for (let slideNum = 1; slideNum <= 12; slideNum += 1) {
  const steps = STEPPED_SLIDES[slideNum];
  if (steps) {
    for (let s = 0; s < steps; s += 1) {
      await gotoSlideStep(slideNum, s);
      const suffix =
        slideNum === 8 ? `s${s}` : `s${s + 1}`;
      const out = path.join(
        previewDir,
        `slide-${String(slideNum).padStart(2, "0")}-${suffix}.png`
      );
      await page.locator("#stage").screenshot({ path: out });
    }
    continue;
  }
  await page.goto(`${fileUrl}#${slideNum}`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  const out = path.join(previewDir, `slide-${String(slideNum).padStart(2, "0")}.png`);
  await page.locator("#stage").screenshot({ path: out });
}

await gotoSlideStep(8, 0);

const slide8Overlap = await page.evaluate(() => {
  const svg = document.getElementById("arch-routing-svg");
  if (!svg) return { ok: false, error: "missing svg" };

  function expand(bbox, pad = 1) {
    return {
      x: bbox.x - pad,
      y: bbox.y - pad,
      width: bbox.width + pad * 2,
      height: bbox.height + pad * 2,
    };
  }

  function intersects(a, b) {
    return !(
      a.x + a.width <= b.x ||
      b.x + b.width <= a.x ||
      a.y + a.height <= b.y ||
      b.y + b.height <= a.y
    );
  }

  function contains(outer, inner) {
    return (
      inner.x >= outer.x - 0.5 &&
      inner.y >= outer.y - 0.5 &&
      inner.x + inner.width <= outer.x + outer.width + 0.5 &&
      inner.y + inner.height <= outer.y + outer.height + 0.5
    );
  }

  const texts = [...svg.querySelectorAll("text")];
  const textBoxes = texts.map((el) => {
    const b = el.getBBox();
    return { el, label: (el.textContent || "").trim(), box: expand(b) };
  });

  const nodeRects = [...svg.querySelectorAll("g.arch-node > rect")].map((rect) => ({
    id: rect.parentElement?.id || "",
    box: expand(rect.getBBox(), 2),
  }));
  const zoneRect = svg.querySelector("rect.arch-zone");

  function hostForText(el) {
    const inNode = el.closest("g.arch-node");
    if (inNode) {
      const rect = inNode.querySelector(":scope > rect");
      if (rect) return { kind: "node", id: inNode.id, box: expand(rect.getBBox(), 2) };
    }
    const inPill = el.closest("g.arch-pill");
    if (inPill) {
      const rect = inPill.querySelector(":scope > rect");
      if (rect) return { kind: "pill", box: expand(rect.getBBox(), 1) };
    }
    if (el.classList.contains("arch-zone-label") && zoneRect) {
      return { kind: "zone", box: expand(zoneRect.getBBox(), 2) };
    }
    return null;
  }

  const issues = [];

  for (let i = 0; i < textBoxes.length; i += 1) {
    for (let j = i + 1; j < textBoxes.length; j += 1) {
      if (intersects(textBoxes[i].box, textBoxes[j].box)) {
        issues.push({
          type: "text-text",
          a: textBoxes[i].label,
          b: textBoxes[j].label,
        });
      }
    }
  }

  for (const { el, label, box } of textBoxes) {
    const host = hostForText(el);
    if (!host || !contains(host.box, box)) {
      issues.push({ type: "text-outside-host", label, host: host?.kind || "none" });
    }
    for (const node of nodeRects) {
      if (host?.kind === "node" && node.id === host.id) continue;
      if (intersects(box, node.box)) {
        issues.push({ type: "text-foreign-node", label, node: node.id });
        break;
      }
    }
  }

  return {
    ok: issues.length === 0,
    textCount: textBoxes.length,
    issues,
  };
});

const slide7Fit = await page.evaluate(async () => {
  document.querySelectorAll(".slide").forEach((s, i) => {
    s.classList.toggle("is-active", i === 6);
  });
  window.__deck?.show(6);
  await new Promise((r) => setTimeout(r, 100));
  const nodes = [...document.querySelectorAll('#nav-tree [data-node]')];
  const results = nodes.map((el, idx) => {
    const label =
      el.querySelector(".nav-node__title")?.textContent?.trim() ||
      el.textContent?.trim().slice(0, 40) ||
      `node-${idx}`;
    const ok =
      el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1;
    return {
      label,
      ok,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    };
  });
  return results;
});

let navOk = true;
for (const slideNum of [4, 5, 6, 8]) {
  await gotoSlideStep(slideNum, 0);
  for (let s = 0; s < STEPPED_SLIDES[slideNum]; s += 1) {
    const active = await page.evaluate(() => ({
      slide: [...document.querySelectorAll(".slide")].findIndex((x) => x.classList.contains("is-active")) + 1,
      step: parseInt(document.querySelector(".slide.is-active")?.dataset.currentStep || "0", 10),
    }));
    if (active.slide !== slideNum || active.step !== s) {
      console.error("Nav forward mismatch", slideNum, s, active);
      navOk = false;
    }
    if (s < STEPPED_SLIDES[slideNum] - 1) {
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(100);
    }
  }
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(100);
  const nextSlide = await page.evaluate(
    () => [...document.querySelectorAll(".slide")].findIndex((x) => x.classList.contains("is-active")) + 1
  );
  if (nextSlide !== slideNum + 1) {
    console.error("Expected advance to slide", slideNum + 1, "got", nextSlide);
    navOk = false;
  }
  for (let back = 0; back < STEPPED_SLIDES[slideNum]; back += 1) {
    await page.keyboard.press("ArrowLeft");
    await page.waitForTimeout(80);
  }
}

await browser.close();

if (errors.length) {
  console.error("Console errors:", errors);
  process.exit(1);
}
if (!navOk) {
  process.exit(1);
}

console.log("Slide 8 SVG overlap check:");
console.log(JSON.stringify(slide8Overlap, null, 2));
if (!slide8Overlap.ok) {
  console.error("Slide 8 overlap issues:", slide8Overlap.issues);
  process.exit(1);
}

console.log("Slide 7 text fit check:");
console.log(JSON.stringify(slide7Fit, null, 2));
const bad = slide7Fit.filter((r) => !r.ok);
if (bad.length) {
  console.error("Slide 7 overflow nodes:", bad);
  process.exit(1);
}
console.log(`Previews written to ${previewDir}`);