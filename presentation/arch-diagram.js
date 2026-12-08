(function () {
  const svg = document.getElementById("arch-routing-svg");
  if (!svg) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const NODE_IDS = [
    "node-browser",
    "node-apache",
    "node-express",
    "node-mysql",
    "node-google",
    "node-smtp",
    "node-vercel",
    "node-groq",
    "node-ec2",
  ];

  const STEPS = [
    { nodes: NODE_IDS, segments: [] },
    {
      nodes: ["node-browser", "node-apache"],
      segments: [{ path: "seg-load-out", return: "seg-load-back" }],
    },
    {
      nodes: ["node-browser", "node-google", "node-express", "node-mysql"],
      // Sign-in paths hit the duration cap, so the dot outruns steps 1, 3, and 4.
      // Stretch this step's travel by 30%.
      durationScale: 1.3,
      segments: [
        { path: "seg-auth-b-g" },
        { path: "seg-auth-b-ex" },
        { path: "seg-auth-ex-g", return: true },
        { path: "seg-auth-ex-db" },
      ],
    },
    {
      nodes: ["node-browser", "node-apache", "node-express", "node-mysql"],
      segments: [
        { path: "seg-api-b-ap" },
        { path: "seg-api-ap-ex" },
        { path: "seg-api-ex-db" },
        { path: "seg-api-db-ex", return: true },
        { path: "seg-api-ex-ap", return: true },
        { path: "seg-api-ap-b", return: true },
      ],
    },
    {
      nodes: ["node-express", "node-smtp"],
      segments: [{ path: "seg-mail-ex-smtp" }],
    },
    {
      nodes: ["node-browser", "node-express", "node-vercel", "node-groq"],
      segments: [
        { path: "seg-asst-ex-ver" },
        { path: "seg-asst-ver-groq" },
        { path: "seg-asst-groq-ver", return: true },
        { path: "seg-asst-ver-ex", return: true },
        { path: "seg-asst-ex-b", return: true },
        { path: "seg-asst-b-ex" },
      ],
    },
  ];

  let animToken = 0;

  function clearActive() {
    svg.querySelectorAll(".arch-seg").forEach((p) => {
      p.classList.remove("is-active", "is-return");
    });
    NODE_IDS.forEach((id) => {
      svg.getElementById(id)?.classList.remove("is-lit", "is-dim");
    });
    const dot = svg.getElementById("arch-packet");
    if (dot) dot.style.opacity = "0";
  }

  function dimOthers(activeSet) {
    NODE_IDS.forEach((id) => {
      const el = svg.getElementById(id);
      if (!el) return;
      if (activeSet.includes(id)) {
        el.classList.add("is-lit");
        el.classList.remove("is-dim");
      } else {
        el.classList.add("is-dim");
        el.classList.remove("is-lit");
      }
    });
    const ec2 = svg.getElementById("node-ec2");
    if (ec2) {
      const ec2Active =
        activeSet.includes("node-apache") ||
        activeSet.includes("node-express") ||
        activeSet.includes("node-mysql") ||
        activeSet.includes("node-ec2");
      ec2.classList.toggle("is-lit", ec2Active);
      ec2.classList.toggle("is-dim", !ec2Active);
    }
  }

  async function animateSegments(segments, token, durationScale) {
    const dot = svg.getElementById("arch-packet");
    if (!dot || reducedMotion) return;
    const pace = durationScale > 0 ? durationScale : 1;

    for (const seg of segments) {
      if (token !== animToken) return;
      const pathEl = svg.getElementById(seg.path);
      if (!pathEl) continue;
      pathEl.classList.add("is-active");
      if (seg.return) pathEl.classList.add("is-return");

      const length = pathEl.getTotalLength();
      const PACKET_DURATION_SCALE = 1 / 0.7;
      const duration =
        Math.max(520, Math.min(1200, length * 2.2)) * PACKET_DURATION_SCALE * pace;
      dot.style.opacity = "1";

      await new Promise((resolve) => {
        const start = performance.now();
        function frame(now) {
          if (token !== animToken) return resolve();
          const t = Math.min(1, (now - start) / duration);
          const point = pathEl.getPointAtLength(length * t);
          dot.setAttribute("cx", String(point.x));
          dot.setAttribute("cy", String(point.y));
          if (t < 1) requestAnimationFrame(frame);
          else resolve();
        }
        requestAnimationFrame(frame);
      });

      if (seg.return) {
        pathEl.classList.add("is-active");
      }
    }
    dot.style.opacity = reducedMotion ? "0" : "0.35";
  }

  function applyArchStep(step) {
    animToken += 1;
    const token = animToken;
    clearActive();

    const spec = STEPS[step] || STEPS[0];
    if (step === 0) {
      NODE_IDS.forEach((id) => svg.getElementById(id)?.classList.remove("is-dim"));
      return;
    }

    dimOthers(spec.nodes);
    if (spec.segments.length === 0) return;

    spec.segments.forEach((seg) => {
      const pathEl = svg.getElementById(seg.path);
      if (!pathEl) return;
      pathEl.classList.add("is-active");
      if (seg.return) pathEl.classList.add("is-return");
    });

    animateSegments(spec.segments, token, spec.durationScale);
  }

  window.addEventListener("deck-step", (e) => {
    const slideEl = document.querySelector('.slide.arch-slide[data-slide="8"]');
    if (!slideEl || !slideEl.classList.contains("is-active")) return;
    if (e.detail.slideNumber !== 8) return;
    applyArchStep(e.detail.step);
  });

  const slideEl = document.querySelector('.slide.arch-slide[data-slide="8"]');
  if (slideEl?.classList.contains("is-active")) {
    const step = parseInt(slideEl.dataset.currentStep || "0", 10);
    applyArchStep(step);
  }
})();