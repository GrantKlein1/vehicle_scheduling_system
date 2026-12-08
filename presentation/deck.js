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
  let stepIndex = 0;
  let presenterWindow = null;

  function parseHash() {
    const raw = window.location.hash.replace(/^#/, "");
    const parts = raw.split(/[.-]/);
    const n = parseInt(parts[0], 10);
    const slideIdx = Number.isFinite(n) && n >= 1 && n <= slides.length ? n - 1 : 0;
    const stepPart = parts[1] != null ? parseInt(parts[1], 10) : 1;
    const step = Number.isFinite(stepPart) ? Math.max(0, stepPart - 1) : 0;
    return { slideIdx, step };
  }

  function stepCount(i) {
    const n = parseInt(slides[i]?.dataset.steps || "1", 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }

  function isStepped(i) {
    return stepCount(i) > 1;
  }

  function setHash(i, step) {
    const stepped = isStepped(i);
    const next = stepped ? `#${i + 1}-${step + 1}` : `#${i + 1}`;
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

  function applyStep(slideEl, step) {
    if (!slideEl) return;
    const count = stepCount(index);
    const clamped = Math.max(0, Math.min(count - 1, step));
    slideEl.dataset.currentStep = String(clamped);

    slideEl.querySelectorAll(".step-shot").forEach((shot) => {
      const shotN = parseInt(shot.dataset.step || "0", 10);
      shot.classList.toggle("is-active", shotN === clamped + 1);
    });

    slideEl.querySelectorAll(".step-track").forEach((track) => {
      const trackN = parseInt(track.dataset.step || "0", 10);
      track.classList.toggle("is-active", trackN === clamped + 1);
    });

    const captionEl = slideEl.querySelector("[data-arch-caption]");
    const captions = slideEl.dataset.archCaptions;
    if (captionEl && captions) {
      try {
        const list = JSON.parse(captions);
        captionEl.textContent = list[clamped] || "";
      } catch {
        /* ignore */
      }
    }

    const noteEl = slideEl.querySelector("[data-step-note]");
    const stepNotes = slideEl.dataset.stepNotes;
    if (noteEl && stepNotes) {
      try {
        const list = JSON.parse(stepNotes);
        noteEl.textContent = list[clamped] || "";
      } catch {
        /* ignore */
      }
    }

    window.dispatchEvent(
      new CustomEvent("deck-step", {
        detail: { slideIndex: index, slideNumber: index + 1, step: clamped },
      })
    );
  }

  function show(i, opts = {}) {
    const nextIndex = Math.max(0, Math.min(slides.length - 1, i));
    const enteringNewSlide = nextIndex !== index;
    index = nextIndex;

    if (opts.step != null) {
      stepIndex = Math.max(0, Math.min(stepCount(index) - 1, opts.step));
    } else if (enteringNewSlide && !opts.keepStep) {
      stepIndex = 0;
    }

    slides.forEach((el, j) => {
      el.classList.toggle("is-active", j === index);
    });

    applyStep(slides[index], stepIndex);

    if (counterEl) {
      let label = `${index + 1} / ${slides.length}`;
      if (isStepped(index)) {
        label += ` · ${stepIndex + 1}/${stepCount(index)}`;
      }
      counterEl.textContent = label;
    }
    setHash(index, stepIndex);
    syncPresenter();
  }

  function next() {
    if (window.__deckTransition12?.isActive?.()) {
      window.__deckTransition12.skip();
      return;
    }
    if (isStepped(index) && stepIndex < stepCount(index) - 1) {
      stepIndex += 1;
      applyStep(slides[index], stepIndex);
      setHash(index, stepIndex);
      syncPresenter();
      return;
    }
    if (index === 0 && stage) {
      const slideFrom = slides[0];
      const slideTo = slides[1];
      stepIndex = 0;
      window.__deckTransition12?.run(stage, slideFrom, slideTo, () => {
        show(1, { keepStep: true });
      });
      return;
    }
    stepIndex = 0;
    show(index + 1);
  }

  function prev() {
    if (isStepped(index) && stepIndex > 0) {
      stepIndex -= 1;
      applyStep(slides[index], stepIndex);
      setHash(index, stepIndex);
      syncPresenter();
      return;
    }
    const newIndex = index - 1;
    if (newIndex < 0) return;
    const lastStep = stepCount(newIndex) - 1;
    show(newIndex, { step: lastStep, keepStep: true });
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

  function slideMeta(i, step) {
    const el = slides[i];
    const title = el.querySelector(".slide-title, h1")?.textContent?.trim() || `Slide ${i + 1}`;
    let notes = el.querySelector(".slide-note")?.textContent?.trim() || "";
    const stepNotes = el.dataset.stepNotes;
    if (stepNotes) {
      try {
        const list = JSON.parse(stepNotes);
        if (list[step]) notes = list[step];
      } catch {
        /* ignore */
      }
    }
    const stepped = isStepped(i);
    const stepLabel = stepped ? ` (step ${step + 1}/${stepCount(i)})` : "";
    return { title: `${title}${stepLabel}`, notes };
  }

  function syncPresenter() {
    if (!presenterWindow || presenterWindow.closed) return;
    const cur = slideMeta(index, stepIndex);
    const nxt =
      index < slides.length - 1 || (isStepped(index) && stepIndex < stepCount(index) - 1)
        ? slideMeta(
            isStepped(index) && stepIndex < stepCount(index) - 1 ? index : index + 1,
            isStepped(index) && stepIndex < stepCount(index) - 1 ? stepIndex + 1 : 0
          )
        : { title: "(end)" };
    presenterWindow.postMessage(
      {
        type: "deck-update",
        index: index + 1,
        total: slides.length,
        step: stepIndex + 1,
        stepTotal: stepCount(index),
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
    if (window.__deckTransition12?.isActive?.()) {
      if ([" ", "ArrowRight", "ArrowDown", "PageDown", "Enter"].includes(e.key)) {
        e.preventDefault();
        window.__deckTransition12.skip();
      }
      return;
    }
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
        stepIndex = 0;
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
    const parsed = parseHash();
    show(parsed.slideIdx, { step: parsed.step, keepStep: true });
    scaleStage();
    window.addEventListener("resize", scaleStage);
    window.addEventListener("keydown", onKey);
    window.addEventListener("hashchange", () => {
      const p = parseHash();
      show(p.slideIdx, { step: p.step, keepStep: true });
    });
    stage?.addEventListener("click", (e) => {
      if (window.__deckTransition12?.isActive?.()) return;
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
      const stepLabel =
        e.data.stepTotal > 1 ? ` · step ${e.data.step} of ${e.data.stepTotal}` : "";
      document.getElementById("p-slide-num").textContent =
        `Slide ${e.data.index} of ${e.data.total}${stepLabel}`;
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

  window.__deck = { show, next, prev, getIndex: () => index, getStep: () => stepIndex };
})();