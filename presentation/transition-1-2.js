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
      <defs>
        <mask id="arches">
          <rect x="0" y="0" width="168" height="70" fill="#fff"/>
          <circle cx="44" cy="55" r="12" fill="#000"/>
          <circle cx="132" cy="55" r="12" fill="#000"/>
        </mask>
      </defs>
      <g>
        <circle cx="44" cy="55" r="9.5" fill="#3d3d3d"/>
        <circle cx="44" cy="55" r="4.6" fill="#9aa0a6"/>
        <circle cx="132" cy="55" r="9.5" fill="#3d3d3d"/>
        <circle cx="132" cy="55" r="4.6" fill="#9aa0a6"/>

        <g mask="url(#arches)">
          <path fill="#801328" d="
            M6 55
            L6 33
            Q6 31.5 7.5 31.5
            L62 31.5
            L62 15
            Q62 12.5 64.5 12.5
            L97 12.5
            Q99 12.5 100.2 14.2
            L109.5 29
            L154 31
            Q160 31.3 160 36
            L160 52
            Q160 55 157 55
            Z"/>
          <path fill="#6a1021" d="M6 49 L160 49 L160 55 L6 55 Z" opacity="0.55"/>
          <path fill="#6a1021" d="M9 31.5 L60 31.5 L60 35 L9 35 Z" opacity="0.45"/>
          <line x1="14" y1="32" x2="14" y2="49" stroke="#5a0e1c" stroke-width="0.9"/>
          <line x1="62" y1="31.5" x2="62" y2="49" stroke="#5a0e1c" stroke-width="0.9"/>
        </g>

        <rect x="66" y="16.5" width="8" height="11" rx="1.2" fill="#b8c8d8"/>
        <path fill="#c8d8e8" d="M77 16.5 L95.5 16.5 L95.5 27.5 L77 27.5 Z"/>
        <path fill="#c8d8e8" d="M98.2 16.5 L101 16.8 L107.6 27.5 L98.2 27.5 Z"/>
        <path d="M76 16 L76 49" stroke="#5a0e1c" stroke-width="0.8" opacity="0.8"/>
        <path d="M97 28.5 L97 49" stroke="#5a0e1c" stroke-width="0.8" opacity="0.8"/>
        <rect x="79" y="32" width="5.5" height="1.6" rx="0.8" fill="#5a0e1c"/>
        <path fill="#6a1021" d="M100 29.5 L103.5 29.5 L103.5 32.5 L100.8 32.5 Z"/>
        <path d="M110 33.5 L156 35" stroke="#6a1021" stroke-width="0.8" opacity="0.7"/>
        <rect x="154.5" y="36.5" width="5" height="4.5" rx="1" fill="#ebe3e5"/>
        <rect x="159.2" y="37" width="1.2" height="9" fill="#430a16"/>
        <rect x="156" y="46" width="5" height="4" rx="1" fill="#6a1021"/>
        <rect x="6.3" y="36" width="2.4" height="6" rx="0.7" fill="#ffdad9" opacity="0.85"/>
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
    const wheelY = baseY + (55 / VEHICLE_VB_H) * VEHICLE_H;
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