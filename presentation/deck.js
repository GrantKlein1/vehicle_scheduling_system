(function () {
  const STAGE_W = 1920;
  const STAGE_H = 1080;

  const params = new URLSearchParams(window.location.search);
  const isPresenterView = params.get("presenter") === "1";

  const slides = Array.from(document.querySelectorAll(".slide"));
  const stageWrap = document.getElementById("stage-wrap");
  const stage = document.getElementById("stage");
  const counterEl = document.getElementById("slide-counter");

  let index = 0;
  let presenterWindow = null;

  function parseHash() {
    const raw = window.location.hash.replace(/^#/, "");
    const n = parseInt(raw, 10);
    if (Number.isFinite(n) && n >= 1 && n <= slides.length) {
      return n - 1;
    }
    return 0;
  }

  function setHash(i) {
    const next = `#${i + 1}`;
    if (window.location.hash !== next) {
      window.history.replaceState(null, "", next);
    }
  }

  function refreshFooters() {
    const total = slides.length;
    slides.forEach((el, j) => {
      const foot = el.querySelector(".slide-footer");
      if (foot) {
        foot.textContent = `${j + 1} / ${total}`;
      }
    });
  }

  function show(i) {
    index = Math.max(0, Math.min(slides.length - 1, i));
    slides.forEach((el, j) => {
      el.classList.toggle("is-active", j === index);
    });
    if (counterEl) {
      counterEl.textContent = `${index + 1} / ${slides.length}`;
    }
    setHash(index);
    syncPresenter();
  }

  function next() {
    show(index + 1);
  }

  function prev() {
    show(index - 1);
  }

  function scaleStage() {
    if (!stageWrap || isPresenterView) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scale = Math.min(vw / STAGE_W, vh / STAGE_H);
    stageWrap.style.transform = `scale(${scale})`;
    const ox = (vw - STAGE_W * scale) / 2;
    const oy = (vh - STAGE_H * scale) / 2;
    stageWrap.style.marginLeft = `${ox}px`;
    stageWrap.style.marginTop = `${oy}px`;
  }

  function slideMeta(i) {
    const el = slides[i];
    return {
      title: el.querySelector(".slide-title, h1")?.textContent?.trim() || `Slide ${i + 1}`,
      notes: el.querySelector(".slide-note")?.textContent?.trim() || "",
    };
  }

  function syncPresenter() {
    if (!presenterWindow || presenterWindow.closed) return;
    const cur = slideMeta(index);
    const nxt = index < slides.length - 1 ? slideMeta(index + 1) : { title: "(end)" };
    presenterWindow.postMessage(
      {
        type: "deck-update",
        index: index + 1,
        total: slides.length,
        title: cur.title,
        notes: cur.notes,
        nextTitle: nxt.title,
      },
      "*"
    );
  }

  function openPresenter() {
    const url = `${window.location.pathname}?presenter=1`;
    presenterWindow = window.open(url, "vss-presenter", "width=640,height=720");
    setTimeout(syncPresenter, 400);
  }

  function onKey(e) {
    if (isPresenterView) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;

    switch (e.key) {
      case "ArrowRight":
      case "ArrowDown":
      case " ":
      case "PageDown":
        e.preventDefault();
        next();
        break;
      case "ArrowLeft":
      case "ArrowUp":
      case "PageUp":
        e.preventDefault();
        prev();
        break;
      case "Home":
        e.preventDefault();
        show(0);
        break;
      case "End":
        e.preventDefault();
        show(slides.length - 1);
        break;
      case "f":
      case "F":
        e.preventDefault();
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen?.();
        } else {
          document.exitFullscreen?.();
        }
        break;
      case "n":
      case "N":
        e.preventDefault();
        openPresenter();
        break;
      default:
        break;
    }
  }

  function initMainDeck() {
    document.body.classList.remove("presenter-mode");
    refreshFooters();
    index = parseHash();
    show(index);
    scaleStage();
    window.addEventListener("resize", scaleStage);
    window.addEventListener("keydown", onKey);
    window.addEventListener("hashchange", () => show(parseHash()));
    stage?.addEventListener("click", (e) => {
      const rect = stage.getBoundingClientRect();
      const x = e.clientX - rect.left;
      if (x > rect.width / 2) next();
      else prev();
    });
    window.addEventListener("message", (e) => {
      if (e.data?.type === "presenter-ready") syncPresenter();
    });
  }

  function initPresenterPanel() {
    document.body.classList.add("presenter-mode");
    document.body.innerHTML = `
      <div class="presenter-panel">
        <p class="timer" id="p-timer">00:00</p>
        <p id="p-slide-num"></p>
        <h1 id="p-title"></h1>
        <div class="notes" id="p-notes"></div>
        <div class="next"><strong>Next:</strong> <span id="p-next"></span></div>
      </div>`;
    const timerEl = document.getElementById("p-timer");
    const started = Date.now();

    function tick() {
      const sec = Math.floor((Date.now() - started) / 1000);
      const m = String(Math.floor(sec / 60)).padStart(2, "0");
      const s = String(sec % 60).padStart(2, "0");
      timerEl.textContent = `${m}:${s}`;
    }
    setInterval(tick, 1000);
    tick();

    window.addEventListener("message", (e) => {
      if (e.data?.type !== "deck-update") return;
      document.getElementById("p-slide-num").textContent = `Slide ${e.data.index} of ${e.data.total}`;
      document.getElementById("p-title").textContent = e.data.title;
      document.getElementById("p-notes").textContent = e.data.notes;
      document.getElementById("p-next").textContent = e.data.nextTitle;
    });

    if (window.opener) {
      window.opener.postMessage({ type: "presenter-ready" }, "*");
    }
  }

  if (isPresenterView) {
    initPresenterPanel();
  } else {
    initMainDeck();
  }
})();