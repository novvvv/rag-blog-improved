// 글 본문의 '움직이는 그림'. 본문에 "::: 이름" 한 줄을 쓰면 서버(src/markdown.php)가 <figure class="demo" data-demo="이름">을
// 내보내고, 이 파일이 그 안에 그린다. 이름은 src/markdown.php의 DEMOS와 같아야 한다.
// 미니멀 디자인을 따른다: 종이 · 먹 · 회색만, 버튼 모양 없이 글자 링크, 가는 선. 색은 블로그 CSS 변수를 읽어 테마를 따라간다.
// 라이브러리 없이 canvas로 그리고, '동작 줄이기' 설정이면 움직임 없이 그린다.
(() => {
  const figures = document.querySelectorAll("figure.demo[data-demo]");
  if (!figures.length) return;

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sigmoid = (z) => 1 / (1 + Math.exp(-z));
  const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
  const num = (value, digits = 2) => value.toFixed(digits).replace("-", "−");

  const style = document.createElement("style");
  style.textContent = `
    .prose { counter-reset: demo; }
    figure.demo { counter-increment: demo; margin: 2.6em 0; text-align: center; text-indent: 0; }
    figure.demo canvas { display: block; width: 100%; touch-action: pan-y; cursor: crosshair; }
    .demo-controls { display: flex; flex-wrap: wrap; justify-content: center; align-items: baseline; gap: 6px 18px; margin-bottom: 14px; font-size: 12px; color: var(--muted, gray); }
    .demo-controls button { padding: 0; font: inherit; color: inherit; background: none; border: 0; cursor: pointer; }
    .demo-controls button:hover, .demo-controls button[aria-pressed="true"] { color: var(--ink, currentColor); }
    .demo-controls button[aria-pressed="true"] { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 4px; }
    .demo-controls label { display: inline-flex; align-items: center; gap: 8px; }
    .demo-controls var { font-family: var(--display, serif); font-size: 15px; color: var(--ink, currentColor); }
    .demo-controls output { min-width: 2.4em; font-family: var(--display, serif); font-size: 14px; font-variant-numeric: tabular-nums; text-align: left; color: var(--ink, currentColor); }
    .demo-controls input[type="range"] { width: 84px; height: 14px; margin: 0; background: none; cursor: pointer; -webkit-appearance: none; appearance: none; }
    .demo-controls input[type="range"]::-webkit-slider-runnable-track { height: 1px; background: var(--muted, gray); }
    .demo-controls input[type="range"]::-moz-range-track { height: 1px; background: var(--muted, gray); }
    .demo-controls input[type="range"]::-webkit-slider-thumb { width: 9px; height: 9px; margin-top: -4px; background: var(--ink, currentColor); border: 0; border-radius: 50%; -webkit-appearance: none; }
    .demo-controls input[type="range"]::-moz-range-thumb { width: 9px; height: 9px; background: var(--ink, currentColor); border: 0; border-radius: 50%; }
    .demo-readout { min-height: 1.8em; margin: 10px 0 0; font-size: 12.5px; font-variant-numeric: tabular-nums; color: var(--ink, currentColor); }
    .demo-readout em { font-style: normal; color: var(--muted, gray); }
    figure.demo figcaption { margin-top: 10px; font-size: 11.5px; color: var(--muted, gray); }
    figure.demo figcaption::before { content: "Fig. " counter(demo) "  —  "; font-family: var(--display, serif); font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; white-space: pre; }
  `;
  document.head.append(style);

  const BUILDERS = { "linear-vs-logistic": linearVsLogistic, sigmoid: sigmoidDemo };
  const redraws = [];
  figures.forEach((figure) => {
    const build = BUILDERS[figure.dataset.demo];
    if (build) redraws.push(build(figure));
  });
  const redrawAll = () => redraws.forEach((redraw) => redraw());
  // 테마를 바꾸면 색을 다시 읽고, 웹 글꼴(Cormorant)이 늦게 오면 그 글꼴로 다시 그린다
  new MutationObserver(redrawAll).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  document.fonts?.ready.then(redrawAll);

  // ── 공통 ──────────────────────────────────────────────

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  // 그림 틀: 위에 조작 줄, 가운데 canvas, 아래 읽기 줄. 서버가 넣은 figcaption(설명)은 맨 아래에 둔다
  function stage(figure, label, view, draw) {
    const caption = figure.querySelector("figcaption");
    const controls = element("div", "demo-controls");
    const canvas = element("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", label);
    const readout = element("p", "demo-readout");
    figure.insertBefore(controls, caption);
    figure.insertBefore(canvas, caption);
    figure.insertBefore(readout, caption);

    const ctx = canvas.getContext("2d");
    const plot = { ctx, w: 0, h: 0, pad: { l: 30, r: 8, t: 14, b: 36 } };
    const innerW = () => plot.w - plot.pad.l - plot.pad.r;
    const innerH = () => plot.h - plot.pad.t - plot.pad.b;
    plot.sx = (x) => plot.pad.l + ((x - view.x[0]) / (view.x[1] - view.x[0])) * innerW();
    plot.sy = (y) => plot.pad.t + ((view.y[1] - y) / (view.y[1] - view.y[0])) * innerH();
    plot.ix = (px) => view.x[0] + ((px - plot.pad.l) / innerW()) * (view.x[1] - view.x[0]);
    plot.clip = () => { ctx.beginPath(); ctx.rect(plot.pad.l, 0, innerW(), plot.h - plot.pad.b + 4); ctx.clip(); };

    new ResizeObserver(() => {
      const ratio = devicePixelRatio || 1;
      plot.w = canvas.clientWidth;
      plot.h = Math.round(Math.min(300, Math.max(210, plot.w * 0.5)));
      canvas.style.height = `${plot.h}px`;
      canvas.width = Math.round(plot.w * ratio);
      canvas.height = Math.round(plot.h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw();
    }).observe(figure);
    return { plot, controls, readout, canvas };
  }

  function colors(figure) {
    const css = getComputedStyle(figure);
    const pick = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    const display = pick("--display", css.fontFamily);
    const serif = pick("--serif", css.fontFamily);
    return {
      ink: css.color,
      paper: pick("--paper", "#fff"),
      soft: pick("--soft", css.color),
      muted: pick("--muted", "gray"),
      rule: pick("--rule", "rgba(128, 128, 128, 0.35)"),
      number: (size) => `${size}px ${display}`,
      text: (size, italic) => `${italic ? "italic " : ""}${size}px ${serif}`,
    };
  }

  function line(ctx, x1, y1, x2, y2) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function dot(ctx, x, y, radius, fill, stroke) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }

  // 눈금: 가는 가로선(0, 1 등)과 왼쪽 숫자, 아래 숫자, 오른쪽 아래 축 이름
  function axes(plot, c, yTicks, xTicks, xLabel) {
    const { ctx, pad } = plot;
    ctx.lineWidth = 1;
    ctx.strokeStyle = c.rule;
    ctx.fillStyle = c.muted;
    ctx.font = c.number(13);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    yTicks.forEach(([y, dashed]) => {
      ctx.setLineDash(dashed ? [1, 4] : []);
      line(ctx, pad.l, Math.round(plot.sy(y)) + 0.5, plot.w - pad.r, Math.round(plot.sy(y)) + 0.5);
      ctx.fillText(String(y), pad.l - 10, plot.sy(y));
    });
    ctx.setLineDash([]);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    xTicks.forEach((x) => ctx.fillText(String(x).replace("-", "−"), plot.sx(x), plot.h - pad.b + 10));
    ctx.font = c.text(11);
    ctx.textAlign = "right";
    ctx.fillText(xLabel, plot.w - pad.r, plot.h - 11);
  }

  // 함수 f의 그래프 (x0 ~ x1). inside(y)가 거짓인 구간은 outside 모양(회색 점선 등)으로 그린다
  function curve(plot, f, x0, x1, inside = () => true, outside = null) {
    const { ctx } = plot;
    const steps = Math.max(2, Math.ceil(plot.sx(x1) - plot.sx(x0)));
    const runs = [];
    for (let i = 0; i <= steps; i++) {
      const x = x0 + ((x1 - x0) * i) / steps;
      const y = f(x);
      const ok = inside(y);
      if (!runs.length || runs.at(-1).ok !== ok) {
        const prev = runs.at(-1)?.points.at(-1);
        runs.push({ ok, points: prev ? [prev] : [] });
      }
      runs.at(-1).points.push([plot.sx(x), plot.sy(y)]);
    }
    const base = { stroke: ctx.strokeStyle, dash: ctx.getLineDash(), width: ctx.lineWidth };
    runs.forEach((run) => {
      const look = !run.ok && outside ? outside : base;
      ctx.strokeStyle = look.stroke;
      ctx.setLineDash(look.dash);
      ctx.lineWidth = look.width;
      ctx.beginPath();
      run.points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.stroke();
    });
    ctx.strokeStyle = base.stroke;
    ctx.setLineDash(base.dash);
    ctx.lineWidth = base.width;
  }

  // from → to 로 ms 동안 부드럽게. 돌려주는 함수를 부르면 멈춘다
  function tween(from, to, ms, step) {
    if (reduceMotion) { step(to); return () => {}; }
    const start = performance.now();
    let id = requestAnimationFrame(function frame(now) {
      const k = Math.min(1, (now - start) / ms);
      step(from + (to - from) * ease(k));
      if (k < 1) id = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(id);
  }

  function whenVisible(target, callback) {
    new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => callback(entry.isIntersecting, observer));
    }, { threshold: 0.35 }).observe(target);
  }

  function pointer(canvas, plot, onMove, onLeave) {
    const move = (event) => {
      const box = canvas.getBoundingClientRect();
      onMove(plot.ix(event.clientX - box.left));
    };
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerdown", move);
    canvas.addEventListener("pointerleave", onLeave);
  }

  // 읽기 줄: 문자열은 그대로, ["설명"] 은 작은 회색 글자(em)로
  function setReadout(readout, parts) {
    readout.replaceChildren(...parts.map((part) => (typeof part === "string" ? part : element("em", "", part[0]))));
  }

  // 글자 링크 고르기 (블로그의 카테고리 고르기처럼 고른 것만 먹색 + 밑줄)
  function toggles(controls, names, onPick) {
    const buttons = names.map((name, i) => {
      const button = element("button", "", name);
      button.type = "button";
      button.setAttribute("aria-pressed", String(i === 0));
      button.addEventListener("click", () => {
        buttons.forEach((other, j) => other.setAttribute("aria-pressed", String(j === i)));
        onPick(i);
      });
      controls.append(button);
      return button;
    });
    return buttons;
  }

  // ── 선형 회귀 vs 로지스틱 회귀: 공부 시간 → 합격 여부 ──────────────────

  function linearVsLogistic(figure) {
    const HOURS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 10];
    const PASS = [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 1];
    const MAX_X = 12;

    // 최소제곱 직선 y = a·x + b
    const n = HOURS.length;
    const meanX = HOURS.reduce((s, x) => s + x, 0) / n;
    const meanY = PASS.reduce((s, y) => s + y, 0) / n;
    let sxy = 0, sxx = 0;
    HOURS.forEach((x, i) => { sxy += (x - meanX) * (PASS[i] - meanY); sxx += (x - meanX) ** 2; });
    const a = sxy / sxx, b = meanY - a * meanX;

    // 로지스틱 회귀 p = σ(w·x + c): 경사하강법으로 맞춘다 (18개라 금방 끝남)
    let w = 0, c0 = 0;
    for (let step = 0; step < 20000; step++) {
      let gw = 0, gc = 0;
      HOURS.forEach((x, i) => { const err = sigmoid(w * x + c0) - PASS[i]; gw += err * x; gc += err; });
      w -= (0.05 * gw) / n;
      c0 -= (0.05 * gc) / n;
    }

    const state = { t: 0, drawn: reduceMotion ? 1 : 0, hover: null };
    const f = (x) => (1 - state.t) * (a * x + b) + state.t * sigmoid(w * x + c0);
    const { plot, controls, readout, canvas } = stage(figure,
      "공부 시간에 따른 합격 여부 점 18개와, 그 점들에 맞춘 직선 또는 S자 곡선",
      { x: [0, MAX_X], y: [-0.42, 1.42] }, draw);

    let stop = () => {};
    toggles(controls, ["선형 회귀", "로지스틱 회귀"], (target) => {
      stop();
      stop = tween(state.t, target, 900, (t) => { state.t = t; draw(); });
    });

    whenVisible(figure, (visible, observer) => {
      if (!visible) return;
      observer.disconnect();
      tween(0, 1, 1400, (drawn) => { state.drawn = drawn; draw(); });
    });
    pointer(canvas, plot, (x) => { state.hover = Math.min(MAX_X, Math.max(0, x)); draw(); }, () => { state.hover = null; draw(); });

    function draw() {
      const { ctx } = plot;
      const c = colors(figure);
      ctx.clearRect(0, 0, plot.w, plot.h);
      axes(plot, c, [[0], [0.5, true], [1]], [0, 2, 4, 6, 8, 10, 12], "공부 시간");

      // 0과 1 밖은 확률이 될 수 없다: 직선일 때만 작은 글자로
      ctx.globalAlpha = 1 - state.t;
      ctx.fillStyle = c.muted;
      ctx.font = c.text(11, true);
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText("1보다 큰 확률", plot.pad.l + 6, plot.sy(1.24));
      ctx.textAlign = "right";
      ctx.fillText("0보다 작은 확률", plot.w - plot.pad.r, plot.sy(-0.24));
      ctx.globalAlpha = 1;

      // 맞춘 선: 직선 → S자 곡선. 0~1 밖으로 나간 부분은 회색 점선
      if (state.drawn > 0) {
        ctx.save();
        plot.clip();
        ctx.strokeStyle = c.ink;
        ctx.lineWidth = 1.4;
        ctx.lineJoin = "round";
        ctx.setLineDash([]);
        curve(plot, f, 0, MAX_X * state.drawn, (y) => y >= 0 && y <= 1, { stroke: c.muted, dash: [3, 4], width: 1.2 });
        ctx.restore();
      }

      // 학생 18명: 채운 점 = 합격, 빈 점 = 불합격
      HOURS.forEach((x, i) => dot(ctx, plot.sx(x), plot.sy(PASS[i]), 3.2, PASS[i] ? c.ink : c.paper, c.ink));

      // 가리킨 곳
      if (state.hover !== null) {
        const x = state.hover, y = f(x);
        ctx.strokeStyle = c.rule;
        ctx.lineWidth = 1;
        line(ctx, Math.round(plot.sx(x)) + 0.5, plot.pad.t, Math.round(plot.sx(x)) + 0.5, plot.h - plot.pad.b);
        dot(ctx, plot.sx(x), plot.sy(Math.max(-0.4, Math.min(1.4, y))), 3.5, c.ink);
      }
      describe();
    }

    function describe() {
      const linear = state.t < 0.5;
      if (state.hover === null) {
        setReadout(readout, linear
          ? [`y = ${num(a)}x ${b < 0 ? "−" : "+"} ${num(Math.abs(b))}`]
          : [`p = σ(${num(w)}x ${c0 < 0 ? "−" : "+"} ${num(Math.abs(c0))})`]);
        return;
      }
      const head = `공부 ${state.hover.toFixed(1)}시간 → ${num(f(state.hover))}`;
      const y = f(state.hover);
      if (linear) setReadout(readout, [head, [y < 0 ? "   확률이 음수" : y > 1 ? "   확률이 1을 넘음" : ""]]);
      else setReadout(readout, [head, [`   ${y >= 0.5 ? "합격" : "불합격"}으로 분류`]]);
    }
    return draw;
  }

  // ── 시그모이드: 직선 z = w·x + b 를 0과 1 사이로 눌러 담기 ──────────────────

  function sigmoidDemo(figure) {
    const state = { w: 1, b: 0, x: -4, playing: !reduceMotion, hovering: false, visible: false };
    const { plot, controls, readout, canvas } = stage(figure,
      "직선 z = w·x + b 와, 그 값을 0과 1 사이로 바꾼 시그모이드 곡선",
      { x: [-6, 6], y: [-0.3, 1.3] }, draw);

    const slider = (name, label, key, min, max) => {
      const wrap = element("label");
      const input = element("input");
      Object.assign(input, { type: "range", min, max, step: 0.1, value: state[key] });
      input.setAttribute("aria-label", label);
      const output = element("output", "", num(state[key], 1));
      input.addEventListener("input", () => { state[key] = Number(input.value); output.textContent = num(state[key], 1); draw(); });
      wrap.append(element("var", "", name), input, output);
      controls.append(wrap);
    };
    slider("w", "기울기 w", "w", 0.2, 4);
    slider("b", "이동 b", "b", -4, 4);
    const play = element("button");
    play.type = "button";
    play.addEventListener("click", () => { state.playing = !state.playing; showPlay(); run(); });
    controls.append(play);
    showPlay();

    function showPlay() {
      play.textContent = state.playing ? "멈추기" : "움직이기";
    }

    // 점이 왼쪽 ↔ 오른쪽으로 오가며 z와 σ(z)를 보여 준다 (보일 때만)
    let frame = 0, last = 0, phase = -1.25;
    function run() {
      cancelAnimationFrame(frame);
      if (!state.playing || state.hovering || !state.visible) return;
      last = performance.now();
      frame = requestAnimationFrame(function tick(now) {
        phase += (now - last) * 0.0005;
        last = now;
        state.x = 5.5 * Math.sin(phase);
        draw();
        frame = requestAnimationFrame(tick);
      });
    }
    whenVisible(figure, (visible) => { state.visible = visible; run(); });
    pointer(canvas, plot, (x) => {
      state.hovering = true;
      state.x = Math.max(-6, Math.min(6, x));
      run();
      draw();
    }, () => { state.hovering = false; run(); });

    function draw() {
      const { ctx } = plot;
      const c = colors(figure);
      const z = (x) => state.w * x + state.b;
      ctx.clearRect(0, 0, plot.w, plot.h);
      axes(plot, c, [[0], [0.5, true], [1]], [-6, -3, 0, 3, 6], "입력 x");

      ctx.save();
      plot.clip();
      // 직선 z: 0과 1 밖으로 끝없이 나간다 (회색 점선)
      ctx.strokeStyle = c.muted;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      curve(plot, z, -6, 6);
      ctx.setLineDash([]);
      // σ(z): 같은 값을 0과 1 사이로 눌러 담은 S자
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 1.4;
      curve(plot, (x) => sigmoid(z(x)), -6, 6);

      // 점: 직선 위의 z → 곡선 위의 σ(z)
      const X = state.x, Z = z(X), S = sigmoid(Z);
      const px = plot.sx(X);
      if (Z > -0.3 && Z < 1.3) { // z가 그림 안에 있을 때만 z → σ(z) 를 잇는다
        ctx.strokeStyle = c.rule;
        ctx.lineWidth = 1;
        line(ctx, px, plot.sy(Z), px, plot.sy(S));
        dot(ctx, px, plot.sy(Z), 2.5, c.paper, c.muted);
      }
      dot(ctx, px, plot.sy(S), 3.5, c.ink);
      ctx.restore();

      // 선 이름: 각 선 옆에 작은 기울임 글자
      ctx.fillStyle = c.muted;
      ctx.font = c.text(11, true);
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText("σ(z)", plot.sx(-5.8), plot.sy(0) - 11);
      // 점선의 이름은 점선 왼쪽 위 빈자리에 (점선은 오른쪽 위로 오르므로 왼쪽이 비어 있다)
      const zx = (1.18 - state.b) / state.w;
      ctx.textAlign = "right";
      if (zx > -3 && zx < 6) ctx.fillText("z = wx + b", plot.sx(zx) - 6, plot.sy(1.18));

      setReadout(readout, [`z = ${num(Z)}  →  σ(z) = ${num(S, 3)}`, [S >= 0.5 ? "   1로 분류" : "   0으로 분류"]]);
    }
    return draw;
  }
})();
