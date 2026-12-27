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

  const BUILDERS = { "linear-vs-logistic": linearVsLogistic, sigmoid: sigmoidDemo, "observer-flow": observerFlow };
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
  // ── Observer 수집 흐름: 서버 기록을 SSH로 읽어 오는 길 ──────────────────
  // 서버에서는 cron이 1분마다 collect.sh를 돌려 data/날짜.jsonl에 한 줄씩 쌓는다.
  // 내 컴퓨터에서는 화면을 열면 collector.ts가 읽기 전용 키로 SSH 접속해 마지막으로 받은 시각을 보내고,
  // authorized_keys의 command="read.sh"가 무엇을 보내든 read.sh만 실행하게 하며, read.sh는 그 시각 뒤의 줄만 돌려준다.
  // 이 그림만 Observer 대시보드의 모양을 빌린다: 검은 판, 옅은 격자, 고정폭 글자, 가는 선 위를 흐르는 흰 점, 빨강은 '지금'과 거절.

  function observerFlow(figure) {
    const SIM_MINUTE = 6000; // 그림 속 1분 = 실제 6초
    const SPEED = 60000 / SIM_MINUTE;
    const ATTACKS = ["cat ~/.ssh/id_rsa", "rm -rf ~", "sudo reboot", "docker stop api-db-1"];
    const SVG = "http://www.w3.org/2000/svg";
    observerStyle();

    const caption = figure.querySelector("figcaption");
    const controls = element("div", "demo-controls");
    const panel = element("div", "of");
    panel.setAttribute("role", "img");
    panel.setAttribute("aria-label", "cron이 1분마다 collect.sh로 기록을 쌓고, collector.ts가 SSH로 마지막 시각을 보내면 read.sh가 그 뒤의 기록만 돌려주는 흐름");
    figure.insertBefore(controls, caption);
    figure.insertBefore(panel, caption);
    panel.innerHTML = `
      <div class="of-head"><b>Observer</b><span>수집 흐름</span><span class="of-clock"><i></i><time></time><em>×${SPEED}</em></span></div>
      <div class="of-grid">
        <p class="of-zone">MY MAC</p>
        <section class="of-node" data-n="fe">
          <header><span>APP</span><b>Observer FE</b></header>
          <div class="of-big"><strong data-f="mem">–</strong><small>MEMORY</small></div>
          <svg class="of-spark" viewBox="0 0 100 20" preserveAspectRatio="none"><polyline/></svg>
          <p class="of-note" data-f="asof">아직 받은 기록 없음</p>
        </section>
        <section class="of-node" data-n="col">
          <header><span>LIB</span><b>collector.ts</b></header>
          <dl><dt>since</dt><dd data-f="since"></dd><dt>받음</dt><dd data-f="got">–</dd><dt>키</dt><dd>읽기 전용</dd></dl>
        </section>
        <p class="of-zone of-server">LIGHTSAIL</p>
        <section class="of-node" data-n="read">
          <header><span>SH</span><b>read.sh</b></header>
          <dl><dt>인자</dt><dd data-f="arg">–</dd><dt>검사</dt><dd data-f="check">–</dd><dt>출력</dt><dd data-f="out">–</dd></dl>
        </section>
        <section class="of-node" data-n="gate">
          <header><span>SSH</span><b>authorized_keys</b></header>
          <dl><dt>받은 명령</dt><dd data-f="cmd">–</dd><dt>실행</dt><dd>read.sh</dd><dt>옵션</dt><dd>restrict</dd></dl>
        </section>
        <section class="of-node" data-n="data">
          <header><span>data/</span><b data-f="file"></b></header>
          <ol class="of-lines"></ol>
        </section>
        <section class="of-node" data-n="collect">
          <header><span>SH</span><b>collect.sh</b></header>
          <p class="of-src"><span>/proc</span><span>cgroup</span><span>docker</span></p>
          <div class="of-cron"><span>cron</span><i></i><span>1분</span></div>
        </section>
      </div>
      <ol class="of-log"></ol>
      <svg class="of-wires" aria-hidden="true"></svg>`;

    const $ = (selector) => panel.querySelector(selector);
    const nodes = Object.fromEntries([...panel.querySelectorAll(".of-node")].map((node) => [node.dataset.n, node]));
    const fields = Object.fromEntries([...panel.querySelectorAll("[data-f]")].map((node) => [node.dataset.f, node]));
    const set = (name, text, bad = false) => { fields[name].textContent = text; fields[name].classList.toggle("bad", bad); };
    const wiresSvg = $(".of-wires");
    const svg = (tag, attrs = {}) => {
      const node = document.createElementNS(SVG, tag);
      Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
      return node;
    };

    // ── 시계: 화면에 보일 때만 흐르고, 멈춤을 누르면 선 위의 점도 그 자리에 선다
    let clock = 0, lastFrame = null, frameId = 0, visible = false, paused = false;
    const jobs = new Set();
    const simStart = Math.floor(Date.now() / 60000) * 60000 + 35000;
    const simNow = () => simStart + clock * SPEED;
    const delay = (ms) => new Promise((done) => jobs.add({ at: clock + ms, done }));
    const animate = (ms, step) => new Promise((done) => jobs.add({ start: clock, ms: reduceMotion ? 0 : ms, step, done }));
    function frame(time) {
      if (lastFrame !== null) clock += Math.min(50, time - lastFrame);
      lastFrame = time;
      for (const job of [...jobs]) {
        if (job.step) {
          const k = job.ms ? Math.min(1, (clock - job.start) / job.ms) : 1;
          job.step(k);
          if (k >= 1) { jobs.delete(job); job.done(); }
        } else if (clock >= job.at) { jobs.delete(job); job.done(); }
      }
      const sim = simNow();
      $(".of-clock time").textContent = stamp(sim / 1000, true);
      $(".of-cron i").style.setProperty("--p", ((sim % 60000) / 60000).toFixed(3));
      frameId = requestAnimationFrame(frame);
    }
    function setRunning() {
      const run = visible && !paused && !document.hidden;
      if (run && !frameId) { lastFrame = null; frameId = requestAnimationFrame(frame); }
      if (!run && frameId) { cancelAnimationFrame(frameId); frameId = 0; }
    }
    document.addEventListener("visibilitychange", setRunning);

    // ── 서버에 쌓인 기록: 시작할 때 5분치가 있고, collector.ts가 마지막으로 받은 것은 그중 셋째 줄
    const two = (n) => String(n).padStart(2, "0");
    function stamp(seconds, withSeconds = false) {
      const d = new Date(seconds * 1000);
      return `${two(d.getHours())}:${two(d.getMinutes())}${withSeconds ? `:${two(d.getSeconds())}` : ""}`;
    }
    let mem = 58 + Math.random() * 6;
    const walk = () => (mem = Math.min(76, Math.max(48, mem + (Math.random() - 0.45) * 5)));
    const firstMinute = Math.floor(simStart / 60000) * 60;
    const records = Array.from({ length: 5 }, (_, i) => ({ at: firstMinute - (4 - i) * 60, mem: Math.round(walk()) }));
    const seen = [];
    let since = records[2].at;
    let reading = null; // read.sh가 지금 꺼내는 기록의 기준 시각
    const day = new Date(simStart);
    fields.file.textContent = `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}.jsonl`;
    set("since", stamp(since));

    function renderLines() {
      const newest = records.at(-1).at;
      $(".of-lines").replaceChildren(...records.slice(-5).map((record) => {
        const li = element("li");
        li.classList.toggle("now", record.at === newest);
        li.classList.toggle("read", reading !== null && record.at > reading);
        li.append(element("time", "", stamp(record.at)), element("span", "", `mem ${record.mem}%`));
        return li;
      }));
    }
    renderLines();

    function log(text, bad = false) {
      const list = $(".of-log");
      const li = element("li", bad ? "bad" : "");
      li.append(element("time", "", stamp(simNow() / 1000, true)), element("span", "", text));
      list.append(li);
      while (list.children.length > 3) list.firstElementChild.remove();
    }

    const on = (node, bad = false) => node.classList.add(bad ? "bad" : "on");
    const off = (node) => node.classList.remove("on", "bad");

    // ── 선: 상자 가장자리에서 가장자리로. 크기가 바뀌면 다시 긋는다
    const wires = {};
    const WIRE_NAMES = ["req", "res", "sshOut", "sshIn", "exec", "out", "data", "append"];
    WIRE_NAMES.forEach((name) => {
      const path = svg("path", { class: "of-wire" });
      const head = svg("path", { class: "of-head-arrow" });
      wiresSvg.append(path, head);
      wires[name] = { path, head, busy: 0 };
    });
    function layout() {
      const base = panel.getBoundingClientRect();
      const box = (name) => {
        const r = nodes[name].getBoundingClientRect();
        return { l: r.left - base.left, r: r.right - base.left, t: r.top - base.top, b: r.bottom - base.top, w: r.width, h: r.height };
      };
      const fe = box("fe"), col = box("col"), rd = box("read"), gate = box("gate"), data = box("data"), collect = box("collect");
      const g = 5;
      const ends = {
        req: [[fe.r + g, fe.t + 34], [col.l - g, fe.t + 34]],
        res: [[col.l - g, fe.t + 50], [fe.r + g, fe.t + 50]],
        sshOut: [[col.l + col.w * 0.7, col.b + g], [col.l + col.w * 0.7, gate.t - g]],
        sshIn: [[col.l + col.w * 0.86, gate.t - g], [col.l + col.w * 0.86, col.b + g]],
        exec: [[gate.l - g, rd.t + 34], [rd.r + g, rd.t + 34]],
        out: [[rd.r + g, rd.t + 50], [gate.l - g, rd.t + 50]],
        data: [[rd.l + rd.w * 0.5, data.t - g], [rd.l + rd.w * 0.5, rd.b + g]],
        append: [[collect.l - g, collect.t + 34], [data.r + g, collect.t + 34]],
      };
      Object.entries(ends).forEach(([name, [[x1, y1], [x2, y2]]]) => {
        wires[name].path.setAttribute("d", `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`);
        const dx = Math.sign(x2 - x1), dy = Math.sign(y2 - y1), s = 3.5;
        const a = [x2 - dx * s * 1.6 - dy * s, y2 - dy * s * 1.6 - dx * s];
        const b = [x2 - dx * s * 1.6 + dy * s, y2 - dy * s * 1.6 + dx * s];
        wires[name].head.setAttribute("d", `M${x2} ${y2}L${a.join(" ")}L${b.join(" ")}Z`);
      });
    }
    new ResizeObserver(layout).observe(panel);

    // 선 위로 점 하나를 보낸다. tag는 점 옆에 붙는 글자 (SSH로 보내는 명령)
    function packet(wire, ms, tag, bad) {
      wire.busy++;
      wire.path.classList.add(bad ? "bad" : "hot");
      const dot = svg("g", { class: `of-packet${bad ? " bad" : ""}` });
      dot.append(svg("circle", { r: 6, class: "halo" }), svg("circle", { r: 2.4 }));
      if (tag) {
        const label = svg("text", { x: -9, y: 3.5, "text-anchor": "end" });
        label.textContent = tag;
        dot.append(label);
      }
      const place = (k) => {
        const point = wire.path.getPointAtLength(wire.path.getTotalLength() * ease(k));
        dot.setAttribute("transform", `translate(${point.x.toFixed(1)} ${point.y.toFixed(1)})`);
      };
      place(0);
      wiresSvg.append(dot);
      return animate(ms, place).then(() => {
        dot.remove();
        if (--wire.busy === 0) wire.path.classList.remove("hot", "bad");
      });
    }
    const send = (name, ms, { tag, bad = false, count = 1 } = {}) =>
      Promise.all(Array.from({ length: count }, (_, i) => delay(i * 130).then(() => packet(wires[name], ms, tag, bad))));

    // ── 서버: cron이 1분마다 collect.sh를 돌린다
    async function collect(at) {
      on(nodes.collect);
      log("cron → collect.sh --save");
      for (const span of panel.querySelectorAll(".of-src span")) {
        span.classList.add("on");
        await delay(170);
        span.classList.remove("on");
      }
      await send("append", 600);
      off(nodes.collect);
      records.push({ at, mem: Math.round(walk()) });
      if (records.length > 60) records.shift();
      renderLines();
      on(nodes.data);
      log(`collect.sh → ${fields.file.textContent}에 한 줄 추가`);
      await delay(600);
      off(nodes.data);
    }
    async function cronLoop() {
      for (;;) {
        await delay((60000 - (simNow() % 60000)) / SPEED + 30);
        await collect(Math.floor(simNow() / 60000) * 60);
      }
    }

    // ── 내 컴퓨터: 화면을 열면 마지막 시각 뒤의 기록만 받아 온다
    let busy = false;
    async function run(task) {
      if (busy) return;
      busy = true;
      buttons.forEach((button) => (button.disabled = true));
      try { await task(); } finally {
        busy = false;
        buttons.forEach((button) => (button.disabled = false));
      }
    }
    const read = () => run(async () => {
      on(nodes.fe);
      log("Observer FE 새로고침 → collector.ts");
      await send("req", 450);
      off(nodes.fe);
      on(nodes.col);
      log(`ssh -i collector.key observer@lightsail ${since}`);
      await send("sshOut", 850, { tag: String(since) });
      off(nodes.col);
      on(nodes.gate);
      set("cmd", String(since));
      log('authorized_keys → command="read.sh"로 실행');
      await delay(300);
      await send("exec", 400);
      off(nodes.gate);
      on(nodes.read);
      set("arg", String(since));
      await delay(220);
      set("check", "숫자 ✓");
      reading = since;
      renderLines();
      const fresh = records.filter((record) => record.at > since);
      const count = Math.min(fresh.length, 4);
      if (count) await send("data", 420, { count });
      set("out", fresh.length ? `${fresh.length}줄` : "없음");
      log(fresh.length ? `read.sh → since 뒤 ${fresh.length}줄 출력` : "read.sh → 새 기록 없음");
      if (count) await send("out", 400, { count });
      off(nodes.read);
      if (count) await send("sshIn", 800, { count });
      on(nodes.col);
      if (fresh.length) since = fresh.at(-1).at;
      set("since", stamp(since));
      set("got", `${fresh.length}줄`);
      log(`collector.ts → ${fresh.length}줄 받음, since ${stamp(since)}`);
      await send("res", 450);
      off(nodes.col);
      if (fresh.length) {
        on(nodes.fe);
        fresh.forEach((record) => seen.push(record.mem));
        seen.splice(0, Math.max(0, seen.length - 16));
        set("mem", `${fresh.at(-1).mem}%`);
        set("asof", `${stamp(since)} 기준`);
        $(".of-spark polyline").setAttribute("points", seen.map((v, i) => `${seen.length > 1 ? (i / (seen.length - 1)) * 100 : 100},${(20 - ((v - 40) / 45) * 20).toFixed(1)}`).join(" "));
        log(`Observer FE → 메모리 ${fresh.at(-1).mem}%`);
      }
      await delay(900);
      off(nodes.fe);
      reading = null;
      renderLines();
    });

    // 읽기 전용 키로 다른 명령을 보내 본다: authorized_keys가 read.sh로 바꾸고, read.sh는 숫자가 아니면 거절한다
    let attackCount = 0;
    const attack = () => run(async () => {
      const command = ATTACKS[attackCount++ % ATTACKS.length];
      on(nodes.col);
      log(`ssh -i collector.key observer@lightsail "${command}"`, true);
      await send("sshOut", 850, { tag: command, bad: true });
      off(nodes.col);
      on(nodes.gate);
      set("cmd", command, true);
      await delay(450);
      log("authorized_keys → 보낸 명령 대신 read.sh 실행");
      await send("exec", 400, { bad: true });
      off(nodes.gate);
      on(nodes.read, true);
      set("arg", command, true);
      await delay(250);
      set("check", "거절", true);
      set("out", "–");
      log("read.sh: 시각(숫자)만 받습니다.", true);
      await send("out", 400, { bad: true });
      off(nodes.read);
      await send("sshIn", 800, { bad: true });
      on(nodes.col, true);
      set("got", "거절됨", true);
      log("collector.ts → 거절. 서버는 그대로");
      await delay(1400);
      off(nodes.col);
    });

    const buttons = [["새로고침", read], ["다른 명령 보내 보기", attack]].map(([name, action]) => {
      const button = element("button", "", name);
      button.type = "button";
      button.addEventListener("click", action);
      controls.append(button);
      return button;
    });
    const pause = element("button", "", "멈춤");
    pause.type = "button";
    pause.setAttribute("aria-pressed", "false");
    pause.addEventListener("click", () => {
      paused = !paused;
      pause.setAttribute("aria-pressed", String(paused));
      setRunning();
    });
    controls.append(pause);

    let started = false;
    whenVisible(panel, (isVisible) => {
      visible = isVisible;
      setRunning();
      if (isVisible && !started) {
        started = true;
        layout();
        cronLoop();
        delay(1800).then(async () => { for (;;) { await read(); await delay(2 * SIM_MINUTE); } });
      }
    });
    return layout;
  }

  function observerStyle() {
    const style = document.createElement("style");
    style.textContent = `
      .of { --of-ink: #e6e6e6; --of-dim: #858585; --of-line: #2a2a2a; --of-edge: #3a3a3a; --of-red: #ff3b2f;
        position: relative; padding: 14px 12px 12px; text-align: left; text-indent: 0; color: var(--of-ink);
        background: linear-gradient(#ffffff08 1px, transparent 1px) 0 0 / 100% 28px, linear-gradient(90deg, #ffffff08 1px, transparent 1px) 0 0 / 28px 100%, #070707;
        border: 1px solid #222;
        font: 10.5px/1.5 ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, "Apple SD Gothic Neo", "Noto Sans KR", monospace;
        -webkit-font-smoothing: antialiased; }
      .of b { font: 700 11px/1.2 "Helvetica Neue", Arial, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif; letter-spacing: 0.03em; text-transform: uppercase; }
      .of p, .of ol, .of dl { margin: 0; padding: 0; text-indent: 0; list-style: none; }
      .of .of-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 12px; color: var(--of-dim); }
      .of .of-clock { display: flex; align-items: baseline; gap: 6px; margin-left: auto; font-variant-numeric: tabular-nums; }
      .of .of-clock i { width: 6px; height: 6px; background: var(--of-red); animation: of-blink 1s steps(1) infinite; }
      .of .of-clock time { color: var(--of-ink); }
      .of .of-clock em { font-style: normal; }
      .of .of-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 22px 40px; align-items: start; }
      .of .of-zone { grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; margin-bottom: -12px; color: var(--of-dim); letter-spacing: 0.08em; }
      .of .of-zone::after { content: ""; flex: 1; border-top: 1px dashed var(--of-line); }
      .of .of-server { margin-top: 24px; }
      .of .of-node { min-width: 0; padding: 7px 8px 8px; background: #0b0b0b; border: 1px solid var(--of-edge); transition: border-color 0.2s; }
      .of .of-node.on { border-color: var(--of-ink); }
      .of .of-node.bad { border-color: var(--of-red); }
      .of .of-node header { display: grid; margin-bottom: 4px; }
      .of .of-node header span { color: var(--of-dim); font-size: 9.5px; letter-spacing: 0.06em; }
      .of .of-node header b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .of dl { display: grid; grid-template-columns: auto minmax(0, 1fr); }
      .of dt, .of dd { padding: 3px 0; border-top: 1px solid var(--of-line); }
      .of dt { color: var(--of-dim); padding-right: 8px; }
      .of dd { margin: 0; overflow: hidden; text-align: right; text-overflow: ellipsis; white-space: nowrap; }
      .of .bad { color: var(--of-red); }
      .of .of-big { display: flex; align-items: baseline; justify-content: space-between; padding-top: 2px; border-top: 1px solid var(--of-line); }
      .of .of-big strong { font: 500 24px/1.15 "Helvetica Neue", Arial, sans-serif; letter-spacing: -0.02em; }
      .of .of-big small, .of .of-note { color: var(--of-dim); font-size: 9.5px; }
      .of .of-spark { display: block; width: 100%; height: 20px; margin: 4px 0 2px; overflow: visible; }
      .of .of-spark polyline { fill: none; stroke: var(--of-ink); stroke-width: 1; vector-effect: non-scaling-stroke; }
      .of .of-note { text-align: right; }
      .of .of-lines li { display: flex; justify-content: space-between; gap: 6px; padding: 2px 0; border-top: 1px solid var(--of-line); color: #5f5f5f; transition: color 0.3s; }
      .of .of-lines li.now time { color: var(--of-red); }
      .of .of-lines li.read { color: var(--of-ink); }
      .of .of-src { display: flex; flex-wrap: wrap; gap: 4px; padding-top: 5px; border-top: 1px solid var(--of-line); }
      .of .of-src span { padding: 0 4px; border: 1px solid var(--of-line); color: var(--of-dim); transition: color 0.15s, border-color 0.15s; }
      .of .of-src span.on { color: #0a0a0a; background: var(--of-ink); border-color: var(--of-ink); }
      .of .of-cron { display: flex; align-items: center; gap: 6px; margin-top: 7px; color: var(--of-dim); }
      .of .of-cron i { position: relative; flex: 1; height: 5px; background: repeating-linear-gradient(90deg, #262626 0 5px, transparent 5px 7px); }
      .of .of-cron i::before { content: ""; position: absolute; inset: 0 auto 0 0; width: calc(var(--p, 0) * 100%); background: repeating-linear-gradient(90deg, var(--of-ink) 0 5px, transparent 5px 7px); }
      .of .of-log { min-height: 4.6em; margin-top: 12px; padding-top: 7px; border-top: 1px solid var(--of-line); }
      .of .of-log li { display: flex; gap: 8px; overflow: hidden; color: #5f5f5f; white-space: nowrap; }
      .of .of-log li span { overflow: hidden; text-overflow: ellipsis; }
      .of .of-log li:last-child { color: var(--of-ink); }
      .of .of-log li.bad, .of .of-log li.bad:last-child { color: var(--of-red); }
      .of .of-log time { flex: none; color: var(--of-dim); font-variant-numeric: tabular-nums; }
      .of .of-wires { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
      .of .of-wire { fill: none; stroke: #343434; stroke-width: 1; transition: stroke 0.2s; }
      .of .of-wire.hot { stroke: #9a9a9a; }
      .of .of-wire.bad { stroke: #7a2420; }
      .of .of-head-arrow { fill: #5a5a5a; }
      .of .of-packet circle { fill: #fff; }
      .of .of-packet .halo { fill: rgba(255, 255, 255, 0.16); }
      .of .of-packet text { fill: var(--of-ink); font: 10px ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
      .of .of-packet.bad circle, .of .of-packet.bad text { fill: var(--of-red); }
      .of .of-packet.bad .halo { fill: rgba(255, 59, 47, 0.2); }
      .demo-controls button:disabled { opacity: 0.4; cursor: default; }
      @keyframes of-blink { 50% { opacity: 0.25; } }
      @media (prefers-reduced-motion: reduce) { .of .of-clock i { animation: none; } }
    `;
    document.head.append(style);
  }
})();
