/**
 * Forward-only transition: slide 1 (Title) → slide 2 (Problem).
 */
(function () {
  const DURATION_MS = 2700;
  const REV_END_MS = 750;
  const STAGE_W = 1920;
  const STAGE_H = 1080;
  const VEHICLE_W = 336;
  const VEHICLE_VB_W = 168;
  const VEHICLE_VB_H = 70;
  const VEHICLE_H = Math.round((VEHICLE_W * VEHICLE_VB_H) / VEHICLE_VB_W);

  let active = false;
  let skipRequested = false;

  function prefersReducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function vehicleSvg() {
    return `<svg class="deck-vehicle-svg" viewBox="0 0 ${VEHICLE_VB_W} ${VEHICLE_VB_H}" width="${VEHICLE_W}" height="${VEHICLE_H}" aria-hidden="true" focusable="false">
      <g class="deck-pickup">
        <circle cx="46" cy="61" r="9" fill="#3d3d3d"/>
        <circle cx="46" cy="61" r="4.5" fill="#9aa0a6"/>
        <circle cx="120" cy="61" r="9" fill="#3d3d3d"/>
        <circle cx="120" cy="61" r="4.5" fill="#9aa0a6"/>

        <path fill="#6a1021" d="M10 53H158V56H10Z"/>

        <path fill="#801328" d="
          M12 51V40H50L54 38L58 23.5H97.5L103.5 26.5V32.2
          L109 34.5L162 40.5V51H12Z"/>

        <path fill="#6a1021" d="M14 39.5H48V44.5H14Z"/>
        <path fill="none" stroke="#5a0e1c" stroke-width="1" d="M12 40V51"/>
        <path fill="none" stroke="#6a1021" stroke-width="0.65" d="M50 38V51" opacity="0.75"/>

        <path fill="#6a1021" opacity="0.42" d="M109 34.5H158V41H109Z"/>

        <rect x="157" y="42.5" width="8.5" height="8.5" rx="0.8" fill="#6a1021"/>
        <rect x="159" y="44.5" width="1.3" height="6" fill="#430a16"/>
        <rect x="161.8" y="44.5" width="1.3" height="6" fill="#430a16"/>
        <rect x="164.6" y="44.5" width="1.3" height="6" fill="#430a16"/>
        <rect x="151" y="45.5" width="5" height="3.8" rx="1" fill="#ebe3e5"/>

        <rect x="12" y="44.2" width="2.8" height="4.8" rx="0.7" fill="#5c0f1d"/>

        <path fill="#c8d8e8" d="M102 32.2L106.2 26.8L99 25.3L95.8 30.2Z"/>
        <path fill="#801328" d="M102 32.2L106.2 26.8L104.8 26.5L101.5 31.2Z"/>
        <rect x="77.2" y="26.2" width="13.8" height="8.3" rx="0.8" fill="#c8d8e8"/>
        <rect x="70.2" y="27.2" width="5.3" height="7.3" rx="0.8" fill="#b8c8d8"/>

        <path fill="#801328" d="M109 26.2H112.2V29H109.8L109 28.2Z"/>

        <line x1="90.5" y1="34.8" x2="90.5" y2="51" stroke="#6a1021" stroke-width="0.75"/>
        <rect x="92.5" y="44.5" width="4.5" height="1.5" rx="0.45" fill="#6a1021"/>

        <ellipse cx="46" cy="51.2" rx="11.5" ry="4.5" fill="#801328"/>
        <ellipse cx="120" cy="51.2" rx="11.5" ry="4.5" fill="#801328"/>
      </g>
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
    const wheelY = baseY + (61 / VEHICLE_VB_H) * VEHICLE_H;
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
    vehicleMarkup: vehicleSvg,
    vehicleDisplayHeight: VEHICLE_H,
  };
})();