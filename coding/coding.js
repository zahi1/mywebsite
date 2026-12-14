/* ZEH://code: live animations for every project.
   Each canvas[data-anim] gets a small simulation that only runs while it is on screen. */
(() => {
'use strict';
document.documentElement.classList.add('js');

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const rint = (a, b) => Math.floor(rnd(a, b + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const C = { cyan: '#00e5ff', magenta: '#ff2bd6', lime: '#c6ff00', violet: '#8b5cff', amber: '#ffb020', red: '#ff2d4a',
            text: '#eef0ff', muted: '#a0a6cc', dim: '#646a98', bg: '#06060b', blue: '#3d7bff' };
const MONO = '"JetBrains Mono", ui-monospace, monospace';
const SANS = '"Space Grotesk", system-ui, sans-serif';
const DISPLAY = '"Unbounded", system-ui, sans-serif';

const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
function txt(ctx, s, x, y, o = {}) {
  ctx.font = `${o.weight || 400} ${o.size || 11}px ${o.fam || MONO}`;
  ctx.fillStyle = o.color || C.muted; ctx.textAlign = o.align || 'left'; ctx.textBaseline = o.base || 'middle';
  ctx.fillText(s, x, y);
}
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
function glow(ctx, color, blur) { ctx.shadowColor = color; ctx.shadowBlur = blur; }
function noGlow(ctx) { ctx.shadowBlur = 0; }
function dot(ctx, x, y, r, color, g = 0) { if (g) glow(ctx, color, g); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); if (g) noGlow(ctx); }
function line(ctx, pts, color, w = 1, dash = null, offset = 0) {
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.lineDashOffset = offset;
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); ctx.setLineDash([]);
}
function polyLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; }
function polyAt(pts, d) {
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i - 1], [x2, y2] = pts[i], s = Math.hypot(x2 - x1, y2 - y1);
    if (d <= s || i === pts.length - 1) { const t = s ? clamp(d / s, 0, 1) : 1; return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]; }
    d -= s;
  }
  return pts[pts.length - 1].slice();
}
function pill(ctx, label, x, y, color, size = 10) {
  ctx.font = `500 ${size}px ${MONO}`;
  const w = ctx.measureText(label).width + 12, h = size + 8;
  rr(ctx, x - w / 2, y - h / 2, w, h, h / 2); ctx.fillStyle = 'rgba(6,6,11,.86)'; ctx.fill();
  ctx.strokeStyle = rgba(color, .7); ctx.lineWidth = 1; ctx.stroke();
  txt(ctx, label, x, y + .5, { size, color, align: 'center', weight: 500 });
}
function box(ctx, x, y, w, h, color, title, sub, active = 0) {
  rr(ctx, x - w / 2, y - h / 2, w, h, 10);
  ctx.fillStyle = rgba(color, .08 + active * .14); ctx.fill();
  if (active) glow(ctx, color, 14 * active);
  ctx.strokeStyle = rgba(color, .55 + active * .45); ctx.lineWidth = 1.2; ctx.stroke(); noGlow(ctx);
  const fit = (s, size, weight) => { ctx.font = `${weight} ${size}px ${MONO}`; const tw = ctx.measureText(s).width; return tw > w - 10 ? Math.max(7, size * (w - 10) / tw) : size; };
  if (title) txt(ctx, title, x, sub ? y - 7 : y, { size: fit(title, 11, 600), color: C.text, align: 'center', weight: 600 });
  if (sub) txt(ctx, sub, x, y + 8, { size: fit(sub, 9.5, 400), color: rgba(color, .9), align: 'center' });
}
// small deterministic random for repeatable layouts
function seeded(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/* ───────────────────────── stage manager ───────────────────────── */
const ANIM = {};
const live = {};
function mount(canvas) {
  const factory = ANIM[canvas.dataset.anim]; if (!factory) return;
  const ctx = canvas.getContext('2d');
  const st = { canvas, ctx, w: 0, h: 0, dpr: 1, t: 0 };
  const anim = factory(st);
  live[canvas.id || canvas.dataset.anim] = anim;
  let running = false, raf = 0, last = 0, visible = false;
  const draw = dt => { ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0); anim.frame(dt, st.t); };
  const loop = ts => { const dt = Math.min(.05, last ? (ts - last) / 1000 : 1 / 60); last = ts; st.t += dt; draw(dt); raf = requestAnimationFrame(loop); };
  const start = () => { if (!running) { running = true; last = 0; raf = requestAnimationFrame(loop); } };
  const stop = () => { running = false; cancelAnimationFrame(raf); };
  const settle = () => { for (let i = 0; i < 240; i++) { st.t += 1 / 60; draw(1 / 60); } };
  const resize = () => {
    const r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return;
    st.dpr = Math.min(window.devicePixelRatio || 1, 2); st.w = r.width; st.h = r.height;
    canvas.width = Math.round(r.width * st.dpr); canvas.height = Math.round(r.height * st.dpr);
    ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
    anim.resize && anim.resize(st.w, st.h);
    if (REDUCED) settle(); else if (!running) draw(0);
  };
  anim.redraw = () => { if (REDUCED) settle(); };
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas); else addEventListener('resize', resize);
  resize();
  if (REDUCED) return;
  new IntersectionObserver(es => es.forEach(e => { visible = e.isIntersecting; (visible && !document.hidden) ? start() : stop(); }), { rootMargin: '150px' }).observe(canvas);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : visible && start()));
}

/* ───────────────────────── 0 · hero flow field ───────────────────────── */
ANIM.hero = st => {
  const { ctx } = st; let P = []; let mx = -1e4, my = -1e4;
  const cols = [C.cyan, C.magenta, C.violet, C.lime];
  const spawn = p => { p.x = rnd(0, st.w); p.y = rnd(0, st.h); p.life = rnd(80, 260); p.c = (Math.random() * cols.length) | 0; return p; };
  const host = st.canvas.parentElement;
  host.addEventListener('pointermove', e => { const r = st.canvas.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; });
  host.addEventListener('pointerleave', () => { mx = my = -1e4; });
  return {
    resize(w, h) { const n = Math.min(1000, Math.floor(w * h / 1900)); P = Array.from({ length: n }, () => spawn({})); ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h); },
    frame(dt, t) {
      const { w, h } = st, k = dt * 60;
      ctx.fillStyle = 'rgba(6,6,11,0.09)'; ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter'; ctx.lineWidth = 1.15;
      const paths = cols.map(() => new Path2D());
      for (const p of P) {
        const a = (Math.sin(p.x * .0022 + t * .16) + Math.cos(p.y * .0026 - t * .12) + Math.sin((p.x + p.y) * .0011 + t * .08)) * 1.75;
        let vx = Math.cos(a) * 1.7, vy = Math.sin(a) * 1.7;
        const dx = p.x - mx, dy = p.y - my, d2 = dx * dx + dy * dy;
        if (d2 < 26000) { const d = Math.sqrt(d2) + 1, f = (1 - d2 / 26000) * 4; vx += -dy / d * f; vy += dx / d * f; }
        const nx = p.x + vx * k, ny = p.y + vy * k;
        paths[p.c].moveTo(p.x, p.y); paths[p.c].lineTo(nx, ny);
        p.x = nx; p.y = ny; p.life -= k;
        if (p.life < 0 || nx < -5 || ny < -5 || nx > w + 5 || ny > h + 5) spawn(p);
      }
      cols.forEach((c, i) => { ctx.strokeStyle = rgba(c, .5); ctx.stroke(paths[i]); });
      ctx.globalCompositeOperation = 'source-over';
    }
  };
};

/* ───────────────────────── 1 · gas container, five protocols ───────────────────────── */
ANIM.gas = st => {
  const { ctx } = st;
  const logEl = document.getElementById('gas-log');
  const S = { m: 10, T: 293, dead: 0, deadKind: '', flash: 0, shake: 0 };
  const P = () => S.m * S.T / 22.4;
  const L = {}; let mode = 'simplerpc';
  let packets = [], parts = [], debris = [];
  const timers = { temp: 1.2, inp: .3, out: 1.8 };
  const lines = [];
  const now = () => new Date().toTimeString().slice(0, 8);
  function log(msg, cls = '') {
    lines.push(`<span class="${cls}">[${now()}] ${msg}</span>`); while (lines.length > 6) lines.shift();
    if (logEl) logEl.innerHTML = lines.join('\n');
  }
  const DEF = {
    simplerpc: { proto: 'SimpleRPC', server: 'SimpleRPC server', midL: ['proxy', 'IGasContainerService'], midR: ['proxy', 'IGasContainerService'],
      poll: 'GetPressure()', add: a => `IncreaseMass(${a})`, rem: a => `DecreaseMass(${a})`, res: v => `${v}`, colL: C.cyan, colR: C.cyan, inLim: 150, outLim: 150 },
    grpc: { proto: 'gRPC', server: 'gRPC · Kestrel :5000', midL: ['stub', 'HTTP/2 · protobuf'], midR: ['stub', 'HTTP/2 · protobuf'],
      poll: 'GetContainerState()', add: a => `AddMass({amount:${a}})`, rem: a => `RemoveMass({amount:${a}})`, res: v => `GasContainerState ${v}`, colL: C.violet, colR: C.violet },
    rabbitmq: { proto: 'RabbitMQ', server: 'GasPressure server', poll: 'Call_GetPressure', add: a => `Call_IncreaseMass(${a})`, rem: a => `Call_DecreaseMass(${a})`,
      res: v => `Result · corrId ${v}`, colL: C.amber, colR: C.amber },
    rest: { proto: 'REST', server: 'ASP.NET Core API', midL: ['NSwag client', 'HTTP · JSON'], midR: ['NSwag client', 'HTTP · JSON'],
      poll: 'GET /getPressure', add: a => `POST /increaseMass?mass=${a}`, rem: a => `POST /decreaseMass?mass=${a}`, res: v => `200 OK ${v}`, colL: C.lime, colR: C.lime },
    multi: { proto: 'Multi-protocol', server: 'SimpleRPC :5000/gasrpc', midL: ['Input adapter :5002', 'gRPC → SimpleRPC'], midR: ['Output adapter :5001', 'REST → SimpleRPC'],
      // each leg speaks its own protocol: client → adapter, then adapter → container over SimpleRPC
      poll: 'GetPressure', add: a => `IncreaseMass(${a})`, rem: a => `DecreaseMass(${a})`, res: v => `${v}`, colL: C.violet, colR: C.lime,
      legs: { inp: { poll: ['gRPC GetPressure', 'RPC GetPressure()'], add: a => [`gRPC IncreaseMass(${a})`, `RPC IncreaseMass(${a})`] },
              out: { poll: ['GET /getPressure', 'RPC GetPressure()'], rem: a => [`POST /decreaseMass ${a}`, `RPC DecreaseMass(${a})`] } } }
  };
  function layout(w, h) {
    // clients up top, adapters at mid height on the sides, the container in the middle
    const narrow = w < 620; L.narrow = narrow;
    L.nw = clamp(w * .16, 84, 124); L.mw = clamp(w * .19, 92, 150);
    L.cw = clamp(w * .2, 92, 180); L.ch = clamp(h * .42, 140, 250);
    L.cx = w * .5; L.cy = h * .58;
    L.left = L.cx - L.cw / 2; L.right = L.cx + L.cw / 2; L.top = L.cy - L.ch / 2; L.bot = L.cy + L.ch / 2;
    L.inp = [Math.max(w * .13, L.nw / 2 + 8), h * .14];
    L.out = [Math.min(w * .87, w - L.nw / 2 - 8), h * .14];
    L.midL = [Math.max(w * .15, L.mw / 2 + 8), h * .58];
    L.midR = [Math.min(w * .85, w - L.mw / 2 - 8), h * .58];
    L.exch = [w * .5, h * .1]; L.queue = [w * .5, h * .23];
    L.rqL = [w * .22, h * .93]; L.rqR = [w * .78, h * .93];
  }
  function route(side, dir) {
    const c = side === 'inp' ? L.inp : L.out, port = side === 'inp' ? [L.left, L.cy] : [L.right, L.cy];
    let pts;
    if (mode === 'rabbitmq') {
      pts = dir === 'req' ? [c, L.exch, L.queue, [L.cx, L.top]]
                          : [[side === 'inp' ? L.left + 12 : L.right - 12, L.bot], side === 'inp' ? L.rqL : L.rqR, c];
      return pts;
    }
    const mid = side === 'inp' ? L.midL : L.midR;
    pts = [c, mid, port];
    return dir === 'req' ? pts : pts.slice().reverse();
  }
  function send(side, dir, label, color, cb) {
    const pts = route(side, dir);
    packets.push({ pts, d: 0, len: polyLen(pts), seg1: Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]), label, color, cb, side });
  }
  function clientTick(side) {
    if (S.dead) return;
    const D = DEF[mode], col = side === 'inp' ? D.colL : D.colR;
    send(side, 'req', D.legs ? D.legs[side].poll : D.poll, col, () => {
      const v = P().toFixed(1);
      send(side, 'res', D.res(v), C.dim, () => {
        if (S.dead) return;
        const p = P(), a = rint(1, 4);
        // the client decides with its own threshold; the server enforces the real limits (add < 100, remove > 150)
        if (side === 'inp' && p < (D.inLim || 100)) send('inp', 'req', D.legs ? D.legs.inp.add(a) : D.add(a), C.lime, () => serverAdd(a));
        if (side === 'out' && p > (D.outLim || 100)) send('out', 'req', D.legs ? D.legs.out.rem(a) : D.rem(a), C.magenta, () => serverRem(a));
      });
    });
  }
  function serverAdd(a) {
    if (S.dead) return;
    if (P() < 100) { S.m += a; log(`input  · +${a} mass → P=${P().toFixed(1)}`, 'ok'); send('inp', 'res', 'success', C.lime); }
    else { log(`input  · server rejects: P=${P().toFixed(1)} is not below 100`, 'warn'); send('inp', 'res', 'denied', C.red); }
    check();
  }
  function serverRem(a) {
    if (S.dead) return;
    if (P() > 150) { S.m = Math.max(.4, S.m - a); log(`output · −${a} mass → P=${P().toFixed(1)}`, 'ok'); send('out', 'res', 'success', C.lime); }
    else { log(`output · server rejects: P=${P().toFixed(1)} is not above 150`, 'warn'); send('out', 'res', 'denied', C.red); }
    check();
  }
  function check() {
    const p = P();
    if (!S.dead && (p > 200 || p < 10)) {
      S.dead = 2.8; S.deadKind = p > 200 ? 'EXPLODED' : 'IMPLODED'; S.flash = 1; S.shake = 1;
      log(`container ${S.deadKind.toLowerCase()} at P=${p.toFixed(1)} · resetting`, 'bad');
      debris = parts.map(q => ({ x: q.x, y: q.y, vx: (q.x - L.cx) * rnd(2, 5) + rnd(-80, 80), vy: (q.y - L.cy) * rnd(2, 5) + rnd(-80, 80), life: 1 }));
      if (S.deadKind === 'IMPLODED') debris.forEach(d => { d.vx *= -.4; d.vy *= -.4; });
      parts = []; packets = [];
    }
  }
  function syncParticles(dt) {
    const target = clamp(Math.round(S.m * 6), 4, 260);
    while (parts.length < target) parts.push({ x: rnd(L.left + 8, L.right - 8), y: rnd(L.top + 8, L.bot - 8), a: rnd(0, TAU) });
    if (parts.length > target) parts.length = target;
    const sp = Math.sqrt(Math.max(S.T, 1)) * 4.2;
    for (const q of parts) {
      q.a += rnd(-.4, .4) * dt * 6;
      q.x += Math.cos(q.a) * sp * dt; q.y += Math.sin(q.a) * sp * dt;
      if (q.x < L.left + 5 || q.x > L.right - 5) { q.a = Math.PI - q.a; q.x = clamp(q.x, L.left + 5, L.right - 5); }
      if (q.y < L.top + 5 || q.y > L.bot - 5) { q.a = -q.a; q.y = clamp(q.y, L.top + 5, L.bot - 5); }
    }
  }
  function zoneColor(p) { return p > 200 || p < 10 ? C.red : p > 150 ? C.amber : p < 100 ? C.cyan : C.lime; }

  // buttons
  document.querySelectorAll('[data-gas]').forEach(b => b.addEventListener('click', () => {
    if (S.dead) return;
    S.T = Math.max(1, S.T + (b.dataset.gas === 'heat' ? 15 : -15));
    log(`manual ${b.dataset.gas === 'heat' ? 'heating' : 'cooling'} → T=${S.T} K, P=${P().toFixed(1)}`, 'info');
    check();
  }));

  log('server up · m=10, T=293 K, P=130.8', 'info');
  return {
    setMode(m) { mode = m; packets = []; log(`switched transport → ${DEF[m].proto}`, 'info'); },
    resize(w, h) { layout(w, h); parts = []; },
    frame(dt, t) {
      const { w, h } = st; const D = DEF[mode];
      // simulation clock
      if (S.dead) {
        S.dead -= dt;
        if (S.dead <= 0) { S.dead = 0; S.m = 10; S.T = 293; log('container reset · m=10, T=293 K', 'info'); }
      } else {
        timers.temp -= dt; timers.inp -= dt; timers.out -= dt;
        if (timers.temp <= 0) { timers.temp = 2; const dT = rint(-15, 15); S.T = Math.max(1, S.T + dT); log(`tick · ΔT ${dT >= 0 ? '+' : ''}${dT} K → T=${S.T} K, P=${P().toFixed(1)}`); check(); }
        if (timers.inp <= 0) { timers.inp = 3.2; clientTick('inp'); }
        if (timers.out <= 0) { timers.out = 3.2; clientTick('out'); }
      }
      S.flash = Math.max(0, S.flash - dt * 1.6); S.shake = Math.max(0, S.shake - dt * 2);
      syncParticles(S.dead ? 0 : dt);

      ctx.clearRect(0, 0, w, h);
      ctx.save();
      if (S.shake) ctx.translate(rnd(-6, 6) * S.shake, rnd(-6, 6) * S.shake);
      // grid
      ctx.strokeStyle = 'rgba(255,255,255,0.035)'; ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 28) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = 0; y < h; y += 28) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

      // wires
      const wire = (pts, col) => { line(ctx, pts, rgba(col, .22), 6); line(ctx, pts, rgba(col, .8), 1.2, [4, 7], -t * 30); };
      if (mode === 'rabbitmq') {
        wire([L.inp, L.exch], D.colL); wire([L.out, L.exch], D.colR); wire([L.exch, L.queue, [L.cx, L.top]], C.amber);
        wire([[L.left + 12, L.bot], L.rqL, L.inp], C.dim); wire([[L.right - 12, L.bot], L.rqR, L.out], C.dim);
      } else {
        const legL = mode === 'multi' ? C.violet : D.colL, legR = mode === 'multi' ? C.lime : D.colR;
        wire([L.inp, L.midL], legL); wire([L.out, L.midR], legR);
        wire([L.midL, [L.left, L.cy]], mode === 'multi' ? C.cyan : legL); wire([L.midR, [L.right, L.cy]], mode === 'multi' ? C.cyan : legR);
      }

      // nodes
      const nw = L.nw;
      const sub = s => (mode === 'multi' ? (s === 'inp' ? 'gRPC client' : 'REST client') : D.proto + ' client');
      box(ctx, L.inp[0], L.inp[1], nw, 40, C.cyan, 'Input', sub('inp'), packets.some(p => p.side === 'inp' && p.d < 8) ? 1 : 0);
      box(ctx, L.out[0], L.out[1], nw, 40, C.magenta, 'Output', sub('out'), packets.some(p => p.side === 'out' && p.d < 8) ? 1 : 0);
      if (mode === 'rabbitmq') {
        box(ctx, L.exch[0], L.exch[1], L.narrow ? 150 : 190, 30, C.amber, 'GasPressure.Exchange', '');
        box(ctx, L.queue[0], L.queue[1], L.narrow ? 150 : 190, 30, C.amber, 'queue · GasPressure.Service', '');
        box(ctx, L.rqL[0], L.rqL[1], L.narrow ? 112 : 150, 26, C.dim, 'InputClient_<guid>', '');
        box(ctx, L.rqR[0], L.rqR[1], L.narrow ? 112 : 150, 26, C.dim, 'OutputClient_<guid>', '');
      } else {
        const mw = L.mw;
        box(ctx, L.midL[0], L.midL[1], mw, 40, mode === 'multi' ? C.violet : D.colL, D.midL[0], L.narrow && mode === 'multi' ? 'gRPC→RPC' : D.midL[1]);
        box(ctx, L.midR[0], L.midR[1], mw, 40, mode === 'multi' ? C.lime : D.colR, D.midR[0], L.narrow && mode === 'multi' ? 'REST→RPC' : D.midR[1]);
      }

      // container
      const p = P(), zc = zoneColor(p);
      ctx.save();
      rr(ctx, L.left, L.top, L.cw, L.ch, 18);
      const g = ctx.createLinearGradient(0, L.top, 0, L.bot); g.addColorStop(0, rgba(zc, .05)); g.addColorStop(1, rgba(zc, .2));
      ctx.fillStyle = S.dead ? rgba(C.red, .08) : g; ctx.fill();
      glow(ctx, zc, S.dead ? 0 : 18); ctx.strokeStyle = S.dead ? rgba(C.red, .35) : rgba(zc, .9); ctx.lineWidth = 1.6;
      if (S.dead) ctx.setLineDash([6, 8]); ctx.stroke(); ctx.setLineDash([]); noGlow(ctx);
      ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      for (const q of parts) dot(ctx, q.x, q.y, 1.9, rgba(zc, .85));
      ctx.globalCompositeOperation = 'source-over';
      ctx.restore();
      txt(ctx, D.server, L.cx, L.top - 12, { size: 10.5, color: C.text, align: 'center', weight: 600 });
      txt(ctx, `m ${S.m.toFixed(1)} · T ${S.T} K`, L.cx, L.bot + 14, { size: 10, color: C.muted, align: 'center' });
      txt(ctx, `P = m·T/22.4 = ${p.toFixed(1)}`, L.cx, L.bot + 28, { size: 10.5, color: zc, align: 'center', weight: 600 });

      // gauge
      const gx = L.right + (L.narrow ? 12 : 18), gh = L.ch, gy = L.top, scale = v => gy + gh - clamp(v / 220, 0, 1) * gh;
      [[0, 10, C.red], [10, 100, C.cyan], [100, 150, C.lime], [150, 200, C.amber], [200, 220, C.red]].forEach(([a, b, c]) => {
        ctx.fillStyle = rgba(c, .55); ctx.fillRect(gx, scale(b), 5, scale(a) - scale(b));
      });
      if (!L.narrow) [10, 100, 150, 200].forEach(v => txt(ctx, String(v), gx + 9, scale(v), { size: 8.5, color: C.dim }));
      const py = scale(p);
      ctx.fillStyle = zc; ctx.beginPath(); ctx.moveTo(gx - 2, py); ctx.lineTo(gx - 9, py - 5); ctx.lineTo(gx - 9, py + 5); ctx.fill();

      // packets
      packets = packets.filter(k => {
        k.d += (L.narrow ? 210 : 260) * dt;
        const [x, y] = polyAt(k.pts, k.d);
        dot(ctx, x, y, 3.6, k.color, 14);
        const lab = Array.isArray(k.label) ? k.label[k.d < k.seg1 ? 0 : 1] : k.label;
        if (lab) pill(ctx, lab, x, y - 15, k.color === C.dim ? C.muted : k.color, L.narrow ? 8.5 : 9.5);
        if (k.d >= k.len) { k.cb && k.cb(); return false; }
        return true;
      });

      // destruction
      debris = debris.filter(d => { d.x += d.vx * dt; d.y += d.vy * dt; d.life -= dt * .5; dot(ctx, d.x, d.y, 2, rgba(C.red, Math.max(0, d.life))); return d.life > 0; });
      ctx.restore();
      if (S.flash) { ctx.fillStyle = rgba(S.deadKind === 'EXPLODED' ? C.red : C.violet, S.flash * .35); ctx.fillRect(0, 0, w, h); }
      if (S.dead) txt(ctx, S.deadKind, L.cx, L.cy, { size: L.narrow ? 18 : 26, fam: DISPLAY, weight: 800, color: C.red, align: 'center' });
    }
  };
};

/* ───────────────────────── 2 · concurrency ───────────────────────── */
ANIM.conc = st => {
  const { ctx } = st; let mode = 'csharp'; let S = {};
  const tokCol = v => (v > .66 ? C.lime : v > .33 ? C.cyan : C.violet);
  const THRESH = .3;
  const newTok = (x, y) => ({ v: Math.random(), x, y, tx: x, ty: y, a: 1 });
  const move = (k, dt, sp = 9) => { k.x += (k.tx - k.x) * Math.min(1, dt * sp); k.y += (k.ty - k.y) * Math.min(1, dt * sp); };
  const drawTok = (k, s = 9) => { rr(ctx, k.x - s / 2, k.y - s / 2, s, s, 2.5); ctx.fillStyle = rgba(tokCol(k.v), k.a); ctx.fill(); };
  function lock(x, y, on) {
    ctx.strokeStyle = on ? C.amber : C.dim; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x, y - 4, 4, Math.PI, 0); ctx.stroke();
    rr(ctx, x - 6, y - 4, 12, 9, 2); ctx.fillStyle = on ? C.amber : C.dim; ctx.fill();
  }
  function init() {
    const { w, h } = st;
    if (mode === 'csharp') {
      S = { total: 24, made: 0, buf: [], workers: [0, 1, 2, 3, 4, 5].map(i => ({ i, tok: null, t: 0, state: 'wait' })), res: [], flying: [], prodWait: false, prodT: 0, end: 0, lockT: 0 };
    } else if (mode === 'openmp') {
      const n = 40; S = { n, cells: Array.from({ length: n }, () => ({ v: Math.random(), done: 0 })), heads: [0, 1, 2, 3].map(i => ({ i, pos: i * 10, t: 0, sum: 0 })),
        queue: [], gate: null, gateT: 0, res: [], flying: [], end: 0 };
    } else if (mode === 'go') {
      S = { total: 30, made: 0, mainT: 0, dm: [], workers: [0, 1, 2, 3, 4].map(i => ({ i, tok: null, t: 0 })), res: [], flying: [], sel: 0, end: 0, batch: null };
    } else {
      S = { phase: 0, pt: 0, blocks: 4, tpb: 64, n: 249, vals: Array.from({ length: 256 }, () => Math.random()), counter: 0, hits: [], end: 0 };
    }
  }
  function frameCS(dt, t) {
    const { w, h } = st; const n = 10;
    const V = w < 560;   // narrow screens: top-to-bottom flow
    const bx0 = V ? w * .06 : w * .2, bx1 = V ? w * .94 : w * .48, by = V ? h * .34 : h * .52, cw = (bx1 - bx0) / n;
    const prod = V ? [w * .14, h * .12] : [Math.max(w * .09, 46), h * .52];
    const wy = i => (V ? h * .58 : h * (.12 + i * .15)), wxf = i => (V ? w * (.1 + i * .16) : w * .64);
    const rx = w * .86, ry0 = h * .13, rstep = (h * .78) / 14;
    // producer
    S.prodT -= dt;
    if (S.made < S.total && S.prodT <= 0) {
      if (S.buf.length >= n) S.prodWait = true;
      else { S.prodWait = false; const k = newTok(prod[0], prod[1]); S.buf.push(k); S.made++; S.prodT = .26; S.lockT = .15; }
    }
    S.buf.forEach((k, i) => { k.tx = bx0 + cw * (i + .5); k.ty = by; move(k, dt); });
    // workers
    S.workers.forEach(wk => {
      if (!wk.tok && S.buf.length) { wk.tok = S.buf.shift(); wk.t = rnd(.7, 1.4); wk.state = 'run'; S.lockT = .15; }
      if (wk.tok) {
        wk.tok.tx = wxf(wk.i); wk.tok.ty = wy(wk.i); move(wk.tok, dt); wk.t -= dt;
        if (wk.t <= 0) {
          const k = wk.tok; wk.tok = null;
          if (k.v > THRESH) { S.res.push(k); S.res.sort((a, b) => b.v - a.v); } else { k.fade = 1; S.flying.push(k); }
        }
      } else wk.state = S.made >= S.total ? 'done' : 'wait';
    });
    S.res.forEach((k, i) => { if (V) { k.tx = w * .08 + i * (w * .84 / 13); k.ty = h * .9; } else { k.tx = rx; k.ty = ry0 + i * rstep; } move(k, dt, 6); });
    S.flying = S.flying.filter(k => { k.a -= dt * 1.5; k.ty += dt * 20; move(k, dt); return k.a > 0; });
    S.lockT -= dt;
    if (S.made >= S.total && !S.buf.length && S.workers.every(x => !x.tok)) { S.end += dt; if (S.end > 2.2) init(); }
    // draw
    txt(ctx, 'main · reader', prod[0], prod[1] - 34, { size: 10, color: C.text, align: 'center', weight: 600 });
    for (let i = 0; i < 3; i++) { rr(ctx, prod[0] - 14 + i * 3, prod[1] - 18 + i * 3, 28, 34, 4); ctx.fillStyle = rgba(C.lime, .1 + i * .07); ctx.fill(); ctx.strokeStyle = rgba(C.lime, .5); ctx.stroke(); }
    if (S.prodWait) pill(ctx, 'Monitor.Wait()', V ? prod[0] + 76 : prod[0], V ? prod[1] : prod[1] + 34, C.red, 9);
    rr(ctx, bx0 - 6, by - 18, bx1 - bx0 + 12, 36, 8); ctx.strokeStyle = rgba(C.lime, .45); ctx.lineWidth = 1.2; ctx.stroke();
    for (let i = 0; i < n; i++) { ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.strokeRect(bx0 + cw * i + 2, by - 12, cw - 4, 24); }
    txt(ctx, `DataMonitor · ${S.buf.length}/10`, (bx0 + bx1) / 2, by - 32, { size: 10, color: C.text, align: 'center', weight: 600 });
    lock((bx0 + bx1) / 2, by + 34, S.lockT > 0);
    S.workers.forEach(wk => {
      const x = wxf(wk.i), y = wy(wk.i);
      ctx.strokeStyle = rgba(C.violet, .5); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 15, 0, TAU); ctx.stroke();
      if (wk.tok) { ctx.strokeStyle = C.violet; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, 15, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - clamp(wk.t / 1.4, 0, 1))); ctx.stroke(); }
      txt(ctx, `T${wk.i + 1}`, V ? x : x - 30, V ? y - 26 : y, { size: 10, color: C.muted, align: V ? 'center' : 'right' });
      if (!wk.tok && wk.state === 'wait') txt(ctx, 'Wait()', V ? x : x + 22, V ? y + 26 : y, { size: 9, color: C.dim, align: V ? 'center' : 'left' });
    });
    txt(ctx, 'SortedResultMonitor', V ? w / 2 : rx, V ? h * .9 - 48 : ry0 - 18, { size: 10, color: C.text, align: 'center', weight: 600 });
    S.buf.forEach(k => drawTok(k)); S.workers.forEach(wk => wk.tok && drawTok(wk.tok, 11));
    S.res.forEach(k => { if (V) rr(ctx, k.x - 4, k.y - 34 * k.v, 8, 34 * k.v + 4, 2); else rr(ctx, k.x - 26, k.y - 5, 52 * k.v + 6, 10, 3); ctx.fillStyle = rgba(tokCol(k.v), .85); ctx.fill(); });
    S.flying.forEach(k => drawTok(k));
  }
  function frameOMP(dt, t) {
    const { w, h } = st; const n = S.n, x0 = w * .06, x1 = w * .94, cw = (x1 - x0) / n, y0 = h * .17;
    const cols = [C.cyan, C.magenta, C.lime, C.amber];
    const gate = [w * .5, h * .72], resY = h * .9;
    S.heads.forEach(hd => {
      const end = (hd.i + 1) * 10;
      if (hd.pos < end) {
        hd.t += dt; if (hd.t > .32) {
          hd.t = 0; const c = S.cells[hd.pos]; c.done = 1; hd.sum += Math.round(c.v * 10);
          if (c.v > THRESH) { const k = { v: c.v, x: x0 + cw * (hd.pos + .5), y: y0, tx: 0, ty: 0, a: 1, th: hd.i }; S.queue.push(k); }
          hd.pos++;
        }
      }
    });
    S.queue.forEach((k, i) => { k.tx = gate[0] - 30 - i * 13; k.ty = gate[1] - 34; move(k, dt, 5); });
    S.gateT -= dt;
    if (!S.gate && S.queue.length && S.gateT <= 0) { S.gate = S.queue.shift(); S.gateT = .3; }
    if (S.gate) { S.gate.tx = gate[0]; S.gate.ty = gate[1]; move(S.gate, dt, 10); if (S.gateT <= 0) { S.res.push(S.gate); S.res.sort((a, b) => b.v - a.v); S.gate = null; S.gateT = .05; } }
    const rn = S.res.length, rcw = Math.min(26, (w * .8) / Math.max(rn, 1));
    S.res.forEach((k, i) => { k.tx = w * .5 - (rn * rcw) / 2 + rcw * (i + .5); k.ty = resY; move(k, dt, 6); });
    const done = S.heads.every(hd => hd.pos >= (hd.i + 1) * 10) && !S.queue.length && !S.gate;
    if (done) { S.end += dt; if (S.end > 2.6) init(); }
    // draw data row
    S.cells.forEach((c, i) => { const th = (i / 10) | 0; ctx.fillStyle = rgba(cols[th], c.done ? .22 : .55); ctx.fillRect(x0 + cw * i + 1, y0 - 9, cw - 2, 18); });
    txt(ctx, '#pragma omp parallel · 4 threads, one chunk each', w * .5, y0 - 26, { size: 10, color: C.text, align: 'center', weight: 600 });
    S.heads.forEach(hd => {
      const x = x0 + cw * (Math.min(hd.pos, (hd.i + 1) * 10 - 1) + .5), y = h * (.32 + hd.i * .075);
      line(ctx, [[x, y0 + 10], [x, y]], rgba(cols[hd.i], .6), 1);
      dot(ctx, x, y, 5, cols[hd.i], 10);
      txt(ctx, `T${hd.i}  sum ${hd.sum}`, x + 10, y, { size: 9.5, color: cols[hd.i] });
    });
    rr(ctx, gate[0] - 46, gate[1] - 16, 92, 32, 8); ctx.strokeStyle = rgba(C.amber, .8); ctx.lineWidth = 1.4; ctx.stroke();
    txt(ctx, 'omp critical', gate[0], gate[1] + 28, { size: 9.5, color: C.amber, align: 'center' });
    lock(gate[0] + 60, gate[1], !!S.gate);
    S.queue.forEach(k => drawTok(k)); if (S.gate) drawTok(S.gate, 12);
    S.res.forEach(k => drawTok(k, 10));
    txt(ctx, done ? `reduction(+) → total ${S.heads.reduce((a, b) => a + b.sum, 0)}` : 'sorted results', w * .5, resY + 20, { size: 10, color: done ? C.lime : C.muted, align: 'center', weight: done ? 600 : 400 });
  }
  function frameGO(dt, t) {
    const { w, h } = st;
    const V = w < 560;
    const main = V ? [w * .5, h * .09] : [w * .08, h * .5], dm = V ? [w * .5, h * .3] : [w * .33, h * .5];
    const wy = i => (V ? h * .56 : h * (.14 + i * .18)), wxf = i => (V ? w * (.1 + i * .2) : w * .6), rm = V ? [w * .5, h * .8] : [w * .86, h * .5];
    S.mainT -= dt;
    if (S.made < S.total && S.mainT <= 0 && S.dm.length < 10) { const k = newTok(main[0], main[1]); S.dm.push(k); S.made++; S.mainT = .3; S.sel = 1; }
    S.workers.forEach(wk => {
      if (!wk.tok && S.dm.length) { wk.tok = S.dm.shift(); wk.t = rnd(.8, 1.5); S.sel = 2; }
      if (wk.tok) { wk.tok.tx = wxf(wk.i); wk.tok.ty = wy(wk.i); move(wk.tok, dt, 5); wk.t -= dt;
        if (wk.t <= 0) { const k = wk.tok; wk.tok = null; if (k.v > THRESH) { k.dest = 'rm'; S.flying.push(k); } else { k.fade = 1; S.flying.push(k); } } }
    });
    S.dm.forEach((k, i) => { k.tx = dm[0] - 21 + (i % 4) * 14; k.ty = dm[1] - 7 + ((i / 4) | 0) * 14; move(k, dt, 7); });
    S.flying = S.flying.filter(k => {
      if (k.dest === 'rm') { k.tx = rm[0]; k.ty = rm[1]; move(k, dt, 4); if (Math.hypot(k.x - rm[0], k.y - rm[1]) < 6) { S.res.push(k); return false; } return true; }
      k.a -= dt * 1.5; k.ty += dt * 30; move(k, dt); return k.a > 0;
    });
    const done = S.made >= S.total && !S.dm.length && S.workers.every(x => !x.tok) && !S.flying.length;
    if (done && !S.batch) S.batch = { x: rm[0], y: rm[1], n: S.res.length };
    if (S.batch) { const b = S.batch; b.x = lerp(b.x, main[0], dt * 2.2); b.y = lerp(b.y, main[1], dt * 2.2); S.end += dt; if (S.end > 2.8) init(); }
    // channels
    const ch = (a, b, col, name, off = -10) => { line(ctx, [a, b], rgba(col, .25), 6); line(ctx, [a, b], rgba(col, .85), 1.2, [3, 6], -t * 40); txt(ctx, name, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + off, { size: 9, color: col, align: 'center' }); };
    ch(main, dm, C.cyan, 'insertCh');
    for (let i = 0; i < 5; i++) ch(dm, [wxf(i), wy(i)], C.violet, i === 0 ? 'removeCh' : '', -8);
    for (let i = 0; i < 5; i++) ch([wxf(i), wy(i)], rm, C.lime, i === 4 ? 'filteredCh' : '', 12);
    const back = V ? [rm, [w * .95, rm[1]], [w * .95, main[1]], main] : [rm, [rm[0], h * .9], [main[0], h * .9], main];
    line(ctx, back, rgba(C.amber, .5), 1.2, [3, 6], -t * 40);
    txt(ctx, V ? 'resultToMain' : 'resultToMainChannel', V ? w * .95 - 4 : w * .47, V ? h * .44 : h * .9 + 12, { size: 9, color: C.amber, align: V ? 'right' : 'center' });
    box(ctx, main[0], main[1], 64, 34, C.cyan, 'main', 'goroutine');
    box(ctx, dm[0], dm[1], 88, 52, C.violet, '', '', S.sel ? .4 : 0);
    txt(ctx, 'dataManager', dm[0], dm[1] - 38, { size: 10, color: C.text, align: 'center', weight: 600 });
    txt(ctx, S.sel === 1 ? 'select ▸ insert' : 'select ▸ remove', dm[0], dm[1] + 38, { size: 9, color: C.violet, align: 'center' });
    S.workers.forEach(wk => { box(ctx, wxf(wk.i), wy(wk.i), V ? 58 : 64, 28, C.lime, V ? `w${wk.i + 1}` : `worker ${wk.i + 1}`, '', wk.tok ? .5 : 0); });
    box(ctx, rm[0], rm[1], 100, 34, C.lime, 'resultManager', `${S.res.length} sorted`);
    S.dm.forEach(k => drawTok(k)); S.workers.forEach(wk => wk.tok && drawTok(wk.tok, 10)); S.flying.forEach(k => drawTok(k));
    if (S.batch) { rr(ctx, S.batch.x - 18, S.batch.y - 8, 36, 16, 4); ctx.fillStyle = C.amber; ctx.fill(); txt(ctx, `[${S.batch.n}]`, S.batch.x, S.batch.y, { size: 9, color: '#000', align: 'center', weight: 600 }); }
  }
  function frameCUDA(dt, t) {
    const { w, h } = st; S.pt += dt;
    const V = w < 560;
    const host = V ? [w * .5, h * .1] : [w * .13, h * .5], gx0 = V ? w * .05 : w * .32, gx1 = V ? w * .95 : w * .94, gy0 = V ? h * .3 : h * .2, gy1 = V ? h * .8 : h * .78;
    const B = S.blocks, T = S.tpb, bw = (gx1 - gx0) / B, side = Math.sqrt(T), cellW = (bw - 14) / side, cellH = (gy1 - gy0) / side;
    const phases = [1.1, 2.4, 1.1, 1.4];
    if (S.pt > phases[S.phase]) { S.pt = 0; S.phase = (S.phase + 1) % 4; if (S.phase === 0) init(); if (S.phase === 1) S.counter = 0; }
    // host
    if (V) {
      box(ctx, host[0], host[1], 190, 40, C.cyan, '', '');
      txt(ctx, 'host · CPU', host[0], host[1] - 30, { size: 10, color: C.text, align: 'center', weight: 600 });
      for (let i = 0; i < 12; i++) { ctx.fillStyle = rgba(C.cyan, .5); ctx.fillRect(host[0] - 84 + i * 14.4, host[1] - 7, 10, 14); }
    } else {
      box(ctx, host[0], host[1], 96, 120, C.cyan, '', '');
      txt(ctx, 'host · CPU', host[0], host[1] - 74, { size: 10, color: C.text, align: 'center', weight: 600 });
      for (let i = 0; i < 12; i++) { ctx.fillStyle = rgba(C.cyan, .5); ctx.fillRect(host[0] - 36 + (i % 4) * 19, host[1] - 44 + ((i / 4) | 0) * 30, 14, 22); }
    }
    txt(ctx, 'device · GPU', (gx0 + gx1) / 2, gy0 - 30, { size: 10, color: C.text, align: 'center', weight: 600 });
    const label = ['cudaMemcpy host → device', `processStudents<<<${B}, ${T}>>>`, 'cudaMemcpy device → host', `${S.counter} results via atomicAdd`][S.phase];
    pill(ctx, label, (gx0 + gx1) / 2, h * .9, [C.cyan, C.lime, C.cyan, C.amber][S.phase], 10);
    // memcpy beams
    if (S.phase === 0 || S.phase === 2) {
      const f = S.pt / phases[S.phase];
      for (let i = 0; i < 9; i++) {
        const q = (f * 1.4 - i * .06); if (q < 0 || q > 1) continue;
        if (V) { const y = S.phase === 0 ? lerp(host[1] + 22, gy0, q) : lerp(gy0, host[1] + 22, q); dot(ctx, host[0] + (i - 4) * 16, y, 3, C.cyan, 10); continue; }
        const x = S.phase === 0 ? lerp(host[0] + 50, gx0, q) : lerp(gx0, host[0] + 50, q);
        dot(ctx, x, host[1] + (i - 4) * 9, 3, C.cyan, 10);
      }
    }
    // grid of threads
    for (let b = 0; b < B; b++) {
      rr(ctx, gx0 + b * bw + 3, gy0 - 4, bw - 6, gy1 - gy0 + 8, 6); ctx.strokeStyle = rgba(C.lime, .3); ctx.lineWidth = 1; ctx.stroke();
      txt(ctx, `block ${b}`, gx0 + b * bw + bw / 2, gy0 - 14, { size: 8.5, color: C.dim, align: 'center' });
      for (let k = 0; k < T; k++) {
        const idx = b * T + k, v = S.vals[idx], cx = gx0 + b * bw + 7 + (k % side) * cellW, cy = gy0 + ((k / side) | 0) * cellH;
        if (idx >= S.n) { ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.strokeRect(cx + 1, cy + 1, cellW - 2, cellH - 2); continue; }   // if (idx < numStudents) guard
        let a = .12, col = C.lime;
        if (S.phase === 1) {
          const wave = S.pt * 2.2 - (((k / side) | 0) / side) * .4 - b * .03;
          if (wave > 0) { a = wave < .4 ? .95 : .45; col = v > THRESH ? C.lime : C.violet; }
          if (wave > .4 && v > THRESH && !S.hits[idx]) { S.hits[idx] = 1; S.counter++; }
        } else if (S.phase >= 2) { a = v > THRESH ? .45 : .1; col = v > THRESH ? C.lime : C.violet; }
        ctx.fillStyle = rgba(col, a); ctx.fillRect(cx + 1, cy + 1, cellW - 2, cellH - 2);
      }
    }
    txt(ctx, S.phase === 1 ? 'idx = blockIdx.x · blockDim.x + threadIdx.x' : '249 students · 4 blocks × 64 threads · last 7 threads idle', (gx0 + gx1) / 2, gy1 + 18, { size: 9.5, color: C.muted, align: 'center' });
  }
  return {
    setMode(m) { mode = m; init(); },
    resize() { init(); },
    frame(dt, t) {
      const { w, h } = st; ctx.clearRect(0, 0, w, h);
      if (mode === 'csharp') frameCS(dt, t); else if (mode === 'openmp') frameOMP(dt, t); else if (mode === 'go') frameGO(dt, t); else frameCUDA(dt, t);
    }
  };
};

/* ───────────────────────── 3 · numerical methods ───────────────────────── */
const KAUNAS = {"ratio":1.437,"poly":[[0.0,0.2051],[0.0263,0.2225],[0.0914,0.3087],[0.1274,0.3368],[0.156,0.3712],[0.1706,0.3802],[0.1958,0.3856],[0.1937,0.4078],[0.2483,0.4354],[0.298,0.4406],[0.2999,0.4487],[0.3015,0.441],[0.3184,0.4466],[0.3176,0.4675],[0.3233,0.4754],[0.3246,0.4889],[0.3274,0.4875],[0.3317,0.4978],[0.3324,0.5122],[0.3355,0.5171],[0.3327,0.5205],[0.332,0.5679],[0.3295,0.5729],[0.3304,0.5928],[0.3342,0.5977],[0.3019,0.6147],[0.2904,0.6162],[0.2855,0.6109],[0.2191,0.6572],[0.2559,0.7842],[0.2773,0.7528],[0.2954,0.7337],[0.3276,0.7622],[0.3193,0.8015],[0.3646,0.8163],[0.3765,0.7399],[0.4037,0.7571],[0.4527,0.7654],[0.4628,0.7725],[0.4665,0.7831],[0.4868,0.7873],[0.4923,0.7819],[0.5016,0.7828],[0.5227,0.8887],[0.5243,0.928],[0.5196,0.9539],[0.4858,1.0],[0.4951,0.995],[0.5289,0.9602],[0.5348,0.9511],[0.5386,0.9294],[0.5433,0.9319],[0.551,0.9204],[0.5907,0.8895],[0.614,0.8536],[0.6213,0.8332],[0.6421,0.8907],[0.6619,0.8928],[0.6624,0.8994],[0.675,0.9042],[0.6849,0.8912],[0.6857,0.8822],[0.6938,0.8774],[0.7047,0.8614],[0.7419,0.8424],[0.7884,0.8953],[0.8214,0.8382],[0.8262,0.8399],[0.8311,0.8324],[0.8026,0.7948],[0.8136,0.791],[0.8066,0.7782],[0.786,0.7654],[0.7663,0.7648],[0.7515,0.7405],[0.8568,0.4364],[0.8752,0.421],[0.8918,0.3698],[0.9064,0.3538],[0.9198,0.3459],[0.9328,0.3308],[0.944,0.327],[0.972,0.3289],[0.9918,0.3448],[1.0,0.3388],[0.9276,0.2573],[0.9121,0.2448],[0.8687,0.2382],[0.8516,0.2647],[0.8517,0.2467],[0.8415,0.2317],[0.7212,0.2115],[0.6775,0.1979],[0.6443,0.2128],[0.6478,0.197],[0.6412,0.1831],[0.6759,0.1723],[0.6956,0.1507],[0.6475,0.1635],[0.6257,0.1326],[0.6219,0.1026],[0.5874,0.0895],[0.595,0.0779],[0.5907,0.0656],[0.5815,0.0634],[0.5778,0.0556],[0.5811,0.0077],[0.5733,0.0025],[0.5573,0.0022],[0.4979,0.0202],[0.4848,0.0002],[0.4837,0.0056],[0.4764,0.0112],[0.4596,0.0],[0.4261,0.0614],[0.4124,0.0426],[0.3942,0.0667],[0.3849,0.0376],[0.374,0.0426],[0.3672,0.0467],[0.3575,0.0773],[0.3612,0.0883],[0.3497,0.0957],[0.3279,0.0951],[0.3214,0.1107],[0.2964,0.1358],[0.2947,0.1312],[0.2178,0.1306],[0.2161,0.0813],[0.1688,0.1041],[0.1464,0.0379],[0.1461,0.0188],[0.1325,0.0787],[0.1253,0.1268],[0.124,0.1671],[0.1135,0.2271],[0.1066,0.2193],[0.0959,0.2399],[0.0901,0.2413],[0.081,0.2328],[0.076,0.2207],[0.0317,0.1974],[0.0092,0.1974],[0.0,0.2051]],"bins":[[0.3835,0.5028],[0.4221,0.5312],[0.4095,0.5452],[0.414,0.5462],[0.4153,0.542],[0.4127,0.5415],[0.4182,0.54],[0.4188,0.528],[0.3285,0.7006],[0.4916,0.6068],[0.4942,0.6134],[0.3829,0.5076],[0.3757,0.4816],[0.3806,0.4824],[0.4109,0.5333],[0.3917,0.4858],[0.4656,0.611],[0.4761,0.6109]]};
ANIM.num = st => {
  const { ctx } = st; let mode = 'kaunas';
  const note = document.querySelector('[data-note="num"]');
  const NOTES = {
    kaunas: 'City boundary and existing bins: project data. The project optimized the Aleksotas district; this runs the same method across the city with illustrative population weights.',
    roots: 'f(x) = x³ − 2x − 5 · Newton’s tangents vs bisection’s halving bracket (illustrative function).',
    interp: 'Runge’s function: equally spaced nodes oscillate at the edges, Chebyshev nodes do not.',
    ode: 'Two joined bodies shot upward with air drag; they separate at tₛ and fall with their own drag (illustrative parameters).'
  };
  const poly = KAUNAS.poly, ratio = KAUNAS.ratio;
  const inside = (x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  // illustrative population field: a few dense neighbourhoods inside the city
  const R = seeded(42); const centers = [];
  while (centers.length < 7) { const x = R(), y = R(); if (inside(x, y)) centers.push({ x, y, s: .05 + R() * .08, w: .5 + R() }); }
  const cells = [];
  for (let i = 0; i < 46; i++) for (let j = 0; j < 34; j++) {
    const x = (i + .5) / 46, y = (j + .5) / 34; if (!inside(x, y)) continue;
    let wgt = .04; centers.forEach(c => { wgt += c.w * Math.exp(-(((x - c.x) * ratio) ** 2 + (y - c.y) ** 2) / (2 * c.s * c.s)); });
    cells.push({ x, y, w: wgt });
  }
  const wsum = cells.reduce((a, c) => a + c.w, 0); cells.forEach(c => (c.w /= wsum));
  let K = {};
  function startOpt() {
    const pts = []; while (pts.length < 10) { const x = Math.random(), y = Math.random(); if (inside(x, y)) pts.push({ x, y, trail: [] }); }
    K = { pts, it: 0, hist: [], hold: 0 };
  }
  function objective(pts, grad) {
    let f = 0; pts.forEach((p, k) => { grad[k] = [0, 0]; });
    for (const c of cells) {
      let best = 1e9, bk = 0;
      pts.forEach((p, k) => { const d = ((p.x - c.x) * ratio) ** 2 + (p.y - c.y) ** 2; if (d < best) { best = d; bk = k; } });
      f += c.w * best; grad[bk][0] += 2 * c.w * (pts[bk].x - c.x) * ratio * ratio; grad[bk][1] += 2 * c.w * (pts[bk].y - c.y);
    }
    const s2 = .0025, A = .004;
    pts.forEach((p, k) => KAUNAS.bins.forEach(([bx, by]) => {
      const dx = (p.x - bx) * ratio, dy = p.y - by, e = A * Math.exp(-(dx * dx + dy * dy) / s2); f += e;
      grad[k][0] += e * (-2 * dx / s2) * ratio; grad[k][1] += e * (-2 * dy / s2);
    }));
    return f;
  }
  function stepOpt(dt) {
    if (K.hold) { K.hold -= dt; if (K.hold <= 0) startOpt(); return; }
    const g = [], f = objective(K.pts, g); let mv = 0;
    K.pts.forEach((p, k) => {
      const lr = .9, nx = p.x - lr * g[k][0], ny = p.y - lr * g[k][1];
      if (inside(nx, ny)) { mv = Math.max(mv, Math.hypot(nx - p.x, ny - p.y)); p.x = nx; p.y = ny; }
      p.trail.push([p.x, p.y]); if (p.trail.length > 70) p.trail.shift();
    });
    K.it++; K.hist.push(f); if (K.hist.length > 120) K.hist.shift();
    if (mv < 2e-5 || K.it > 240) K.hold = 2.6;
  }
  startOpt();
  let acc = 0;
  function drawKaunas(dt, t) {
    const { w, h } = st; acc += dt; while (acc > 1 / 30) { acc -= 1 / 30; stepOpt(1 / 30); }
    const pad = 22, availW = w - pad * 2, availH = h - pad * 2 - 30;
    const W = Math.min(availW, availH * ratio), H = W / ratio, ox = (w - W) / 2, oy = pad + 8 + (availH - H) / 2;
    const X = x => ox + x * W, Y = y => oy + y * H;
    ctx.beginPath(); poly.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)))); ctx.closePath();
    ctx.fillStyle = rgba(C.violet, .06); ctx.fill(); glow(ctx, C.violet, 16); ctx.strokeStyle = rgba(C.violet, .9); ctx.lineWidth = 1.4; ctx.stroke(); noGlow(ctx);
    const maxw = Math.max(...cells.map(c => c.w));
    ctx.globalCompositeOperation = 'lighter';
    cells.forEach(c => { const a = c.w / maxw; dot(ctx, X(c.x), Y(c.y), 1 + a * 2.6, rgba(a > .5 ? C.magenta : C.violet, .15 + a * .6)); });
    ctx.globalCompositeOperation = 'source-over';
    KAUNAS.bins.forEach(([x, y]) => { ctx.fillStyle = C.amber; ctx.fillRect(X(x) - 2.5, Y(y) - 2.5, 5, 5); });
    K.pts.forEach(p => {
      if (p.trail.length > 1) line(ctx, p.trail.map(([x, y]) => [X(x), Y(y)]), rgba(C.lime, .45), 1.2);
      dot(ctx, X(p.x), Y(p.y), 5, C.lime, 14); dot(ctx, X(p.x), Y(p.y), 2, '#000');
    });
    // HUD
    const f = K.hist[K.hist.length - 1] || 0;
    txt(ctx, `iteration ${K.it}   f(x) = ${(f * 1e3).toFixed(3)}e-3${K.hold ? '   ✓ converged' : ''}`, 14, h - 16, { size: 10.5, color: K.hold ? C.lime : C.text, weight: 600 });
    if (K.hist.length > 1) {
      const sx = w - 140, sw = 124, sy = h - 30, sh = 22, mn = Math.min(...K.hist), mx = Math.max(...K.hist);
      line(ctx, K.hist.map((v, i) => [sx + (i / (K.hist.length - 1)) * sw, sy + sh - ((v - mn) / (mx - mn || 1)) * sh]), C.lime, 1.4);
    }
    const lg = [[C.amber, 'existing bins'], [C.lime, 'new containers'], [C.magenta, 'population (illustr.)']];
    lg.forEach(([c, s], i) => { ctx.fillStyle = c; ctx.fillRect(14, 16 + i * 16, 8, 8); txt(ctx, s, 28, 20 + i * 16, { size: 10, color: C.muted }); });
    txt(ctx, 'Kaunas', w - 16, 20, { size: 12, fam: DISPLAY, weight: 600, color: rgba(C.violet, .9), align: 'right' });
  }
  // root finding
  const f = x => x * x * x - 2 * x - 5, df = x => 3 * x * x - 2;
  let R2 = {};
  function startRoots() { R2 = { method: R2.method === 'newton' ? 'bisect' : 'newton', step: 0, t: 0, xs: [3.2], br: [[1, 3]] }; }
  startRoots();
  function drawRoots(dt) {
    const { w, h } = st; R2.t += dt;
    const x0 = .6, x1 = 3.4, ymin = -9, ymax = 30, pad = 36;
    const X = x => pad + (x - x0) / (x1 - x0) * (w - pad * 2), Y = y => h - 46 - (y - ymin) / (ymax - ymin) * (h - 90);
    line(ctx, [[pad, Y(0)], [w - pad, Y(0)]], 'rgba(255,255,255,.18)', 1);
    const curve = []; for (let i = 0; i <= 160; i++) { const x = x0 + (x1 - x0) * i / 160; curve.push([X(x), Y(f(x))]); }
    glow(ctx, C.violet, 10); line(ctx, curve, C.violet, 2); noGlow(ctx);
    const root = 2.0945514815;
    dot(ctx, X(root), Y(0), 3, C.dim);
    const per = .9;
    if (R2.method === 'newton') {
      const n = Math.min(Math.floor(R2.t / per), 5), frac = clamp((R2.t % per) / (per * .7), 0, 1);
      while (R2.xs.length <= n + 1) { const x = R2.xs[R2.xs.length - 1]; R2.xs.push(x - f(x) / df(x)); }
      for (let i = 0; i <= Math.min(n, 4); i++) {
        const xa = R2.xs[i], xb = R2.xs[i + 1], p = i < n ? 1 : ease(frac);
        line(ctx, [[X(xa), Y(0)], [X(xa), Y(f(xa))]], rgba(C.dim, .8), 1, [3, 4]);
        line(ctx, [[X(xa), Y(f(xa))], [X(lerp(xa, xb, p)), Y(lerp(f(xa), 0, p))]], C.amber, 1.6);
        dot(ctx, X(xa), Y(f(xa)), 3.5, C.amber, 8);
      }
      txt(ctx, 'Newton: xₙ₊₁ = xₙ − f(xₙ)/f′(xₙ)', 14, 20, { size: 11, color: C.amber, weight: 600 });
      R2.xs.slice(0, Math.min(n + 2, 6)).forEach((x, i) => txt(ctx, `x${i} = ${x.toFixed(10)}`, 14, 42 + i * 15, { size: 10, color: i === Math.min(n + 1, 5) ? C.lime : C.muted }));
      if (R2.t > per * 7) startRoots();
    } else {
      const n = Math.min(Math.floor(R2.t / (per * .8)), 12);
      while (R2.br.length <= n) { const [a, b] = R2.br[R2.br.length - 1], m = (a + b) / 2; R2.br.push(f(a) * f(m) <= 0 ? [a, m] : [m, b]); }
      const [a, b] = R2.br[n];
      ctx.fillStyle = rgba(C.cyan, .12); ctx.fillRect(X(a), 30, X(b) - X(a), h - 76);
      line(ctx, [[X(a), 30], [X(a), h - 46]], C.cyan, 1.2); line(ctx, [[X(b), 30], [X(b), h - 46]], C.cyan, 1.2);
      dot(ctx, X((a + b) / 2), Y(f((a + b) / 2)), 3.5, C.cyan, 8);
      txt(ctx, 'Bisection: keep the half where f changes sign', 14, 20, { size: 11, color: C.cyan, weight: 600 });
      txt(ctx, `step ${n}   [${a.toFixed(6)}, ${b.toFixed(6)}]   width ${(b - a).toExponential(2)}`, 14, 40, { size: 10, color: C.muted });
      if (R2.t > per * .8 * 15) startRoots();
    }
    txt(ctx, 'root ≈ 2.0945514815', w - 14, h - 18, { size: 10, color: C.lime, align: 'right' });
  }
  // interpolation
  let I = { k: 0, t: 0 };
  const runge = x => 1 / (1 + 25 * x * x), NS = [5, 7, 9, 11, 13, 15];
  function interpCurve(nodes) {
    const ys = nodes.map(runge), wts = nodes.map((xj, j) => 1 / nodes.reduce((p, xm, m) => (m === j ? p : p * (xj - xm)), 1));
    return x => { let num = 0, den = 0; for (let j = 0; j < nodes.length; j++) { const d = x - nodes[j]; if (Math.abs(d) < 1e-12) return ys[j]; const q = wts[j] / d; num += q * ys[j]; den += q; } return num / den; };
  }
  function drawInterp(dt) {
    const { w, h } = st; I.t += dt; if (I.t > 2.6) { I.t = 0; I.k = (I.k + 1) % NS.length; }
    const n = NS[I.k];
    const uni = Array.from({ length: n }, (_, i) => -1 + 2 * i / (n - 1));
    const che = Array.from({ length: n }, (_, i) => Math.cos((2 * i + 1) * Math.PI / (2 * n)));
    const pu = interpCurve(uni), pc = interpCurve(che);
    const pad = 30, X = x => pad + (x + 1) / 2 * (w - pad * 2), Y = y => h * .62 - y * h * .4;
    line(ctx, [[pad, Y(0)], [w - pad, Y(0)]], 'rgba(255,255,255,.15)', 1);
    const draw = (fn, col, wdt, dash) => { const pts = []; for (let i = 0; i <= 240; i++) { const x = -1 + 2 * i / 240; pts.push([X(x), Y(clamp(fn(x), -1.1, 1.7))]); } line(ctx, pts, col, wdt, dash); };
    draw(runge, 'rgba(255,255,255,.75)', 1.4, [4, 4]);
    glow(ctx, C.magenta, 10); draw(pu, C.magenta, 2); glow(ctx, C.cyan, 10); draw(pc, C.cyan, 2); noGlow(ctx);
    uni.forEach(x => dot(ctx, X(x), Y(runge(x)), 3, C.magenta));
    che.forEach(x => dot(ctx, X(x), Y(runge(x)) + 0, 3, C.cyan));
    let eu = 0, ec = 0; for (let i = 0; i <= 400; i++) { const x = -1 + 2 * i / 400; eu = Math.max(eu, Math.abs(pu(x) - runge(x))); ec = Math.max(ec, Math.abs(pc(x) - runge(x))); }
    txt(ctx, `n = ${n} nodes`, 14, 20, { size: 12, color: C.text, weight: 600 });
    txt(ctx, `equally spaced   max error ${eu.toFixed(3)}`, 14, 40, { size: 10, color: C.magenta });
    txt(ctx, `Chebyshev nodes  max error ${ec.toFixed(3)}`, 14, 56, { size: 10, color: C.cyan });
    txt(ctx, '1 / (1 + 25x²)', w - 14, 20, { size: 10, color: 'rgba(255,255,255,.7)', align: 'right' });
  }
  // ODE
  const ODEP = { m1: .4, m2: 1.1, v0: 70, ks: .012, ts: 2.2, k1: .03, k2: .004, g: 9.81 };
  let O = null;
  function simODE() {
    const p = ODEP, dt = .01; let t = 0, h = 0, v = p.v0; const A = [], Bv = [];
    while (t < p.ts) { const a = -p.g - (p.ks / (p.m1 + p.m2)) * v * Math.abs(v); v += a * dt; h += v * dt; t += dt; A.push([t, h]); Bv.push([t, h]); }
    let h1 = h, v1 = v, h2 = h, v2 = v, t1 = t;
    while ((h1 > 0 || h2 > 0) && t1 < 40) {
      if (h1 > 0) { v1 += (-p.g - (p.k1 / p.m1) * v1 * Math.abs(v1)) * dt; h1 += v1 * dt; }
      if (h2 > 0) { v2 += (-p.g - (p.k2 / p.m2) * v2 * Math.abs(v2)) * dt; h2 += v2 * dt; }
      t1 += dt; A.push([t1, Math.max(h1, 0)]); Bv.push([t1, Math.max(h2, 0)]);
    }
    return { A, B: Bv, T: t1, H: Math.max(...A.map(q => q[1]), ...Bv.map(q => q[1])) };
  }
  let oT = 0;
  function drawODE(dt) {
    const { w, h } = st; if (!O) O = simODE(); oT += dt * 3.2; if (oT > O.T + 3) oT = 0;
    const pad = 36, plotW = w * .74, X = t => pad + t / O.T * (plotW - pad), Y = y => h - 40 - y / (O.H * 1.08) * (h - 80);
    line(ctx, [[pad, h - 40], [plotW, h - 40]], 'rgba(255,255,255,.2)', 1); line(ctx, [[pad, h - 40], [pad, 26]], 'rgba(255,255,255,.2)', 1);
    const upto = arr => arr.filter(q => q[0] <= oT).map(([t, y]) => [X(t), Y(y)]);
    const a = upto(O.A), b = upto(O.B);
    glow(ctx, C.amber, 8); if (a.length > 1) line(ctx, a, C.amber, 2); glow(ctx, C.cyan, 8); if (b.length > 1) line(ctx, b, C.cyan, 2); noGlow(ctx);
    line(ctx, [[X(ODEP.ts), h - 40], [X(ODEP.ts), 26]], 'rgba(255,255,255,.15)', 1, [3, 5]);
    txt(ctx, 'tₛ', X(ODEP.ts) + 4, 32, { size: 10, color: C.muted });
    const cur = arr => { let q = arr[0]; for (const r of arr) { if (r[0] > oT) break; q = r; } return q; };
    const sx = w * .87, qa = cur(O.A), qb = cur(O.B);
    line(ctx, [[sx, h - 40], [sx, 26]], 'rgba(255,255,255,.12)', 1);
    dot(ctx, sx - 8, Y(qa[1]), 6, C.amber, 14); dot(ctx, sx + 8, Y(qb[1]), 8, C.cyan, 14);
    txt(ctx, 'height h(t)', 14, 16, { size: 10.5, color: C.text, weight: 600 });
    txt(ctx, 'dv/dt = −g − (k/m)·v·|v|   (Euler steps)', 14, 32, { size: 10, color: C.muted });
    txt(ctx, 'm₁ light, high drag', plotW - 4, h - 54, { size: 9.5, color: C.amber, align: 'right' });
    txt(ctx, 'm₂ heavy, low drag', plotW - 4, h - 68, { size: 9.5, color: C.cyan, align: 'right' });
  }
  return {
    setMode(m) { mode = m; if (note) note.textContent = NOTES[m]; if (m === 'kaunas') startOpt(); if (m === 'interp') I = { k: 0, t: 0 }; oT = 0; },
    resize() {},
    frame(dt, t) { const { w, h } = st; ctx.clearRect(0, 0, w, h); ({ kaunas: drawKaunas, roots: drawRoots, interp: drawInterp, ode: drawODE })[mode](dt, t); }
  };
};

/* ───────────────────────── 4 · data science cards ───────────────────────── */
ANIM.churn = st => {
  const { ctx } = st; let dots = [], scan = 0;
  const COLS = 25, ROWS = 8, N = COLS * ROWS, CHURN = Math.round(N * .204);
  function shuffle() { const idx = [...Array(N).keys()].sort(() => Math.random() - .5); const ch = new Set(idx.slice(0, CHURN)); dots = [...Array(N).keys()].map(i => ({ c: ch.has(i), seen: 0 })); scan = -.15; }
  shuffle();
  return {
    resize() {},
    frame(dt, t) {
      const { w, h } = st; ctx.clearRect(0, 0, w, h); scan += dt * .22; if (scan > 1.5) shuffle();
      const gx0 = 18, gx1 = w - 18, gy0 = 30, gy1 = h * .64, cw = (gx1 - gx0) / COLS, ch = (gy1 - gy0) / ROWS;
      dots.forEach((d, i) => {
        const cx = i % COLS, cy = (i / COLS) | 0, x = gx0 + cw * (cx + .5), y = gy0 + ch * (cy + .5);
        if (cx / COLS < scan) d.seen = Math.min(1, d.seen + dt * 3);
        const r = Math.min(cw, ch) * .28;
        if (d.seen && d.c) { dot(ctx, x, y, r + 1, C.magenta, 10 * d.seen); }
        else dot(ctx, x, y, r, rgba(C.cyan, .25 + .35 * d.seen));
      });
      if (scan > 0 && scan < 1) { const x = gx0 + (gx1 - gx0) * scan; ctx.fillStyle = rgba(C.magenta, .12); ctx.fillRect(x - 16, gy0 - 8, 16, gy1 - gy0 + 16); line(ctx, [[x, gy0 - 8], [x, gy1 + 8]], C.magenta, 1.5); }
      txt(ctx, '1 dot = 50 customers', 18, 14, { size: 9.5, color: C.dim });
      txt(ctx, `churned ${(dots.filter(d => d.c && d.seen).length * 50).toLocaleString('en')} / 2,037`, w - 18, 14, { size: 9.5, color: C.magenta, align: 'right' });
      const bars = [['France', 16], ['Spain', 17], ['Germany', 32]], by = h * .74;
      bars.forEach(([n, v], i) => {
        const y = by + i * 17, bw = (w - 130) * v / 40 * Math.min(1, Math.max(0, scan) * 1.4);
        txt(ctx, n, 18, y, { size: 9.5, color: C.muted });
        ctx.fillStyle = rgba(i === 2 ? C.magenta : C.cyan, .8); ctx.fillRect(82, y - 4, bw, 8);
        txt(ctx, `${v}%`, 88 + bw, y, { size: 9.5, color: C.text });
      });
    }
  };
};

ANIM.forecast = st => {
  const { ctx } = st; let ser = [], t0 = 0;
  const METHODS = [['ARIMAX', 143.4], ['Ensemble', 208.1], ['STL', 277.2], ['RW drift', 279.0], ['ETS', 285.7], ['Auto ARIMA', 297.1], ['Holt-Winters', 337.4], ['Seas. naive', 538.1]];
  function gen() { ser = []; let lvl = 1.55; for (let i = 0; i < 84; i++) { lvl += rnd(-.02, .02); ser.push(lvl + .35 * Math.sin(i * TAU / 7) + .12 * Math.sin(i * TAU / 3.5 + 1) + rnd(-.12, .12)); } t0 = 0; }
  gen();
  return {
    resize() {},
    frame(dt) {
      const { w, h } = st; ctx.clearRect(0, 0, w, h); t0 += dt; if (t0 > 9) gen();
      const split = w < 420 ? 1 : .6, pw = w * split - 26, ph = (split === 1 ? h * .52 : h - 50), x0 = 18, y0 = 22;
      const mn = Math.min(...ser) - .3, mx = Math.max(...ser) + .3;
      const X = i => x0 + i / (ser.length - 1) * pw, Y = v => y0 + ph - (v - mn) / (mx - mn) * ph;
      const hist = 70, shown = Math.min(ser.length, Math.floor(t0 * 22));
      const hp = ser.slice(0, Math.min(shown, hist)).map((v, i) => [X(i), Y(v)]);
      if (hp.length > 1) { glow(ctx, C.cyan, 8); line(ctx, hp, C.cyan, 1.6); noGlow(ctx); }
      if (shown > hist) {
        const n = Math.min(shown, ser.length) - hist;
        ctx.beginPath();
        for (let i = 0; i <= n; i++) { const k = hist - 1 + i, f = ser[hist - 1] + .35 * Math.sin(k * TAU / 7) - .35 * Math.sin((hist - 1) * TAU / 7), sp = .06 + i * .02; ctx.lineTo(X(k), Y(f + sp)); }
        for (let i = n; i >= 0; i--) { const k = hist - 1 + i, f = ser[hist - 1] + .35 * Math.sin(k * TAU / 7) - .35 * Math.sin((hist - 1) * TAU / 7), sp = .06 + i * .02; ctx.lineTo(X(k), Y(f - sp)); }
        ctx.fillStyle = rgba(C.lime, .14); ctx.fill();
        const fc = []; for (let i = 0; i <= n; i++) { const k = hist - 1 + i; fc.push([X(k), Y(ser[hist - 1] + .35 * Math.sin(k * TAU / 7) - .35 * Math.sin((hist - 1) * TAU / 7))]); }
        line(ctx, fc, C.lime, 1.8);
        line(ctx, ser.slice(hist - 1, hist + n).map((v, i) => [X(hist - 1 + i), Y(v)]), 'rgba(255,255,255,.55)', 1, [2, 3]);
        line(ctx, [[X(hist - 1), y0], [X(hist - 1), y0 + ph]], 'rgba(255,255,255,.15)', 1, [3, 4]);
      }
      txt(ctx, 'daily household power (illustrative) · forecast', 18, 10, { size: 9, color: C.dim });
      // RMSE bars (real results)
      const bx = split === 1 ? 18 : w * .62 + 6, bw = split === 1 ? w - 110 : w * .38 - 70, by0 = split === 1 ? h * .62 : 34, bh = split === 1 ? (h * .36) / 8 : (h - 50) / 8;
      txt(ctx, 'RMSE (lower is better)', bx, by0 - 12, { size: 9, color: C.dim });
      METHODS.forEach(([n, v], i) => {
        const y = by0 + i * bh + bh / 2, p = clamp(t0 * .6 - i * .05, 0, 1), L = bw * v / 540 * ease(p);
        ctx.fillStyle = rgba(i === 0 ? C.lime : C.violet, i === 0 ? .9 : .5); ctx.fillRect(bx + 62, y - bh * .3, L, bh * .6);
        txt(ctx, n, bx + 58, y, { size: 8.5, color: i === 0 ? C.lime : C.muted, align: 'right' });
        if (p > .9) txt(ctx, v.toFixed(0), bx + 66 + L, y, { size: 8.5, color: C.text });
      });
    }
  };
};

ANIM.spectral = st => {
  const { ctx } = st; const N = 128; let ph = 0;
  const freqs = [[6, 1], [17, .6], [31, .35]];
  return {
    resize() {},
    frame(dt, t) {
      const { w, h } = st; ctx.clearRect(0, 0, w, h); ph += dt * 1.4;
      const sig = []; for (let n = 0; n < N; n++) { let v = 0; freqs.forEach(([f, a], i) => { v += a * Math.sin(TAU * f * n / N + ph * (i + 1)); }); v += (Math.random() - .5) * .5; sig.push(v); }
      const top = h * .42, x0 = 16, x1 = w - 16;
      line(ctx, sig.map((v, n) => [x0 + n / (N - 1) * (x1 - x0), top * .52 + v * top * .2]), C.magenta, 1.4);
      txt(ctx, 'x(t)', x0, 12, { size: 9.5, color: C.magenta });
      const spec = []; for (let k = 1; k < N / 2; k++) { let re = 0, im = 0; for (let n = 0; n < N; n++) { re += sig[n] * Math.cos(TAU * k * n / N); im -= sig[n] * Math.sin(TAU * k * n / N); } spec.push((re * re + im * im) / N); }
      const mx = Math.max(...spec), base = h - 22, bw = (x1 - x0) / spec.length;
      spec.forEach((v, k) => { const bh = (v / mx) * (h - top - 34); ctx.fillStyle = rgba(v / mx > .3 ? C.cyan : C.violet, .35 + .6 * v / mx); ctx.fillRect(x0 + k * bw + 1, base - bh, bw - 2, bh); });
      const sm = spec.map((_, k) => { let s = 0, c = 0; for (let j = -3; j <= 3; j++) { const q = spec[k + j]; if (q !== undefined) { s += q; c++; } } return s / c; });
      line(ctx, sm.map((v, k) => [x0 + (k + .5) * bw, base - (v / mx) * (h - top - 34)]), C.lime, 1.4);
      freqs.forEach(([f]) => txt(ctx, `f=${f}`, x0 + (f - .5) * bw, base - (spec[f - 1] / mx) * (h - top - 34) - 9, { size: 8.5, color: C.cyan, align: 'center' }));
      txt(ctx, 'periodogram  ·  smoothed estimate', x1, top + 8, { size: 9.5, color: C.dim, align: 'right' });
    }
  };
};

const GRAPH = {"n":35,"edges":[[0,1],[0,2],[0,3],[0,4],[0,23],[1,2],[1,5],[1,6],[1,24],[2,3],[2,7],[2,8],[2,25],[3,4],[3,9],[3,26],[4,10],[4,11],[4,27],[5,6],[5,12],[5,13],[5,28],[6,7],[6,14],[6,29],[7,8],[7,15],[7,30],[8,16],[8,17],[8,31],[9,10],[9,18],[9,32],[10,19],[10,20],[10,33],[11,12],[11,21],[11,34],[12,22],[12,23],[13,24],[13,25],[14,26],[14,27],[16,17],[16,28],[17,29],[18,30],[19,31],[20,32],[21,33],[22,34]],"comm":[0,4,0,0,0,4,4,2,2,3,3,1,1,4,0,2,2,2,3,3,3,1,1,1,4,4,0,0,2,2,3,2,3,1,1],"deg":[0.147,0.147,0.176,0.147,0.147,0.147,0.147,0.147,0.147,0.118,0.147,0.118,0.118,0.088,0.088,0.029,0.088,0.088,0.059,0.059,0.059,0.059,0.059,0.059,0.059,0.059,0.059,0.059,0.059,0.059,0.059,0.059,0.059,0.059,0.059],"btw":[0.124,0.097,0.197,0.159,0.202,0.161,0.147,0.14,0.136,0.11,0.162,0.133,0.122,0.019,0.043,0.0,0.023,0.013,0.023,0.041,0.008,0.014,0.011,0.012,0.002,0.021,0.01,0.021,0.025,0.014,0.031,0.045,0.006,0.015,0.011]};
ANIM.graph = st => {
  const { ctx } = st; const COM = [C.cyan, C.magenta, C.lime, C.amber, C.violet];
  let nodes = [], pulses = [], pt = 0;
  return {
    resize(w, h) { nodes = Array.from({ length: GRAPH.n }, (_, i) => ({ x: w / 2 + Math.cos(i) * w * .3, y: h / 2 + Math.sin(i * 1.7) * h * .3, vx: 0, vy: 0, c: GRAPH.comm[i], d: GRAPH.deg[i], b: GRAPH.btw[i] })); },
    frame(dt, t) {
      const { w, h } = st; ctx.clearRect(0, 0, w, h);
      // force layout: gentle repulsion, springs on ties, pull toward the centre (ellipse-shaped to fill the card)
      const area = w * h, k = Math.sqrt(area / GRAPH.n) * .62, steps = 2, cx = w / 2, cy = h / 2 + 8;
      for (let s = 0; s < steps; s++) {
        for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i], b = nodes[j]; let dx = a.x - b.x, dy = a.y - b.y; const d2 = Math.max(dx * dx + dy * dy, 25), f = Math.min((k * k) / d2, 4) * .018;
          dx *= f; dy *= f; a.vx += dx; a.vy += dy; b.vx -= dx; b.vy -= dy;
        }
        GRAPH.edges.forEach(([i, j]) => { const a = nodes[i], b = nodes[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - k * .7) / d * .03; a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f; });
        nodes.forEach(n => { n.vx += (cx - n.x) * .006 + Math.sin(t * .7 + n.y * .02) * .03; n.vy += (cy - n.y) * .006 * (w / h); n.vx *= .8; n.vy *= .8; n.x = clamp(n.x + n.vx, 16, w - 16); n.y = clamp(n.y + n.vy, 30, h - 14); });
      }
      GRAPH.edges.forEach(([i, j]) => { const a = nodes[i], b = nodes[j]; line(ctx, [[a.x, a.y], [b.x, b.y]], a.c === b.c ? rgba(COM[a.c], .35) : 'rgba(255,255,255,.12)', 1); });
      pt -= dt; if (pt <= 0) { pt = .18; const e = GRAPH.edges[(Math.random() * GRAPH.edges.length) | 0]; pulses.push({ e, f: 0, dir: Math.random() < .5 }); }
      pulses = pulses.filter(p => { p.f += dt * 1.3; const a = nodes[p.e[p.dir ? 0 : 1]], b = nodes[p.e[p.dir ? 1 : 0]]; dot(ctx, lerp(a.x, b.x, p.f), lerp(a.y, b.y, p.f), 2, '#fff', 8); return p.f < 1; });
      nodes.forEach(n => dot(ctx, n.x, n.y, 3 + n.d * 26, COM[n.c], 10));
      txt(ctx, '35 nodes · 55 edges · 5 Louvain communities · modularity 0.49', 14, 12, { size: 9.5, color: C.dim });
    }
  };
};

/* ───────────────────────── 5 · five-schools network (Packet Tracer topology) ───────────────────────── */
ANIM.fiber = st => {
  const { ctx } = st;
  // Topology, addresses and routes from the project report.
  const N = {
    Sgarg: { x: .5, y: .07, kind: 'server', name: 'Sgarg', sub: 'server · 192.168.11.81' },
    Rgarg: { x: .5, y: .25, kind: 'router', name: 'Rgarg', sub: 'district centre (garg)' },
    kre: { x: .13, y: .3, kind: 'switch', name: 'k1-kre-v', school: 'kre', pcs: 14, net: '172.16.40.192/27', col: C.cyan },
    end: { x: .88, y: .3, kind: 'switch', name: 'k1-end-v', school: 'end', pcs: 30, net: '172.16.40.64/26', col: C.cyan },
    Rpri: { x: .28, y: .5, kind: 'router', name: 'Rpri' },
    pri1: { x: .16, y: .7, kind: 'switch', name: 'k1-pri-v1', school: 'pri', pcs: 8, net: '172.16.40.128/27', col: C.cyan },
    pri2: { x: .33, y: .74, kind: 'switch', name: 'k2-pri-v2', school: 'pri', pcs: 10, net: '', col: C.cyan },
    Rdov: { x: .58, y: .53, kind: 'router', name: 'Rdov' },
    dovv: { x: .5, y: .76, kind: 'switch', name: 'k1-dov-v', school: 'dov', pcs: 18, net: '172.16.40.160/27', col: C.cyan },
    dova: { x: .67, y: .76, kind: 'switch', name: 'k2-dov-a', school: 'dov · admin', pcs: 10, net: '192.168.11.64/28', col: C.violet },
    Ragl: { x: .82, y: .53, kind: 'router', name: 'Ragl' },
    agl: { x: .88, y: .74, kind: 'switch', name: 'k1-agl-v', school: 'agl', pcs: 31, net: '172.16.40.0/26', col: C.cyan }
  };
  const LINKS = [
    ['Sgarg', 'Rgarg', 'admin', '192.168.11.80/30'], ['Rgarg', 'kre', 'cu', 'gw .222'], ['Rgarg', 'end', 'cu', 'gw .126'],
    ['Rgarg', 'Rpri', 'fiber', '10.10.12.192/30'], ['Rgarg', 'Rdov', 'fiber', '10.10.12.196/30'], ['Rdov', 'Ragl', 'fiber', '10.10.12.200/30'],
    ['Rpri', 'pri1', 'cu', 'gw .158'], ['pri1', 'pri2', 'cu', ''], ['Rdov', 'dovv', 'cu', 'gw .190'], ['Rdov', 'dova', 'cu', 'gw 192.168.11.78'], ['Ragl', 'agl', 'cu', 'gw .62']
  ];
  // static routes on Rgarg (report, routing table of the district router)
  const RGARG = { pri1: '172.16.40.128/27 via 10.10.12.194', pri2: '172.16.40.128/27 via 10.10.12.194', agl: '172.16.40.0/26 via 10.10.12.198',
    dovv: '172.16.40.160/27 via 10.10.12.198', dova: '192.168.11.64/28 via 10.10.12.198' };
  const adj = {}; LINKS.forEach(([a, b]) => { (adj[a] = adj[a] || []).push(b); (adj[b] = adj[b] || []).push(a); });
  const pathTo = (a, b) => { const prev = { [a]: null }, q = [a]; while (q.length) { const n = q.shift(); if (n === b) break; (adj[n] || []).forEach(m => { if (!(m in prev)) { prev[m] = n; q.push(m); } }); } const p = []; for (let n = b; n; n = prev[n]) p.unshift(n); return p; };
  const schools = ['kre', 'end', 'pri1', 'pri2', 'dovv', 'dova', 'agl'];
  let packets = [], pt = .3, hud = ['', ''], fs = 10;
  const P = id => [N[id].x * st.w, N[id].y * st.h];
  const shownPcs = id => Math.min(N[id].pcs, st.w < 560 ? 4 : 7);
  function pcSpot(id, k) { const [x, y] = P(id), n = shownPcs(id), sp = Math.min(st.w * .022, 16); return [x + (k - (n - 1) / 2) * sp, y + Math.max(30, st.h * .07)]; }
  function icon(id) {
    const n = N[id], [x, y] = P(id);
    if (n.kind === 'router') {
      dot(ctx, x, y, 13, '#14060a'); ctx.strokeStyle = C.red; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, 13, 0, TAU); ctx.stroke();
      for (let k = 0; k < 4; k++) { const a = k * TAU / 4 + Math.PI / 4; line(ctx, [[x + Math.cos(a) * 3, y + Math.sin(a) * 3], [x + Math.cos(a) * 9, y + Math.sin(a) * 9]], C.red, 1.5); }
    } else if (n.kind === 'switch') {
      rr(ctx, x - 16, y - 8, 32, 16, 3); ctx.fillStyle = '#0d0d18'; ctx.fill(); ctx.strokeStyle = rgba(n.col, .9); ctx.lineWidth = 1.3; ctx.stroke();
      for (let k = 0; k < 5; k++) dot(ctx, x - 10 + k * 5, y, 1.3, n.col);
    } else {
      rr(ctx, x - 10, y - 15, 20, 30, 3); ctx.fillStyle = '#0d0d18'; ctx.fill(); ctx.strokeStyle = C.violet; ctx.lineWidth = 1.3; ctx.stroke();
      for (let k = 0; k < 4; k++) line(ctx, [[x - 6, y - 9 + k * 6], [x + 6, y - 9 + k * 6]], rgba(C.violet, .8), 1);
    }
  }
  function pcs(id) {
    const n = N[id]; if (!n.pcs) return; const [x, y] = P(id), shown = shownPcs(id);
    for (let k = 0; k < shown; k++) {
      const [px, py] = pcSpot(id, k);
      line(ctx, [[x, y + 8], [px, py - 6]], 'rgba(255,255,255,.12)', 1);
      rr(ctx, px - 5, py - 6, 10, 7, 1.5); ctx.strokeStyle = rgba(n.col, .85); ctx.lineWidth = 1; ctx.stroke(); line(ctx, [[px - 3, py + 3], [px + 3, py + 3]], rgba(n.col, .7), 1);
    }
    txt(ctx, `${n.pcs} PCs${n.net && st.w >= 560 ? ' · ' + n.net : ''}`, x, y + Math.max(30, st.h * .07) + 16, { size: fs * .85, color: C.muted, align: 'center' });
  }
  return {
    resize(w) { fs = clamp(w / 95, 7.5, 11); },
    frame(dt, t) {
      const { w, h } = st; ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.03)'; ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = 0; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      // links
      LINKS.forEach(([a, b, type, lab]) => {
        const A = P(a), B = P(b);
        if (type === 'fiber') {
          line(ctx, [A, B], rgba(C.red, .16), 10); glow(ctx, C.red, 14); line(ctx, [A, B], rgba(C.red, .95), 2.4); noGlow(ctx);
          for (let q = 0; q < 3; q++) { const f = (t * .3 + q / 3) % 1; dot(ctx, lerp(A[0], B[0], f), lerp(A[1], B[1], f), 2.2, '#ffd3da', 10); }
        } else line(ctx, [A, B], type === 'admin' ? rgba(C.violet, .8) : 'rgba(255,255,255,.32)', type === 'admin' ? 1.6 : 1.2, b === 'pri2' ? [4, 4] : null);
        if (lab && w > 520) { const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2; txt(ctx, lab, mx + 6, my - 6, { size: fs * .82, color: type === 'fiber' ? '#ff8a9b' : C.dim }); }
      });
      // packets: a PC talks to the server or to another school; routers forward by static routes
      pt -= dt;
      if (pt <= 0) {
        pt = 1.4; const s = schools[rint(0, schools.length - 1)]; let d = Math.random() < .45 ? 'Sgarg' : schools[rint(0, schools.length - 1)];
        if (d === s) d = 'Sgarg';
        const hops = pathTo(s, d), pts = [pcSpot(s, rint(0, shownPcs(s) - 1)), ...hops.map(P)];
        if (d !== 'Sgarg') pts.push(pcSpot(d, rint(0, shownPcs(d) - 1)));
        packets.push({ pts, d: 0, len: polyLen(pts) });
        hud = [`${N[s].school.split(' ')[0]} PC → ${hops.map(id => N[id].name).join(' → ')}${d === 'Sgarg' ? '' : ' → PC'}`, hops.includes('Rgarg') && RGARG[d] ? `Rgarg static route: ${RGARG[d]}` : ''];
      }
      packets = packets.filter(p => { p.d += dt * clamp(w * .32, 150, 320); const [x, y] = polyAt(p.pts, p.d); dot(ctx, x, y, 3.6, '#fff', 16); return p.d < p.len; });
      // nodes and labels
      Object.keys(N).forEach(id => { icon(id); pcs(id); const n = N[id], [x, y] = P(id);
        const ly = n.kind === 'switch' ? y - 16 : n.kind === 'server' ? y : y + 24, lx = n.kind === 'server' ? x + 18 : x;
        txt(ctx, n.name, lx, ly, { size: fs, color: C.text, align: n.kind === 'server' ? 'left' : 'center', weight: 600 });
        if (n.sub) txt(ctx, n.sub, lx, ly + fs + 3, { size: fs * .85, color: n.kind === 'server' ? C.violet : '#ff8a9b', align: n.kind === 'server' ? 'left' : 'center' });
        if (n.school && n.kind === 'switch' && id !== 'pri2' && id !== 'dova') txt(ctx, n.school.toUpperCase(), x, y - 16 - fs - 4, { size: fs * 1.15, fam: DISPLAY, weight: 600, color: C.amber, align: 'center' });
        if (id === 'dova') txt(ctx, 'ADMIN', x, y - 16 - fs - 4, { size: fs, fam: MONO, weight: 600, color: C.violet, align: 'center' });
      });
      // HUD + legend
      txt(ctx, hud[0], 14, h - 30, { size: fs, color: C.text, weight: 600 });
      if (hud[1]) txt(ctx, hud[1], 14, h - 14, { size: fs * .9, color: '#ff8a9b' });
      const lx = w - 14; [['fiber optic · 1 Gbps', C.red], ['copper UTP · 100 Mbps to PCs', 'rgba(255,255,255,.6)'], ['admin network', C.violet]].forEach(([s, c], i) => {
        txt(ctx, s, lx, 16 + i * (fs + 6), { size: fs * .9, color: C.muted, align: 'right' }); ctx.fillStyle = c; ctx.fillRect(lx - ctx.measureText(s).width - 22, 13 + i * (fs + 6), 14, 3); });
    }
  };
};

/* ───────────────────────── 6 · TapKey NFC ───────────────────────── */
ANIM.nfc = st => {
  const { ctx } = st; let T = 0, loop = 0, uid = '';
  const newUid = () => Array.from({ length: 7 }, (_, i) => (i ? rint(0, 255) : 4).toString(16).padStart(2, '0').toUpperCase()).join(':');
  uid = newUid();
  return {
    resize() {},
    frame(dt) {
      const { w, h } = st; ctx.clearRect(0, 0, w, h); T += dt; if (T > 8) { T = 0; loop++; uid = newUid(); }
      const ios = loop % 2 === 0;
      const ph = Math.min(h * .86, 300), pw = ph * .5, px = w * .66, py = h / 2;
      // phone
      rr(ctx, px - pw / 2, py - ph / 2, pw, ph, 22); ctx.fillStyle = '#0d0d18'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1.5; ctx.stroke();
      rr(ctx, px - pw / 2 + 7, py - ph / 2 + 7, pw - 14, ph - 14, 16); ctx.fillStyle = '#05050b'; ctx.fill();
      rr(ctx, px - 22, py - ph / 2 + 12, 44, 8, 4); ctx.fillStyle = '#000'; ctx.fill();
      // card
      const inT = ease(clamp(T / 1.5, 0, 1)), outT = ease(clamp((T - 6.3) / 1.3, 0, 1));
      const cwid = Math.min(w * .34, 170), chgt = cwid * .63;
      const cx = lerp(-cwid, px - pw / 2 - cwid * .45, inT) - outT * (w * .5), cy = py - ph * .2 + Math.sin(T * 2) * 3;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(-.12 + inT * .1);
      rr(ctx, -cwid / 2, -chgt / 2, cwid, chgt, 12);
      const g = ctx.createLinearGradient(-cwid / 2, 0, cwid / 2, 0); g.addColorStop(0, '#2a1a00'); g.addColorStop(1, '#3d2a05'); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = rgba(C.amber, .8); ctx.lineWidth = 1.2; ctx.stroke();
      rr(ctx, -cwid / 2 + 14, -10, 24, 18, 3); ctx.fillStyle = rgba(C.amber, .8); ctx.fill();
      for (let k = 1; k <= 3; k++) { ctx.strokeStyle = rgba(C.amber, .8); ctx.beginPath(); ctx.arc(cwid / 2 - 26, 0, k * 6, -Math.PI / 4, Math.PI / 4); ctx.stroke(); }
      txt(ctx, 'NFC TAG', -cwid / 2 + 14, chgt / 2 - 14, { size: 9, color: rgba(C.amber, .9), weight: 600 });
      ctx.restore();
      // field
      if (T > 1.3 && T < 6.3) for (let k = 0; k < 4; k++) { const r = ((T * 60 + k * 22) % 88); ctx.strokeStyle = rgba(C.cyan, .5 * (1 - r / 88)); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(px - pw / 2, cy, r + 6, Math.PI * .6, Math.PI * 1.4); ctx.stroke(); }
      // screen content
      const sx = px - pw / 2 + 18, sy = py - ph / 2 + 44, lh = Math.max(15, ph * .07);
      txt(ctx, ios ? 'iOS · Core NFC' : 'Android · NfcAdapter', sx, sy, { size: 9.5, color: C.dim });
      const rows = [
        ['TAG FOUND', C.lime, 2.6], ['tech  ' + (ios ? 'ISO7816 · MIFARE' : 'NfcA · IsoDep'), C.text, 3.1], ['uid   ' + uid.slice(0, 14) + '…', C.text, 3.6],
        ['ndef  URI record', C.text, 4.1], ['→ vault · local', C.amber, 4.7]
      ];
      if (T < 2.6 && T > .8) txt(ctx, T < 1.4 ? 'Hold near reader…' : 'Reading…', sx, sy + lh * 1.5, { size: 10, color: C.cyan });
      rows.forEach(([s, c, at], i) => { if (T > at && T < 7) { const n = Math.min(s.length, Math.floor((T - at) * 40)); txt(ctx, s.slice(0, n), sx, sy + lh * (1.5 + i), { size: Math.max(9, pw * .062), color: c, weight: i === 0 ? 600 : 400 }); } });
      if (T > 4.9 && T < 7) { const lx = px, ly = py + ph * .24; ctx.strokeStyle = C.amber; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(lx, ly - 8, 9, Math.PI, 0); ctx.stroke(); rr(ctx, lx - 13, ly - 8, 26, 20, 4); ctx.fillStyle = C.amber; ctx.fill(); }
      txt(ctx, 'sample UID', 14, h - 14, { size: 9, color: C.dim });
      txt(ctx, 'cloning third-party cards ✗', w - 14, h - 14, { size: 9, color: C.red, align: 'right' });
    }
  };
};

/* ───────────────────────── 7 · Wi-Fi nearest neighbour ───────────────────────── */
ANIM.signals = st => {
  const { ctx } = st; let APs = [], FP = [], meas = [-50, -60, -70], mt = 0;
  const rssi = (d) => -38 - 22 * Math.log10(Math.max(d, 8) / 8);
  return {
    resize(w, h) {
      APs = [[w * .1, h * .16], [w * .9, h * .22], [w * .52, h * .9]];
      FP = []; const cols = 8, rows = 5;
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const x = w * (.1 + .8 * i / (cols - 1)), y = h * (.14 + .72 * j / (rows - 1)); FP.push({ x, y, s: APs.map(a => rssi(Math.hypot(a[0] - x, a[1] - y))), id: i * rows + j + 1 }); }
    },
    frame(dt, t) {
      const { w, h } = st; ctx.clearRect(0, 0, w, h);
      // floor plan
      ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.lineWidth = 1.2;
      ctx.strokeRect(w * .04, h * .06, w * .92, h * .88);
      [[.36, .06, .36, .46], [.64, .54, .64, .94], [.04, .5, .5, .5], [.6, .44, .96, .44]].forEach(([a, b, c, d]) => line(ctx, [[w * a, h * b], [w * c, h * d]], 'rgba(255,255,255,.1)', 1.2));
      APs.forEach(([x, y], i) => {
        for (let k = 0; k < 3; k++) { const r = ((t * 40 + k * 40) % 120); ctx.strokeStyle = rgba(C.cyan, .35 * (1 - r / 120)); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke(); }
        dot(ctx, x, y, 5, C.cyan, 12); txt(ctx, `AP${i + 1}`, x, y - 14, { size: 9.5, color: C.cyan, align: 'center', weight: 600 });
      });
      const px = w * .5 + w * .33 * Math.sin(t * .35), py = h * .5 + h * .3 * Math.sin(t * .51 + 1);
      mt -= dt; if (mt <= 0) { mt = .45; meas = APs.map(a => Math.round(rssi(Math.hypot(a[0] - px, a[1] - py)) + rnd(-2.5, 2.5))); }
      let best = null, bd = 1e9; FP.forEach(f => { const d = Math.hypot(f.s[0] - meas[0], f.s[1] - meas[1], f.s[2] - meas[2]); if (d < bd) { bd = d; best = f; } });
      FP.forEach(f => dot(ctx, f.x, f.y, f === best ? 4 : 2.2, f === best ? C.lime : 'rgba(255,255,255,.3)', f === best ? 14 : 0));
      if (best) { line(ctx, [[px, py], [best.x, best.y]], C.lime, 1.2, [3, 4]); ctx.strokeStyle = C.lime; ctx.beginPath(); ctx.arc(best.x, best.y, 10 + Math.sin(t * 6) * 2, 0, TAU); ctx.stroke(); }
      APs.forEach(a => line(ctx, [a, [px, py]], 'rgba(0,229,255,.12)', 1));
      rr(ctx, px - 6, py - 10, 12, 20, 3); ctx.fillStyle = C.magenta; glow(ctx, C.magenta, 14); ctx.fill(); noGlow(ctx);
      const hx = 14, hy = 20;
      rr(ctx, hx - 6, hy - 12, 220, 50, 8); ctx.fillStyle = 'rgba(6,6,11,.8)'; ctx.fill();
      txt(ctx, `RSSI  ${meas.map(v => v + '').join('  ')} dBm`, hx, hy, { size: 10, color: C.text, weight: 600 });
      if (best) txt(ctx, `nearest fingerprint #${best.id} · error ${(Math.hypot(best.x - px, best.y - py) / (w / 12)).toFixed(1)} m`, hx, hy + 18, { size: 9.5, color: C.lime });
    }
  };
};

/* ───────────────────────── 8 · The Motion Hub (iPhone mock-up) ───────────────────────── */
ANIM.motion = st => {
  const { ctx } = st; let idx = 0, scrollT = 0, hearts = [], liked = false, likes = 1200 + rint(0, 800);
  const PAL = [[C.magenta, C.violet], [C.cyan, C.blue], [C.amber, C.red], [C.lime, C.cyan], [C.violet, C.magenta]];
  const users = ['@kaunas.moves', '@zahi.he', '@vilnius.crew', '@hiphop.lab', '@salsa.daily'];
  const tracks = ['original sound · kaunas.moves', 'Afro house mix', 'original sound · vilnius.crew', 'Boom bap 92 bpm', 'Salsa caliente'];
  function silhouette(x, y, s, t, ph, rim) {
    // y = feet line, s = body height
    const beat = t * 5.2 + ph, bounce = Math.abs(Math.sin(beat)) * s * .05;
    const hip = [x + Math.sin(beat * .5) * s * .07, y - s * .5 - bounce], neck = [hip[0] + Math.sin(beat * .5 + .6) * s * .05, hip[1] - s * .32];
    const seg = (p, a, l) => [p[0] + Math.sin(a) * l, p[1] + Math.cos(a) * l];
    const limb = (from, a1, l1, a2, l2) => { const j = seg(from, a1, l1), e = seg(j, a2, l2); ctx.beginPath(); ctx.moveTo(from[0], from[1]); ctx.lineTo(j[0], j[1]); ctx.lineTo(e[0], e[1]); ctx.stroke(); };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#08080e'; ctx.fillStyle = '#08080e'; glow(ctx, rim, 14);
    ctx.lineWidth = s * .075;
    limb(hip, .25 + Math.sin(beat) * .35, s * .26, .05 + Math.max(0, Math.sin(beat)) * .6, s * .26);
    limb(hip, -.25 + Math.sin(beat + Math.PI) * .35, s * .26, -.05 - Math.max(0, Math.sin(beat + Math.PI)) * .6, s * .26);
    ctx.lineWidth = s * .12; ctx.beginPath(); ctx.moveTo(hip[0], hip[1]); ctx.lineTo(neck[0], neck[1]); ctx.stroke();
    ctx.lineWidth = s * .06;
    limb(neck, 2.2 + Math.sin(beat) * .9, s * .2, 2.6 + Math.sin(beat + 1) * 1.1, s * .19);
    limb(neck, -2.2 + Math.sin(beat + Math.PI) * .9, s * .2, -2.6 + Math.sin(beat + Math.PI + 1) * 1.1, s * .19);
    ctx.beginPath(); ctx.arc(neck[0] + Math.sin(beat) * s * .02, neck[1] - s * .11, s * .085, 0, TAU); ctx.fill();
    noGlow(ctx);
  }
  function heart(x, y, s, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y + s * .45); ctx.bezierCurveTo(x - s, y - s * .1, x - s * .6, y - s, x, y - s * .45); ctx.bezierCurveTo(x + s * .6, y - s, x + s, y - s * .1, x, y + s * .45); ctx.fill(); }
  function card(k, x, y, w, h, t) {
    const [c1, c2] = PAL[k % PAL.length];
    ctx.fillStyle = '#06060b'; ctx.fillRect(x, y, w, h);
    const g = ctx.createRadialGradient(x + w * .5, y + h * .32, 0, x + w * .5, y + h * .32, h * .7); g.addColorStop(0, rgba(c1, .95)); g.addColorStop(.45, rgba(c2, .45)); g.addColorStop(1, 'rgba(6,6,11,1)');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.globalCompositeOperation = 'lighter';
    for (let b = 0; b < 2; b++) { const sw = Math.sin(t * .8 + b * 2 + k) * w * .12, bx = x + w * (b ? .78 : .22); ctx.beginPath(); ctx.moveTo(bx - 6, y); ctx.lineTo(bx + 6, y); ctx.lineTo(bx + sw + w * .22, y + h * .78); ctx.lineTo(bx + sw - w * .22, y + h * .78); ctx.closePath(); ctx.fillStyle = rgba('#ffffff', .07); ctx.fill(); }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = rgba(c1, .25); ctx.beginPath(); ctx.ellipse(x + w * .5, y + h * .73, w * .3, h * .025, 0, 0, TAU); ctx.fill();
    silhouette(x + w * .5, y + h * .73, h * .4, t, k * 1.7, c1);
    return [c1, c2];
  }
  return {
    resize() {},
    frame(dt, t) {
      const { w, h } = st; ctx.clearRect(0, 0, w, h); scrollT += dt;
      if (scrollT > 3.6) { scrollT = 0; idx++; liked = false; likes = 900 + rint(0, 3000); }
      if (!liked && scrollT > 1.6) { liked = true; likes++; for (let k = 0; k < 7; k++) hearts.push({ x: 0, y: 0, vx: rnd(-22, 22), vy: rnd(-95, -50), life: 1, s: rnd(.6, 1.2) }); }
      const ph = Math.min(h * .93, 520), pw = ph * .49, px = w / 2, py = h / 2, R = pw * .17;
      if (w > 560) [['Provider state', -1, .25], ['video_player', 1, .3], ['image_picker', -1, .64], ['13+ sign-up check', 1, .7]].forEach(([s, side, yy], i) =>
        pill(ctx, s, px + side * (pw / 2 + 80) + Math.sin(t + i) * 4, h * yy + Math.sin(t * .8 + i) * 6, [C.magenta, C.cyan, C.amber, C.lime][i], 10));
      // iPhone body: side buttons, titanium frame, black bezel
      ctx.fillStyle = '#3a3a44';
      [[-1, .2, .045], [-1, .28, .08], [-1, .38, .08]].forEach(([s, yy, hh]) => { rr(ctx, px - pw / 2 - 3, py - ph / 2 + ph * yy, 4, ph * hh, 2); ctx.fill(); });
      rr(ctx, px + pw / 2 - 1, py - ph / 2 + ph * .3, 4, ph * .12, 2); ctx.fill();
      const fg = ctx.createLinearGradient(px - pw / 2, 0, px + pw / 2, 0); fg.addColorStop(0, '#5a5a66'); fg.addColorStop(.5, '#26262e'); fg.addColorStop(1, '#4e4e5a');
      rr(ctx, px - pw / 2, py - ph / 2, pw, ph, R); ctx.fillStyle = fg; ctx.fill();
      rr(ctx, px - pw / 2 + 3, py - ph / 2 + 3, pw - 6, ph - 6, R - 3); ctx.fillStyle = '#000'; ctx.fill();
      const bez = pw * .045, sx = px - pw / 2 + bez, sy = py - ph / 2 + bez, sw = pw - bez * 2, sh = ph - bez * 2;
      ctx.save(); rr(ctx, sx, sy, sw, sh, R - bez); ctx.clip();
      const off = ease(clamp((scrollT - 3.2) / .4, 0, 1)), tabH = sh * .105, vidH = sh - tabH;
      let cols = PAL[0];
      for (let k = 0; k < 2; k++) { const c = card(idx + k, sx, sy + (k - off) * vidH, sw, vidH, t); if (k === 0) cols = c; }
      // top tabs
      const ty = sy + sh * .075;
      txt(ctx, 'Following', px - sw * .14, ty, { size: sw * .042, color: 'rgba(255,255,255,.6)', align: 'center', fam: SANS, weight: 500 });
      txt(ctx, 'For You', px + sw * .14, ty, { size: sw * .046, color: '#fff', align: 'center', fam: SANS, weight: 700 });
      ctx.fillStyle = '#fff'; ctx.fillRect(px + sw * .14 - 10, ty + sw * .035, 20, 2);
      // right rail
      const rx = sx + sw - sw * .1, ry = sy + vidH * .42, gap = vidH * .095;
      dot(ctx, rx, ry, sw * .06, cols[0]); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(rx, ry, sw * .06, 0, TAU); ctx.stroke();
      dot(ctx, rx, ry + sw * .06, sw * .022, C.red); txt(ctx, '+', rx, ry + sw * .06, { size: sw * .035, color: '#fff', align: 'center', weight: 700 });
      const hs = liked ? 1 + Math.max(0, .45 - (scrollT - 1.6)) : 1;
      heart(rx, ry + gap, sw * .05 * hs, liked ? C.red : '#fff');
      txt(ctx, (likes / 1000).toFixed(1) + 'k', rx, ry + gap + sw * .055, { size: sw * .032, color: '#fff', align: 'center', fam: SANS, weight: 600 });
      rr(ctx, rx - sw * .045, ry + gap * 2 - sw * .035, sw * .09, sw * .065, sw * .025); ctx.fillStyle = '#fff'; ctx.fill();
      txt(ctx, '348', rx, ry + gap * 2 + sw * .055, { size: sw * .032, color: '#fff', align: 'center', fam: SANS, weight: 600 });
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(rx - sw * .04, ry + gap * 3 + sw * .02); ctx.lineTo(rx + sw * .045, ry + gap * 3 - sw * .015); ctx.lineTo(rx - sw * .01, ry + gap * 3 - sw * .05); ctx.closePath(); ctx.fill();
      txt(ctx, 'Share', rx, ry + gap * 3 + sw * .055, { size: sw * .032, color: '#fff', align: 'center', fam: SANS, weight: 600 });
      const dx = rx, dyy = sy + vidH * .9, dr = sw * .055;
      ctx.save(); ctx.translate(dx, dyy); ctx.rotate(t * 1.6); dot(ctx, 0, 0, dr, '#16161e'); ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1;
      for (let k = 1; k < 3; k++) { ctx.beginPath(); ctx.arc(0, 0, dr * k / 3, 0, Math.PI * 1.2); ctx.stroke(); } dot(ctx, 0, 0, dr * .4, cols[0]); ctx.restore();
      hearts = hearts.filter(q => { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt * .9; ctx.globalAlpha = Math.max(0, q.life); heart(rx + q.x, ry + gap + q.y, 7 * q.s, C.red); ctx.globalAlpha = 1; return q.life > 0; });
      // caption + music marquee
      const cx0 = sx + sw * .05, cy0 = sy + vidH * .8;
      txt(ctx, ['@kaunas.moves', '@zahi.he', '@vilnius.crew', '@hiphop.lab', '@salsa.daily'][idx % 5], cx0, cy0, { size: sw * .046, color: '#fff', fam: SANS, weight: 700 });
      txt(ctx, 'new choreo 🔥 #dance #flutter', cx0, cy0 + sw * .065, { size: sw * .038, color: 'rgba(255,255,255,.9)', fam: SANS });
      ctx.save(); ctx.beginPath(); ctx.rect(cx0, cy0 + sw * .1, sw * .62, sw * .06); ctx.clip();
      const mq = '♪ ' + tracks[idx % 5] + '     ♪ ' + tracks[idx % 5]; txt(ctx, mq, cx0 - ((t * 30) % (sw * .7)), cy0 + sw * .13, { size: sw * .036, color: '#fff', fam: SANS }); ctx.restore();
      // playback progress + tab bar (Home · Upload · Profile)
      ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(sx, sy + vidH - 2, sw, 2); ctx.fillStyle = '#fff'; ctx.fillRect(sx, sy + vidH - 2, sw * (scrollT / 3.6), 2);
      ctx.fillStyle = '#000'; ctx.fillRect(sx, sy + vidH, sw, tabH);
      const tyb = sy + vidH + tabH * .34;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; const hx = sx + sw * .2;
      ctx.beginPath(); ctx.moveTo(hx - 7, tyb + 6); ctx.lineTo(hx - 7, tyb - 1); ctx.lineTo(hx, tyb - 7); ctx.lineTo(hx + 7, tyb - 1); ctx.lineTo(hx + 7, tyb + 6); ctx.closePath(); ctx.stroke();
      txt(ctx, 'Home', hx, tyb + 15, { size: sw * .03, color: '#fff', align: 'center', fam: SANS, weight: 600 });
      const ux = px; rr(ctx, ux - 15, tyb - 9, 30, 19, 6); ctx.fillStyle = C.cyan; ctx.fill(); rr(ctx, ux - 13, tyb - 9, 30, 19, 6); ctx.fillStyle = C.red; ctx.fill(); rr(ctx, ux - 14, tyb - 9, 28, 19, 6); ctx.fillStyle = '#fff'; ctx.fill();
      txt(ctx, '+', ux, tyb + .5, { size: 15, color: '#000', align: 'center', weight: 700, fam: SANS });
      const prx = sx + sw * .8; ctx.beginPath(); ctx.arc(prx, tyb - 3, 4, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(prx, tyb + 9, 8, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      txt(ctx, 'Profile', prx, tyb + 15, { size: sw * .03, color: 'rgba(255,255,255,.7)', align: 'center', fam: SANS, weight: 600 });
      ctx.restore();
      // Dynamic Island, status bar, home indicator
      rr(ctx, px - sw * .17, sy + sh * .016, sw * .34, sh * .042, sh * .021); ctx.fillStyle = '#000'; ctx.fill();
      const sby = sy + sh * .037;
      txt(ctx, '9:41', sx + sw * .14, sby, { size: sw * .045, color: '#fff', align: 'center', fam: SANS, weight: 700 });
      const bx = sx + sw * .86; for (let k = 0; k < 4; k++) { ctx.fillStyle = '#fff'; ctx.fillRect(bx - 34 + k * 4, sby + 4 - (k + 1) * 2.2, 3, (k + 1) * 2.2); }
      rr(ctx, bx - 4, sby - 5, 20, 10, 3); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1; ctx.stroke(); rr(ctx, bx - 2.5, sby - 3.5, 14, 7, 1.5); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.fillRect(bx + 16.5, sby - 2, 1.5, 4);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4; for (let k = 1; k <= 2; k++) { ctx.beginPath(); ctx.arc(bx - 11, sby + 4, k * 3.4, -Math.PI * .75, -Math.PI * .25); ctx.stroke(); }
      rr(ctx, px - sw * .17, sy + sh - 7, sw * .34, 4, 2); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fill();
    }
  };
};

/* ───────────────────────── 9 · hotel management ───────────────────────── */
ANIM.hotel = st => {
  const { ctx } = st; const FL = 5, RM = 6; let rooms = [], et = 0, flyers = [], queries = [], ev = '';
  const init = () => { rooms = Array.from({ length: FL * RM }, () => (Math.random() < .35 ? 2 : 0)); };
  init();
  return {
    resize() {},
    frame(dt, t) {
      const { w, h } = st; ctx.clearRect(0, 0, w, h);
      const narrow = w < 520, bx = w * .06, bw = narrow ? w * .56 : w * .48, by = h * .14, bh = h * .74;
      const win = (i) => { const f = (i / RM) | 0, r = i % RM, ww = bw / RM; return [bx + ww * (r + .5), by + 34 + (bh - 70) * (f + .5) / FL]; };
      const rx = narrow ? w * .78 : w * .64;
      const roles = { Customer: [rx, h * .18], Employee: [rx, h * .42], Admin: [rx, h * .66] };
      const db = [narrow ? w * .78 : w * .88, narrow ? h * .86 : h * .54], mail = [w * .9, h * .14];
      et -= dt;
      if (et <= 0) {
        et = 1.05; const free = rooms.map((s, i) => (s === 0 ? i : -1)).filter(i => i >= 0), res = rooms.map((s, i) => (s === 1 ? i : -1)).filter(i => i >= 0), occ = rooms.map((s, i) => (s === 2 ? i : -1)).filter(i => i >= 0);
        const r = Math.random();
        if (r < .38 && free.length) { const i = free[rint(0, free.length - 1)]; flyers.push({ from: roles.Customer, to: win(i), d: 0, c: C.cyan, done: () => (rooms[i] = 1) }); ev = 'customer · reserve room ' + (101 + i); queries.push({ s: 'INSERT INTO reservations', a: 1, c: C.cyan }); }
        else if (r < .66 && res.length) { const i = res[rint(0, res.length - 1)]; flyers.push({ from: roles.Employee, to: win(i), d: 0, c: C.amber, done: () => (rooms[i] = 2) }); ev = 'employee · check-in room ' + (101 + i); queries.push({ s: 'UPDATE rooms SET status', a: 1, c: C.amber }); }
        else if (r < .92 && occ.length) { const i = occ[rint(0, occ.length - 1)]; rooms[i] = 0; flyers.push({ from: win(i), to: mail, d: 0, c: C.lime, env: true, done: () => {} }); ev = 'check-out room ' + (101 + i) + ' · bill emailed'; queries.push({ s: 'INSERT INTO bills', a: 1, c: C.lime }); }
        else { ev = 'admin · monthly report'; queries.push({ s: 'SELECT … GROUP BY month', a: 1, c: C.violet }); }
        if (queries.length > 4) queries.shift();
      }
      // building
      rr(ctx, bx, by, bw, bh, 6); ctx.fillStyle = 'rgba(255,255,255,.03)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.stroke();
      txt(ctx, 'HOTEL', bx + bw / 2, by + 16, { size: 12, fam: DISPLAY, weight: 800, color: C.amber, align: 'center' });
      rooms.forEach((s, i) => {
        const [x, y] = win(i), ww = bw / RM * .52, wh = (bh - 70) / FL * .5;
        rr(ctx, x - ww / 2, y - wh / 2, ww, wh, 2);
        ctx.fillStyle = s === 2 ? rgba(C.amber, .9) : s === 1 ? rgba(C.cyan, .45) : 'rgba(255,255,255,.05)';
        if (s === 2) glow(ctx, C.amber, 12); ctx.fill(); noGlow(ctx);
      });
      rr(ctx, bx + bw / 2 - 14, by + bh - 30, 28, 30, 3); ctx.fillStyle = rgba(C.amber, .25); ctx.fill();
      // roles
      Object.entries(roles).forEach(([n, [x, y]], i) => { const c = [C.cyan, C.amber, C.violet][i]; dot(ctx, x, y - 6, 7, c, 10); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y + 12, 11, Math.PI, 0); ctx.fill(); txt(ctx, n, x, y + 26, { size: 10, color: C.text, align: 'center', weight: 600 }); });
      // mail + db
      rr(ctx, mail[0] - 16, mail[1] - 11, 32, 22, 3); ctx.strokeStyle = C.lime; ctx.lineWidth = 1.4; ctx.stroke(); line(ctx, [[mail[0] - 16, mail[1] - 11], [mail[0], mail[1] + 2], [mail[0] + 16, mail[1] - 11]], C.lime, 1.4);
      txt(ctx, 'PHPMailer', mail[0], mail[1] + 22, { size: 9, color: C.lime, align: 'center' });
      ctx.fillStyle = rgba(C.blue, .25); ctx.strokeStyle = C.blue; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(db[0], db[1] - 12, 20, 6, 0, 0, TAU); ctx.fill(); ctx.stroke(); ctx.fillRect(db[0] - 20, db[1] - 12, 40, 18); ctx.beginPath(); ctx.ellipse(db[0], db[1] + 6, 20, 6, 0, 0, Math.PI); ctx.stroke();
      line(ctx, [[db[0] - 20, db[1] - 12], [db[0] - 20, db[1] + 6]], C.blue, 1.2); line(ctx, [[db[0] + 20, db[1] - 12], [db[0] + 20, db[1] + 6]], C.blue, 1.2);
      txt(ctx, 'MySQL', db[0], db[1] - 2, { size: 9, color: '#fff', align: 'center', weight: 600 });
      if (!narrow) queries.forEach((q, i) => { q.a = Math.max(.25, q.a - dt * .3); txt(ctx, q.s, w - 12, h * .7 + (queries.length - 1 - i) * 14, { size: 9, color: rgba(q.c, q.a), align: 'right' }); });
      flyers = flyers.filter(f => {
        f.d += dt * 1.4; const p = ease(clamp(f.d, 0, 1)), x = lerp(f.from[0], f.to[0], p), y = lerp(f.from[1], f.to[1], p) - Math.sin(p * Math.PI) * 30;
        if (f.env) { rr(ctx, x - 8, y - 5, 16, 10, 2); ctx.fillStyle = C.lime; ctx.fill(); } else dot(ctx, x, y, 4, f.c, 12);
        if (f.d >= 1) { f.done(); return false; } return true;
      });
      txt(ctx, ev, bx, h - 10, { size: 10, color: C.text });
    }
  };
};

/* ───────────────────────── 10 · sports shop ───────────────────────── */
ANIM.shop = st => {
  const { ctx } = st; let flying = [], cart = 0, orders = [], it = 0, ono = 1024, hashT = 0, hashStr = '';
  const STAT = [['Pending', C.amber], ['Processing', C.cyan], ['Shipped', C.violet], ['Delivered', C.lime]];
  const glyph = (k, x, y, s) => {
    ctx.strokeStyle = C.lime; ctx.fillStyle = rgba(C.lime, .15); ctx.lineWidth = 1.6;
    if (k === 0) { ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - s, y); ctx.quadraticCurveTo(x, y - s * .7, x + s, y); ctx.stroke(); }
    else if (k === 1) { ctx.beginPath(); ctx.ellipse(x, y - s * .3, s * .6, s * .8, 0, 0, TAU); ctx.fill(); ctx.stroke(); line(ctx, [[x, y + s * .5], [x, y + s * 1.2]], C.lime, 2); }
    else if (k === 2) { ctx.beginPath(); ctx.moveTo(x - s, y + s * .4); ctx.lineTo(x - s * .5, y - s * .6); ctx.lineTo(x, y - s * .2); ctx.lineTo(x + s, y + s * .1); ctx.lineTo(x + s, y + s * .5); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    else if (k === 3) { line(ctx, [[x - s, y], [x + s, y]], C.lime, 2.5); ctx.fillRect(x - s * 1.1, y - s * .5, s * .35, s); ctx.strokeRect(x - s * 1.1, y - s * .5, s * .35, s); ctx.fillRect(x + s * .75, y - s * .5, s * .35, s); ctx.strokeRect(x + s * .75, y - s * .5, s * .35, s); }
    else { rr(ctx, x - s * .4, y - s, s * .8, s * 1.9, 4); ctx.fill(); ctx.stroke(); }
  };
  return {
    resize() {},
    frame(dt, t) {
      const { w, h } = st; ctx.clearRect(0, 0, w, h);
      const narrow = w < 520;
      const cell = clamp(Math.min(w * .085, h * .16), 40, 70);
      const shelf = (k) => [w * .06 + cell * .5 + (k % 3) * cell * 1.25, h * .16 + cell * .5 + ((k / 3) | 0) * cell * 1.25], cartP = [w * .06 + cell * 4.6, h * .16 + cell * 1.1];
      const ox = w * (narrow ? .64 : .7);
      it -= dt;
      if (it <= 0) {
        if (cart < 3) { const k = rint(0, 4); flying.push({ k, from: shelf(k), d: 0 }); it = .8; }
        else { orders.unshift({ no: ono++, s: 0, t: 0 }); if (orders.length > 4) orders.pop(); cart = 0; it = 1.2; }
      }
      // shelf
      txt(ctx, 'products', w * .06, h * .07, { size: 10, color: C.text, weight: 600 });
      for (let k = 0; k < 6; k++) { const [x, y] = shelf(k); rr(ctx, x - cell / 2, y - cell / 2, cell, cell, 10); ctx.fillStyle = 'rgba(255,255,255,.03)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.stroke(); glyph(k % 5, x, y, cell * .24); }
      // cart
      ctx.strokeStyle = C.cyan; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cartP[0] - 30, cartP[1] - 18); ctx.lineTo(cartP[0] - 22, cartP[1] - 18); ctx.lineTo(cartP[0] - 14, cartP[1] + 10); ctx.lineTo(cartP[0] + 20, cartP[1] + 10); ctx.lineTo(cartP[0] + 26, cartP[1] - 10); ctx.lineTo(cartP[0] - 18, cartP[1] - 10); ctx.stroke();
      dot(ctx, cartP[0] - 10, cartP[1] + 17, 3, C.cyan); dot(ctx, cartP[0] + 16, cartP[1] + 17, 3, C.cyan);
      txt(ctx, `cart · ${cart} item${cart === 1 ? '' : 's'}`, cartP[0], cartP[1] + 34, { size: 10, color: C.cyan, align: 'center' });
      flying = flying.filter(f => { f.d += dt * 1.6; const p = ease(clamp(f.d, 0, 1)); glyph(f.k, lerp(f.from[0], cartP[0], p), lerp(f.from[1], cartP[1] - 6, p) - Math.sin(p * Math.PI) * 40, cell * .22 * (1 - p * .4)); if (f.d >= 1) { cart++; return false; } return true; });
      // orders
      txt(ctx, 'orders', ox, h * .07, { size: 10, color: C.text, weight: 600 });
      orders.forEach((o, i) => {
        o.t += dt; if (o.t > 1.3 && o.s < 3) { o.s++; o.t = 0; }
        const y = h * .12 + i * (narrow ? 34 : 40), [sname, sc] = STAT[o.s];
        rr(ctx, ox, y, w * (narrow ? .33 : .26), narrow ? 28 : 32, 7); ctx.fillStyle = 'rgba(255,255,255,.04)'; ctx.fill(); ctx.strokeStyle = rgba(sc, .6); ctx.stroke();
        txt(ctx, `#${o.no}`, ox + 10, y + (narrow ? 14 : 16), { size: 10, color: C.text, weight: 600 });
        txt(ctx, sname, ox + w * (narrow ? .33 : .26) - 10, y + (narrow ? 14 : 16), { size: 9.5, color: sc, align: 'right' });
      });
      // auth strip
      hashT += dt; if (hashT > 4) hashT = 0;
      const ay = h * .82;
      rr(ctx, w * .06, ay - 14, w * .2, 28, 6); ctx.strokeStyle = 'rgba(255,255,255,.2)'; ctx.stroke(); txt(ctx, '••••••••', w * .08, ay, { size: 12, color: C.text });
      line(ctx, [[w * .28, ay], [w * .36, ay]], C.dim, 1.2); txt(ctx, 'password_hash()', w * .32, ay - 16, { size: 9, color: C.dim, align: 'center' });
      const chars = './ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
      if (hashT < 1.2 || !hashStr) hashStr = '$2y$10$' + Array.from({ length: 16 }, () => chars[rint(0, chars.length - 1)]).join('') + '…';
      txt(ctx, hashStr, w * .38, ay, { size: 10, color: hashT < 1.2 ? C.amber : C.lime });
      if (hashT > 1.4) txt(ctx, 'password_verify() ✓', w * .38, ay + 18, { size: 9.5, color: C.lime });
    }
  };
};

/* ───────────────────────── page chrome ───────────────────────── */
document.querySelectorAll('canvas[data-anim]').forEach(mount);

document.querySelectorAll('.tabs').forEach(tl => {
  const target = tl.dataset.for, btns = [...tl.querySelectorAll('button[data-tab]')];
  const select = b => { btns.forEach(x => { x.setAttribute('aria-selected', String(x === b)); x.tabIndex = x === b ? 0 : -1; }); const a = live[target]; if (a && a.setMode) { a.setMode(b.dataset.tab); a.redraw && a.redraw(); } };
  btns.forEach((b, i) => { b.tabIndex = i ? -1 : 0; b.addEventListener('click', () => select(b)); });
  tl.addEventListener('keydown', e => {
    const i = btns.indexOf(document.activeElement); if (i < 0) return;
    const j = e.key === 'ArrowRight' ? (i + 1) % btns.length : e.key === 'ArrowLeft' ? (i - 1 + btns.length) % btns.length : -1;
    if (j >= 0) { e.preventDefault(); btns[j].focus(); select(btns[j]); }
  });
});

document.querySelectorAll('.typed').forEach(el => {
  const s = el.dataset.type; if (REDUCED) { el.textContent = s; return; }
  let i = 0; const tick = () => { el.textContent = s.slice(0, ++i); if (i < s.length) setTimeout(tick, 60 + Math.random() * 90); };
  setTimeout(tick, 700);
});

const bar = document.querySelector('.progress span');
const onScroll = () => { const d = document.documentElement, p = d.scrollTop / ((d.scrollHeight - d.clientHeight) || 1); if (bar) bar.style.setProperty('--p', p.toFixed(4)); };
addEventListener('scroll', onScroll, { passive: true }); onScroll();

if ('IntersectionObserver' in window && !REDUCED) {
  const rev = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); rev.unobserve(e.target); } }), { threshold: .12 });
  document.querySelectorAll('.project__text, .stage, .card, .index__list li').forEach(el => { el.classList.add('reveal'); rev.observe(el); });
}
})();
