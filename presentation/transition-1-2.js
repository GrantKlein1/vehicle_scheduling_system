/**
 * Forward-only transition: slide 1 (Title) → slide 2 (Problem).
 */
(function () {
  const DURATION_MS = 2700;
  const REV_END_MS = 750;
  const STAGE_W = 1920;
  const STAGE_H = 1080;
  const VEHICLE_W = 336;

  let active = false;
  let skipRequested = false;

  function prefersReducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function vehicleSvg() {
    return `<svg class="deck-vehicle-svg" viewBox="0 0 140 56" width="${VEHICLE_W}" height="${Math.round((VEHICLE_W * 56) / 140)}" aria-hidden="true" focusable="false">
      <rect x="8" y="22" width="118" height="26" rx="4" fill="#6a1021"/>
      <path d="M28 22h52l14-10h26v10H28z" fill="#801328"/>
      <rect x="44" y="12" width="22" height="14" rx="2" fill="#c8d8e8" opacity="0.95"/>
      <rect x="70" y="14" width="18" height="12" rx="2" fill="#c8d8e8" opacity="0.85"/>
      <circle cx="38" cy="48" r="9" fill="#3d3d3d"/>
      <circle cx="38" cy="48" r="4.5" fill="#9aa0a6"/>
      <circle cx="102" cy="48" r="9" fill="#3d3d3d"/>
      <circle cx="102" cy="48" r="4.5" fill="#9aa0a6"/>
      <rect x="10" y="28" width="6" height="4" rx="1" fill="#ffdad9" opacity="0.8"/>
    </svg>`;
  }

  function createOverlay(stage, slideFrom, slideTo) {
    const root = document.createElement("div");
    root.id = "deck-transition-1-2";
    root.className = "deck-transition";
    root.innerHTML = `
      <div class="deck-transition__to"></div>
      <div class="deck-transition__from"></div>
      <div class="deck-transition__dust-layer" aria-hidden="true"></div>
      <div class="deck-transition__vehicle-wrap">
        ${vehicleSvg()}
      </div>`;

    const fromHost = root.querySelector(".deck-transition__from");
    const toHost = root.querySelector(".deck-transition__to");
    toHost.appendChild(slideTo.cloneNode(true));
    fromHost.appendChild(slideFrom.cloneNode(true));
    stage.appendChild(root);
    return root;
  }

  let lastClusterMs = 0;
  function spawnDustCluster(layer, x, y) {
    const cluster = document.createElement("span");
    cluster.className = "deck-transition__dust-cluster";
    cluster.style.left = `${x}px`;
    cluster.style.top = `${y}px`;
    layer.appendChild(cluster);
    cluster.addEventListener("animationend", () => cluster.remove());
  }

  function easeOutCubic(t) {
    return 1 - (1 - t) ** 3;
  }

  function runTransition(stage, slideFrom, slideTo, onComplete) {
    if (active) return Promise.resolve();
    if (prefersReducedMotion()) {
      onComplete();
      return Promise.resolve();
    }

    active = true;
    skipRequested = false;
    lastClusterMs = 0;

    const overlay = createOverlay(stage, slideFrom, slideTo);
    const vehicleWrap = overlay.querySelector(".deck-transition__vehicle-wrap");
    const dustLayer = overlay.querySelector(".deck-transition__dust-layer");
    const fromLayer = overlay.querySelector(".deck-transition__from");

    const startX = -VEHICLE_W * 0.45;
    const endX = STAGE_W + VEHICLE_W * 0.35;
    const baseY = STAGE_H * 0.58;
    const wheelY = baseY + Math.round((VEHICLE_W * 56) / 140) - 18;
    let lastDustX = startX;

    const started = performance.now();
    fromLayer.style.clipPath = "inset(0 0 0 0%)";

    let done = null;
    function finish() {
      overlay.remove();
      active = false;
      done?.();
      done = null;
    }

    function maybeDust(x, now) {
      if (now - lastClusterMs < 70) return;
      lastClusterMs = now;
      spawnDustCluster(dustLayer, x - VEHICLE_W * 0.22, wheelY);
      spawnDustCluster(dustLayer, x - VEHICLE_W * 0.38, wheelY + 6);
    }

    function frame(now) {
      const elapsed = skipRequested ? DURATION_MS : now - started;
      const t = Math.min(1, elapsed / DURATION_MS);

      let x = startX;
      let y = baseY;
      let wipeLeft = 0;
      let shake = 0;

      if (elapsed < REV_END_MS) {
        const rev = elapsed / REV_END_MS;
        shake = Math.sin(rev * Math.PI * 7) * (1 - rev) * 6;
        y += Math.sin(rev * Math.PI * 5) * 4 * (1 - rev * 0.35);
        if (rev > 0.2 && rev < 0.85 && Math.floor(rev * 12) % 3 === 0) {
          maybeDust(startX + VEHICLE_W * 0.12, now);
        }
      } else {
        const driveT = (elapsed - REV_END_MS) / (DURATION_MS - REV_END_MS);
        const eased = easeOutCubic(Math.min(1, driveT));
        x = startX + (endX - startX) * eased;
        wipeLeft = Math.min(100, Math.max(0, ((x + VEHICLE_W * 0.42) / STAGE_W) * 100));
        if (x - lastDustX > 55) {
          lastDustX = x;
          maybeDust(x, now);
        }
      }

      vehicleWrap.style.transform = `translate(${x + shake}px, ${y}px)`;
      fromLayer.style.clipPath = `inset(0 0 0 ${wipeLeft}%)`;

      if (t >= 1) {
        finish();
        return;
      }
      requestAnimationFrame(frame);
    }

    document.body.classList.add("deck-transition-active");
    const onKey = (e) => {
      if (!active) return;
      if ([" ", "ArrowRight", "ArrowDown", "PageDown", "Enter"].includes(e.key)) {
        e.preventDefault();
        skipRequested = true;
      }
    };
    window.addEventListener("keydown", onKey, true);

    return new Promise((resolve) => {
      done = () => {
        window.removeEventListener("keydown", onKey, true);
        document.body.classList.remove("deck-transition-active");
        onComplete();
        resolve();
      };
      requestAnimationFrame(frame);
    });
  }

  window.__deckTransition12 = {
    run: runTransition,
    isActive: () => active,
    skip: () => {
      skipRequested = true;
    },
    durationMs: DURATION_MS,
  };
})();