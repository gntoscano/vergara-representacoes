/* Motor de animação: "Por que o céu é azul?"
 * Cada quadro é uma função pura do tempo t (segundos): frame(t).
 * A régua "largura da tela" (Wm) é a câmera: o tamanho da Terra, das ondas e
 * das moléculas sai dela, então o zoom é fisicamente coerente.
 */
(() => {
  const W = 1080, H = 1920, CX = 540, CY = 900;
  const TL = window.TIMELINE;
  const SC = TL.scenes;
  const S = {};
  SC.forEach((s, i) => { S[s.id] = s; s.i = i; });

  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');

  const FT = '"Baloo2", "DejaVu Sans", sans-serif';
  const FM = '"JBMono", "DejaVu Sans Mono", monospace';
  const YEL = '#FFD43B', BLUE = '#5BB6FF', RED = '#FF5A4E';

  /* ---------- utilidades ---------- */
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const ease = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const eOut = k => 1 - Math.pow(1 - clamp(k), 3);
  const prog = (t, a, b) => clamp((t - a) / (b - a));
  const TAU = Math.PI * 2;
  const L10 = Math.log10;
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  const norm = w => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
  /** instante em que a palavra é falada na cena */
  function wt(id, word, nth = 0) {
    let n = 0;
    for (const w of S[id].words) if (norm(w.w) === norm(word)) { if (n === nth) return w.t0; n++; }
    console.warn('palavra não encontrada', id, word);
    return S[id].audio;
  }

  // alfa global (transições) multiplicado em toda pintura
  let GA = 1;
  const A = a => { ctx.globalAlpha = clamp(GA * a); };
  function withT(cx, cy, s, a, fn) {
    if (a <= 0.001) return;
    const old = GA;
    ctx.save(); GA = old * a; A(1);
    ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy);
    fn();
    ctx.restore(); GA = old;
  }
  function shadow(on, blur = 14, col = 'rgba(0,0,0,.55)') {
    ctx.shadowColor = on ? col : 'transparent'; ctx.shadowBlur = on ? blur : 0; ctx.shadowOffsetY = on ? 4 : 0;
  }

  /* ---------- câmera / régua ---------- */
  let KF;
  function buildKF() {
    const s = S;
    KF = [
      [0, L10(2.64e7)],
      [s.s02.start, L10(2.40e7)],
      [s.s03.start, L10(2.30e7)],
      [s.s03.start + 1.6, L10(1.5e6)],
      [s.s04.start, L10(1.4e6)],
      [s.s04.start + 0.8, L10(0.12)],
      [s.s05.start, L10(0.10)],
      [s.s05.start + 0.9, L10(4e-6)],
      [s.s06.start + 0.25, L10(3.9e-6)],
      [s.s07.start + 0.35, L10(4.2e-9)],
      [s.s08.start, L10(3.6e-9)],
      [s.s08.start + 0.4, L10(2e-7)],
      [s.s10.start, L10(2e-7)],
      [s.s10.start + 1.0, L10(8)],
      [s.s12.start, L10(7.6)],
      [s.s12.start + 1.6, L10(2.1e7)],
      [s.s13.start, L10(2.05e7)],
      [TL.duration, L10(2.64e7)],
    ];
  }
  function logW(t) {
    if (t <= KF[0][0]) return KF[0][1];
    for (let i = 0; i < KF.length - 1; i++) {
      const [t0, v0] = KF[i], [t1, v1] = KF[i + 1];
      if (t <= t1) return lerp(v0, v1, ease(clamp((t - t0) / (t1 - t0))));
    }
    return KF[KF.length - 1][1];
  }
  const Wm = t => Math.pow(10, logW(t));        // largura da tela em metros
  const ppm = t => W / Wm(t);                    // pixels por metro
  const ppn = t => W / (Wm(t) * 1e9);            // pixels por nanômetro
  const R_TERRA = 6.371e6;

  const fmt = (x, d) => x.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: 0 });
  const sig = x => (x >= 100 ? fmt(Math.round(x), 0) : x >= 10 ? fmt(Math.round(x * 10) / 10, 1) : fmt(Math.round(x * 100) / 100, 2));
  function rulerText(m) {
    if (m >= 1e9) return [sig(m / 1e9), 'milhões de km'];
    if (m >= 1e3) return [sig(m / 1e3), 'km'];
    if (m >= 1) return [sig(m), 'm'];
    if (m >= 1e-2) return [sig(m * 100), 'cm'];
    if (m >= 1e-3) return [sig(m * 1e3), 'mm'];
    if (m >= 1e-6) return [sig(m * 1e6), 'µm'];
    return [sig(m * 1e9), 'nm'];
  }
  const HIDE_RULER = { s08: 1, s09: 1, s11: 1 };
  function rulerAlpha(t) {
    const i = sceneIndex(t), cur = SC[i];
    const tgt = HIDE_RULER[cur.id] ? 0 : 1;
    if (i === 0) return tgt;
    const prev = HIDE_RULER[SC[i - 1].id] ? 0 : 1;
    return lerp(prev, tgt, prog(t, cur.start, cur.start + 0.4));
  }
  function drawRuler(t, a) {
    if (a <= 0) return;
    ctx.save(); A(a); shadow(true, 8, 'rgba(0,0,0,.35)');
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = `400 24px ${FM}`;
    ctx.fillText('largura da tela', 48, 92);
    const [n, u] = rulerText(Wm(t));
    ctx.fillStyle = '#fff'; ctx.font = `700 44px ${FM}`; ctx.fillText(n, 48, 142);
    const nw = ctx.measureText(n).width;
    ctx.font = `400 26px ${FM}`; ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillText(' ' + u, 48 + nw, 142);
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(48, 166); ctx.lineTo(1032, 166);
    ctx.moveTo(48, 156); ctx.lineTo(48, 176); ctx.moveTo(1032, 156); ctx.lineTo(1032, 176);
    ctx.stroke(); ctx.restore();
  }

  /* ---------- fundo, linhas de velocidade ---------- */
  const STARS = (() => { const r = rng(7); return Array.from({ length: 180 }, () => ({ x: r() * W, y: r() * H, s: r() * 2 + 0.6, p: r() * TAU, a: r() * 0.55 + 0.15 })); })();
  function drawSpace(t) {
    const g = ctx.createRadialGradient(CX, 860, 60, CX, 960, 1300);
    g.addColorStop(0, '#1e2760'); g.addColorStop(0.55, '#141a44'); g.addColorStop(1, '#080b1d');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    for (const s of STARS) { A(s.a * (0.65 + 0.35 * Math.sin(t * 1.3 + s.p))); ctx.beginPath(); ctx.arc(s.x, s.y, s.s, 0, TAU); ctx.fill(); }
    A(1);
  }
  const STREAKS = (() => { const r = rng(3); return Array.from({ length: 90 }, () => ({ a: r() * TAU, o: r(), w: r() * 2 + 1 })); })();
  function drawStreaks(t) {
    const d = logW(t - 0.04) - logW(t + 0.04);
    const sp = Math.abs(d) / 0.08;
    const a = clamp((sp - 0.9) / 4);
    if (a <= 0) return;
    const dir = Math.sign(d);
    ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineCap = 'round';
    for (const s of STREAKS) {
      let f = (s.o + t * 1.7 * dir) % 1; if (f < 0) f += 1;
      const r0 = 90 + f * 1150, len = 30 + Math.min(sp, 12) * 22;
      A(a * 0.5 * Math.sin(f * Math.PI)); ctx.lineWidth = s.w;
      ctx.beginPath();
      ctx.moveTo(CX + Math.cos(s.a) * r0, CY + Math.sin(s.a) * r0);
      ctx.lineTo(CX + Math.cos(s.a) * (r0 + len), CY + Math.sin(s.a) * (r0 + len));
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------- texto ---------- */
  /** linha de palavras centralizada; cada palavra pode ter cor e instante de entrada */
  function richLine(words, cx, y, size, t, alpha = 1) {
    ctx.save();
    ctx.font = `800 ${size}px ${FT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const sp = size * 0.26;
    const ws = words.map(o => ctx.measureText(o.w).width);
    const tot = ws.reduce((a, b) => a + b, 0) + sp * (words.length - 1);
    let x = cx - tot / 2;
    words.forEach((o, i) => {
      let a = alpha, sc = 1;
      if (o.t != null) { const q = prog(t, o.t - 0.06, o.t + 0.16); a *= q; sc = 1 + 0.28 * (1 - eOut(q)); }
      if (a > 0.001) {
        ctx.save(); A(a); shadow(true);
        ctx.translate(x + ws[i] / 2, y); ctx.scale(sc, sc);
        if (o.c === 'rainbow') {
          const cols = ['#ff5a4e', '#ff9a3c', '#ffe14d', '#4ddc6a', '#3fa9ff', '#6f6bff', '#b06bff'];
          let lx = -ws[i] / 2, k = 0;
          for (const ch of o.w) { ctx.fillStyle = cols[k++ % cols.length]; ctx.fillText(ch, lx, 0); lx += ctx.measureText(ch).width; }
        } else { ctx.fillStyle = o.c || '#fff'; ctx.fillText(o.w, -ws[i] / 2, 0); }
        ctx.restore();
      }
      x += ws[i] + sp;
    });
    ctx.restore();
  }
  /** título de bloco: linhas de [texto, cor]; entra junto num instante */
  function title(lines, y, size, t, t0, alpha = 1, gap = 1.08) {
    lines.forEach((ln, k) => {
      const words = ln.map(([w, c]) => ({ w, c, t: t0 + k * 0.08 }));
      richLine(words, CX, y + k * size * gap, size, t, alpha);
    });
  }
  function label(str, x, y, a, { size = 28, color = '#fff', align = 'left', weight = 400, font = FM } = {}) {
    if (a <= 0.001) return;
    ctx.save(); A(a); shadow(true, 8, 'rgba(0,0,0,.6)');
    ctx.font = `${weight} ${size}px ${font}`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y); ctx.restore();
  }
  /** etiqueta com linha de chamada (estilo do vídeo de referência) */
  function callout(ax, ay, tx, ty, str, a, { color = '#fff', size = 27, side = null } = {}) {
    if (a <= 0.001) return;
    const right = side ? side === 'right' : tx >= ax, lx = tx + (right ? 16 : -16);
    const k = eOut(a);
    ctx.save(); A(a * 0.85); ctx.strokeStyle = color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(ax, ay);
    const mx = lerp(ax, tx, k), my = lerp(ay, ty, k);
    ctx.lineTo(mx, my); if (k > 0.98) ctx.lineTo(lx, ty); ctx.stroke();
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(ax, ay, 4, 0, TAU); ctx.fill();
    ctx.restore();
    label(str, lx + (right ? 8 : -8), ty, prog(a, 0.6, 1), { color, size, align: right ? 'left' : 'right' });
  }

  /* ---------- legendas palavra por palavra ---------- */
  const CHUNKS = [];
  function buildChunks() {
    SC.forEach(s => {
      let cur = [];
      const list = [];
      s.words.forEach(w => {
        cur.push(w);
        const txt = cur.map(x => x.w).join(' ');
        if (cur.length >= 3 || /[,.?!]$/.test(w.w) || txt.length > 17) { list.push(cur); cur = []; }
      });
      if (cur.length) list.push(cur);
      list.forEach((c, k) => {
        const start = c[0].t0 - 0.06;
        const fim = s.audio + s.audioDur + 0.3;
        CHUNKS.push({ words: c, start, end: k + 1 < list.length ? list[k + 1][0].t0 - 0.06 : fim });
      });
    });
    for (let i = 0; i < CHUNKS.length - 1; i++) CHUNKS[i].end = Math.min(CHUNKS[i].end, CHUNKS[i + 1].start);
  }
  function drawSubs(t) {
    const c = CHUNKS.find(c => t >= c.start && t < c.end);
    if (!c) return;
    let act = -1;
    c.words.forEach((w, i) => { if (t >= w.t0 - 0.03) act = i; });
    const size = 66, y = 1478;
    ctx.save();
    ctx.font = `800 ${size}px ${FT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const sp = 18;
    const ws = c.words.map(w => ctx.measureText(w.w).width);
    const tot = ws.reduce((a, b) => a + b, 0) + sp * (c.words.length - 1);
    const k = Math.min(1, 960 / tot);
    const pop = 1 + 0.07 * (1 - eOut(prog(t, c.start, c.start + 0.14)));
    ctx.translate(CX, y); ctx.scale(k * pop, k * pop);
    let x = -tot / 2;
    c.words.forEach((w, i) => {
      A(1); shadow(true, 16, 'rgba(0,0,0,.7)');
      ctx.fillStyle = i === act ? YEL : '#fff';
      ctx.fillText(w.w, x, 0);
      x += ws[i] + sp;
    });
    ctx.restore();
  }

  /* ---------- elementos ---------- */
  function blobPath(cx, cy, r, pts) {
    const P = pts.map(([x, y]) => [cx + x * r, cy + y * r]);
    const n = P.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    ctx.beginPath();
    const m0 = mid(P[n - 1], P[0]); ctx.moveTo(m0[0], m0[1]);
    for (let i = 0; i < n; i++) { const m = mid(P[i], P[(i + 1) % n]); ctx.quadraticCurveTo(P[i][0], P[i][1], m[0], m[1]); }
    ctx.closePath();
  }
  function makeBlobs(seed, defs, n, sx = 1.15, sy = 0.85, jit = 0.5) {
    const r = rng(seed);
    return defs.map(([u, v, s]) => ({ u, v, pts: Array.from({ length: n }, (_, i) => { const a = i / n * TAU; const rr = s * (0.7 + r() * jit); return [Math.cos(a) * rr * sx, Math.sin(a) * rr * sy]; }) }));
  }
  const CONT = makeBlobs(11, [[-0.55, -0.25, 0.42], [0.2, 0.25, 0.5], [0.85, -0.5, 0.3], [-0.15, 0.72, 0.26], [1.35, 0.3, 0.45], [-1.2, 0.05, 0.36], [0.55, -0.85, 0.2]], 14);
  const CLOUDS = makeBlobs(5, [[-0.9, -0.6, 0.16], [-0.1, -0.35, 0.12], [0.5, 0.05, 0.14], [1.1, 0.6, 0.12], [-0.6, 0.45, 0.1], [0.9, -0.2, 0.09], [1.45, -0.7, 0.13]], 10, 1.8, 0.55, 0.35);

  function drawEarth(cx, cy, r, t, o = {}) {
    const atmo = o.atmo ?? 1;
    const th = o.thick ?? Math.max(r * 0.0157, 7);
    ctx.save();
    // brilho e faixa da atmosfera
    const glowR = r + th + r * 0.07;
    const gl = ctx.createRadialGradient(cx, cy, r, cx, cy, glowR);
    gl.addColorStop(0, `rgba(110,185,255,${0.5 * atmo})`); gl.addColorStop(1, 'rgba(110,185,255,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(cx, cy, glowR, 0, TAU); ctx.fill();
    const gb = ctx.createRadialGradient(cx, cy, r, cx, cy, r + th);
    gb.addColorStop(0, `rgba(160,215,255,${0.95 * atmo})`); gb.addColorStop(0.55, `rgba(110,185,255,${0.55 * atmo})`); gb.addColorStop(1, 'rgba(90,170,255,0)');
    ctx.fillStyle = gb; ctx.beginPath(); ctx.arc(cx, cy, r + th, 0, TAU); ctx.fill();
    // oceano
    const go = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    go.addColorStop(0, '#5aaaf6'); go.addColorStop(1, '#2361c8');
    ctx.fillStyle = go; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
    ctx.clip();
    const rot = t * 0.035;
    const wrap = u => ((u % 3.2) + 3.2) % 3.2 - 1.6;
    ctx.fillStyle = '#5fd068';
    for (const c of CONT) { blobPath(cx + wrap(c.u - rot + 1.6) * r, cy + c.v * r, r, c.pts); ctx.fill(); }
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (const c of CLOUDS) { blobPath(cx + wrap(c.u - rot * 1.5 + 1.6) * r, cy + c.v * r, r, c.pts); ctx.fill(); }
    const gs = ctx.createRadialGradient(cx - r * 0.4, cy - r * 0.45, r * 0.2, cx, cy, r * 1.05);
    gs.addColorStop(0, 'rgba(255,255,255,0.10)'); gs.addColorStop(0.6, 'rgba(0,0,0,0)'); gs.addColorStop(1, 'rgba(5,10,40,0.45)');
    ctx.fillStyle = gs; ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    ctx.restore();
  }
  function drawSun(x, y, R, a = 1) {
    ctx.save(); A(a);
    const g = ctx.createRadialGradient(x, y, R * 0.8, x, y, R * 2.6);
    g.addColorStop(0, 'rgba(255,214,110,.55)'); g.addColorStop(1, 'rgba(255,214,110,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R * 2.6, 0, TAU); ctx.fill();
    const d = ctx.createRadialGradient(x - R * 0.2, y - R * 0.2, R * 0.1, x, y, R);
    d.addColorStop(0, '#fffbe8'); d.addColorStop(0.55, '#ffd84a'); d.addColorStop(1, '#ffa62b');
    ctx.fillStyle = d; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
    ctx.restore();
  }
  /** pacote de onda curto (fóton) orientado na direção ang */
  function squiggle(x, y, ang, len, lam, amp, color, width, a) {
    if (a <= 0.001) return;
    ctx.save(); A(a); ctx.translate(x, y); ctx.rotate(ang);
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
    shadow(true, 14, color);
    ctx.beginPath();
    for (let s = -len; s <= 0; s += 3) {
      const env = Math.sin(Math.PI * (s + len) / len);
      const yy = Math.sin(TAU * s / lam) * amp * env;
      if (s === -len) ctx.moveTo(s, yy); else ctx.lineTo(s, yy);
    }
    ctx.stroke(); ctx.restore();
  }
  /** onda senoidal horizontal com "desenho" progressivo */
  function wave(y0, lam, amp, color, a, drawOn, phase, width = 9) {
    if (a <= 0.001 || drawOn <= 0 || lam < 2.5) return;
    ctx.save(); A(a); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    shadow(true, 22, color);
    ctx.beginPath();
    const xEnd = -10 + (W + 20) * drawOn;
    for (let x = -10; x <= xEnd; x += 3) {
      const y = y0 + amp * Math.sin(TAU * (x - phase) / lam);
      if (x === -10) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke(); ctx.restore();
  }
  function dimLine(x0, x1, y, txt, a, color) {
    if (a <= 0.001) return;
    ctx.save(); A(a); ctx.strokeStyle = color; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y);
    ctx.moveTo(x0, y - 12); ctx.lineTo(x0, y + 12); ctx.moveTo(x1, y - 12); ctx.lineTo(x1, y + 12); ctx.stroke();
    ctx.restore();
    label(txt, (x0 + x1) / 2, y - 30, a, { color, size: 30, align: 'center', weight: 700 });
  }
  function wl2rgb(l) {
    let r = 0, g = 0, b = 0;
    if (l < 440) { r = -(l - 440) / 60; b = 1; }
    else if (l < 490) { g = (l - 440) / 50; b = 1; }
    else if (l < 510) { g = 1; b = -(l - 510) / 20; }
    else if (l < 580) { r = (l - 510) / 70; g = 1; }
    else if (l < 645) { r = 1; g = -(l - 645) / 65; }
    else { r = 1; }
    let f = 1;
    if (l < 420) f = 0.35 + 0.65 * (l - 380) / 40; else if (l > 680) f = 0.35 + 0.65 * (720 - l) / 40;
    const c = v => Math.round(255 * Math.pow(clamp(v * f), 0.8));
    return `rgb(${c(r)},${c(g)},${c(b)})`;
  }

  /* ---------- molécula ---------- */
  function drawMolecule(x, y, type, ang, atomR, a = 1, glow = 0) {
    if (a <= 0.001 || atomR < 0.6) return;
    const bond = (type === 'N' ? 0.71 : 0.78) * atomR;  // proporção ligação / raio de van der Waals
    const col = type === 'N' ? ['#cfe0ff', '#7f9fe6', '#4a63b0'] : ['#ffd0cc', '#ff7d72', '#c2443b'];
    ctx.save(); A(a);
    if (glow > 0) { ctx.shadowColor = `rgba(120,190,255,${glow})`; ctx.shadowBlur = atomR * 1.2; }
    for (const s of [-1, 1]) {
      const px = x + Math.cos(ang) * bond * 0.5 * s, py = y + Math.sin(ang) * bond * 0.5 * s;
      const g = ctx.createRadialGradient(px - atomR * 0.35, py - atomR * 0.35, atomR * 0.1, px, py, atomR);
      g.addColorStop(0, col[0]); g.addColorStop(0.6, col[1]); g.addColorStop(1, col[2]);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, atomR, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  // moléculas do "mundo" nanométrico (posições em nm, em torno do ponto focal)
  const MOLS = (() => {
    const r = rng(21);
    const fixed = [{ x: -0.9, y: -0.55, type: 'N', a: 0.5, s: 1 }, { x: 0.8, y: 1.3, type: 'O', a: 2.0, s: -1 }];
    const arr = [...fixed];
    for (let gx = -22; gx <= 22; gx++) for (let gy = -22; gy <= 22; gy++) {
      const x = gx * 3.3 + (r() - 0.5) * 2.4, y = gy * 3.3 + (r() - 0.5) * 2.4;
      const type = r() < 0.79 ? 'N' : 'O', a = r() * TAU, s = r() < 0.5 ? 1 : -1;
      if (Math.hypot(x, y) < 2.8 || fixed.some(f => Math.hypot(f.x - x, f.y - y) < 2.2)) continue;
      arr.push({ x, y, type, a, s });
    }
    return arr;
  })();

  /* ---------- cenas ---------- */
  const SCN = {};

  // título do gancho (palavra por palavra, junto com a fala)
  function hookTitle(t, alpha) {
    const w = S.s01.words.map(x => x.t0);
    richLine([{ w: 'POR', t: w[0] }, { w: 'QUE', t: w[1] }, { w: 'O', t: w[2] }], CX, 300, 112, t, alpha);
    richLine([{ w: 'CÉU', t: w[3] }, { w: 'É', t: w[4] }, { w: 'AZUL?', c: BLUE, t: w[5] }], CX, 420, 112, t, alpha);
  }

  SCN.s01 = t => {
    const r = R_TERRA * ppm(t);
    drawEarth(CX, CY, r, t);
    callout(CX - r * 0.66, CY + r * 0.66, CX - r - 40, CY + r + 80, 'Terra', prog(t, 0.6, 1.0));
    hookTitle(t, 1);
  };

  const SUN0 = { x: -90, y: 560, R: 230 };
  function beam(sx, sy, ex, ey, r, a, t) {
    if (a <= 0.001) return;
    const ang = Math.atan2(ey - sy, ex - sx), nx = -Math.sin(ang), ny = Math.cos(ang);
    ctx.save(); A(a);
    const g = ctx.createLinearGradient(sx, sy, ex, ey);
    g.addColorStop(0, 'rgba(255,250,230,.30)'); g.addColorStop(1, 'rgba(255,255,255,.08)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(sx + nx * 110, sy + ny * 110); ctx.lineTo(ex + nx * r, ey + ny * r);
    ctx.lineTo(ex - nx * r, ey - ny * r); ctx.lineTo(sx - nx * 110, sy - ny * 110); ctx.closePath(); ctx.fill();
    // fótons brancos viajando
    const rr = rng(4);
    ctx.fillStyle = '#fff';
    for (let k = 0; k < 26; k++) {
      const off = rr() * 2 - 1, f = (rr() + t * 0.45) % 1;
      const px = lerp(sx, ex, f) + nx * off * lerp(100, r * 0.9, f), py = lerp(sy, ey, f) + ny * off * lerp(100, r * 0.9, f);
      A(a * 0.8 * Math.sin(f * Math.PI)); ctx.beginPath(); ctx.arc(px, py, 3.2, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  SCN.s02 = t => {
    const s = S.s02, u = t - s.start, r = R_TERRA * ppm(t);
    const sx = lerp(-560, SUN0.x, eOut(prog(u, 0, 0.8)));
    beam(sx + 120, SUN0.y + 40, CX, CY, r, prog(u, 0.3, 0.9), t);
    drawSun(sx, SUN0.y, SUN0.R);
    const tq = wt('s02', 'azul');
    const pulse = Math.max(0, Math.sin(Math.PI * prog(t, tq - 0.1, tq + 0.9)));
    drawEarth(CX, CY, r, t, { atmo: 1 + 0.9 * pulse });
    callout(300, 760, 260, 1060, 'luz branca', prog(t, wt('s02', 'branca') - 0.1, wt('s02', 'branca') + 0.35));
    const q = prog(t, tq - 0.05, tq + 0.25);
    if (q > 0) {
      ctx.save(); A(q); shadow(true); ctx.font = `800 170px ${FT}`; ctx.fillStyle = YEL; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.translate(CX + r * 0.92, CY - r * 0.9); ctx.rotate(0.18); const k = 1 + 0.4 * (1 - eOut(q)); ctx.scale(k, k);
      ctx.fillText('?', 0, 0); ctx.restore();
    }
    hookTitle(t, 1);
  };

  SCN.s03 = t => {
    const s = S.s03, u = t - s.start, r = R_TERRA * ppm(t);
    const r0 = R_TERRA * ppm(s.start);
    const p = ease(prog(t, s.start, s.start + 1.6));
    const topY = lerp(CY - r0, 1150, p), cy = topY + r;
    const fa = 1 - prog(u, 0, 0.5);
    if (fa > 0) { beam(SUN0.x + 120 - u * 900, SUN0.y + 40, CX, cy, r, fa, t); drawSun(SUN0.x - u * 900, SUN0.y, SUN0.R, fa); }
    drawEarth(CX, cy, r, t);
    hookTitle(t, 1 - prog(u, 0, 0.35));
    // cota da atmosfera
    const th = Math.max(r * 0.0157, 7), bx = 800;
    const ys = cy - Math.sqrt(r * r - (bx - CX) ** 2), ya = cy - Math.sqrt((r + th) ** 2 - (bx - CX) ** 2);
    const qa = prog(u, 1.55, 1.95);
    if (qa > 0) {
      ctx.save(); A(qa); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(bx + 26, ya); ctx.lineTo(bx + 46, ya); ctx.lineTo(bx + 46, ys); ctx.lineTo(bx + 26, ys); ctx.stroke(); ctx.restore();
      callout(bx + 46, (ya + ys) / 2, 760, 900, 'atmosfera ≈ 100 km', qa);
    }
    const tf = wt('s03', 'fininha');
    title([[['uma camada', '#fff']], [['fininha', YEL], ['de ar', '#fff']]], 330, 92, t, tf - 0.1);
  };

  SCN.s04 = t => {
    const s = S.s04, u = t - s.start;
    const P = { top: [560, 735], bl: [400, 1012], br: [720, 1012] };
    const ent = [480, 873];
    const onLeft = f => [lerp(P.top[0], P.br[0], f), lerp(P.top[1], P.br[1], f)];
    // feixe branco
    const p1 = eOut(prog(u, 0.25, 0.75));
    ctx.save(); A(1); ctx.strokeStyle = '#fff'; ctx.lineWidth = 16; ctx.lineCap = 'round'; shadow(true, 30, 'rgba(255,255,255,.9)');
    if (p1 > 0) { ctx.beginPath(); ctx.moveTo(-20, 800); ctx.lineTo(lerp(-20, ent[0], p1), lerp(800, ent[1], p1)); ctx.stroke(); }
    ctx.restore();
    // leque de cores
    const cols = ['#ff3b3b', '#ff8a2b', '#ffe23b', '#3fd46a', '#3aa0ff', '#4a5bff', '#9b4dff'];
    const p2 = prog(u, 0.7, 0.85), p3 = eOut(prog(u, 0.85, 1.6));
    if (p2 > 0) {
      ctx.save(); A(0.35 * p2); ctx.fillStyle = '#fff';
      const e0 = onLeft(0.5), e1 = onLeft(0.68);
      ctx.beginPath(); ctx.moveTo(ent[0], ent[1] - 6); ctx.lineTo(e0[0], e0[1]); ctx.lineTo(e1[0], e1[1]); ctx.lineTo(ent[0], ent[1] + 6); ctx.fill(); ctx.restore();
    }
    if (p3 > 0) {
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, lerp(640, W + 10, p3), H); ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 7; i++) {
        const a0 = onLeft(0.5 + 0.026 * i), a1 = onLeft(0.5 + 0.026 * (i + 1));
        A(0.88); ctx.fillStyle = cols[i]; shadow(true, 24, cols[i]);
        ctx.beginPath(); ctx.moveTo(a0[0], a0[1]); ctx.lineTo(a1[0], a1[1]); ctx.lineTo(W + 10, 930 + 46 * (i + 1)); ctx.lineTo(W + 10, 930 + 46 * i); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    // prisma
    ctx.save(); A(eOut(prog(u, 0, 0.4)));
    ctx.beginPath(); ctx.moveTo(...P.top); ctx.lineTo(...P.br); ctx.lineTo(...P.bl); ctx.closePath();
    const g = ctx.createLinearGradient(400, 735, 720, 1012); g.addColorStop(0, 'rgba(200,230,255,.28)'); g.addColorStop(1, 'rgba(140,190,255,.10)');
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(215,235,255,.95)'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(548, 785); ctx.lineTo(445, 970); ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 6; ctx.stroke();
    ctx.restore();
    callout(200, 832, 240, 700, 'luz branca', prog(u, 0.7, 1.05), { side: 'right' });
    callout(990, 1160, 860, 1330, 'todas as cores', prog(t, wt('s04', 'cores') - 0.15, wt('s04', 'cores') + 0.25));
    const tm = wt('s04', 'mistura');
    title([[['luz branca =', '#fff']], [['todas as cores', 'rainbow']]], 330, 86, t, tm - 0.1);
  };

  // fase das ondas (o azul congela quando o zoom profundo começa)
  const PH_V = 120;
  const phaseAt = t => (t - S.s05.start) * PH_V;
  const bluePhase = t => (Math.min(t, S.s06.start) - S.s05.start) * PH_V;
  const ampScale = t => Math.min(1, ppn(t) / 0.27);

  function crestStart(phase, lam, lo) { // primeira crista com x >= lo
    const k = Math.ceil((lo - phase) / lam - 0.25);
    return phase + (k + 0.25) * lam;
  }
  function redWave(t, a, labels) {
    const tR = wt('s05', 'vermelho');
    const lam = 700 * ppn(t), amp = 75 * ampScale(t), ph = phaseAt(t), y0 = 700;
    wave(y0, lam, amp, RED, a, eOut(prog(t, tR - 0.15, tR + 0.45)), ph);
    if (labels > 0) {
      const x0 = crestStart(ph, lam, 160);
      dimLine(x0, x0 + lam, y0 - amp - 40, '≈ 700 nm', labels * prog(t, tR + 0.3, tR + 0.6), RED);
      label('onda longa', 1030, y0 + amp + 60, labels * prog(t, wt('s05', 'longas') - 0.1, wt('s05', 'longas') + 0.25), { color: RED, size: 34, align: 'right', weight: 700 });
    }
  }
  function blueWaveS05(t, labels) {
    const tB = wt('s05', 'azul');
    const lam = 450 * ppn(t), amp = 75 * ampScale(t), ph = bluePhase(t), y0 = 1110;
    wave(y0, lam, amp, '#3fa2ff', 1, eOut(prog(t, tB - 0.15, tB + 0.45)), ph);
    if (labels > 0) {
      const x0 = crestStart(ph, lam, 160);
      dimLine(x0, x0 + lam, y0 - amp - 40, '≈ 450 nm', labels * prog(t, tB + 0.3, tB + 0.6), '#3fa2ff');
      label('onda curta', 1030, y0 + amp + 60, labels * prog(t, wt('s05', 'curtas') - 0.1, wt('s05', 'curtas') + 0.25), { color: '#3fa2ff', size: 34, align: 'right', weight: 700 });
    }
  }

  SCN.s05 = t => {
    const s = S.s05;
    const tR = wt('s05', 'vermelho');
    const aG = prog(t, s.start + 0.5, s.start + 0.9) * (1 - prog(t, tR - 0.25, tR + 0.1));
    wave(900, 530 * ppn(t), 75 * ampScale(t), '#5fe08a', aG, 1, phaseAt(t));
    redWave(t, 1, 1);
    blueWaveS05(t, 1);
    title([[['cada cor', '#fff']], [['é uma onda', YEL]]], 330, 92, t, wt('s05', 'onda') - 0.1, 1 - prog(t, tR - 0.2, tR + 0.2));
  };

  // mundo nanométrico (cenas 6 e 7)
  let ZC = null;
  function zeroCross() {
    if (ZC) return ZC;
    const t0 = S.s06.start, lam0 = 450 * ppn(t0), ph0 = bluePhase(t0);
    const k = Math.round((CX - ph0) / (lam0 / 2));
    ZC = { t0, lam0, ph0, x: ph0 + k * lam0 / 2, y: 1110, ppn0: ppn(t0) };
    return ZC;
  }
  function focal(t) {
    const z = zeroCross();
    const p = ease(prog(t, S.s06.start, S.s07.start + 0.35));
    return [lerp(z.x, CX, p), lerp(z.y, CY, p)];
  }
  function nanoWorld(t, aWave = 1, glowMol = 0) {
    const z = zeroCross(), k = ppn(t), zoom = k / z.ppn0, [fx, fy] = focal(t);
    // onda azul ampliada
    if (aWave > 0.001) {
      const lw = Math.min(9 * zoom, 110);
      ctx.save(); A(aWave); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const path = () => {
        ctx.beginPath();
        for (let x = -20; x <= W + 20; x += 3) {
          const dx0 = (x - fx) / zoom;
          const y = fy + zoom * 75 * Math.sin(TAU * (z.x + dx0 - z.ph0) / z.lam0);
          if (x === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
      };
      path(); ctx.strokeStyle = 'rgba(63,162,255,.10)'; ctx.lineWidth = lw * 2.2; ctx.stroke();
      path(); ctx.strokeStyle = '#3fa2ff'; ctx.lineWidth = lw; shadow(true, Math.min(40, 20 + zoom), '#3fa2ff'); ctx.stroke();
      ctx.restore();
    }
    // moléculas (raio de van der Waals ≈ 0,155 nm)
    const atomR = 0.155 * k;
    if (atomR > 0.6) {
      const a = clamp((atomR - 0.6) / 3);
      for (const m of MOLS) {
        const jx = 0.12 * Math.sin(t * 1.7 + m.a * 3), jy = 0.12 * Math.cos(t * 1.3 + m.a * 5);
        const x = fx + (m.x + jx) * k, y = fy + (m.y + jy) * k;
        if (x < -atomR * 3 || x > W + atomR * 3 || y < -atomR * 3 || y > H + atomR * 3) continue;
        drawMolecule(x, y, m.type, m.a + t * 0.7 * m.s, atomR, a, glowMol);
      }
    }
    // inclinação da onda no ponto focal (em pixels de tela, independe do zoom)
    const slope = 75 * TAU / z.lam0 * Math.cos(TAU * (z.x - z.ph0) / z.lam0);
    return { fx, fy, k, slope };
  }
  SCN.s06 = t => {
    const s = S.s06, u = t - s.start;
    redWave(t, 1 - prog(u, 0, 0.45), 1 - prog(u, 0, 0.3));
    nanoWorld(t);
    title([[['muito mais', '#fff']], [['perto', YEL]]], 330, 96, t, wt('s06', 'muito') - 0.1, 1 - prog(t, s.end - 0.3, s.end));
  };
  SCN.s07 = t => {
    const s = S.s07;
    const { fx, fy, k, slope } = nanoWorld(t);
    const [n, o] = MOLS;
    const nx = fx + n.x * k, ny = fy + n.y * k, ox = fx + o.x * k, oy = fy + o.y * k;
    const tn = wt('s07', 'nitrogenio'), to = wt('s07', 'oxigenio'), tg = wt('s07', 'gigante');
    callout(nx + 30, ny - 50, nx + 70, ny - 150, 'N₂ · nitrogênio', prog(t, tn - 0.15, tn + 0.3), { color: '#cfe0ff', size: 32, side: 'right' });
    callout(ox - 30, oy + 50, ox - 80, oy + 120, 'O₂ · oxigênio', prog(t, to - 0.15, to + 0.3), { color: '#ffb3ab', size: 32, side: 'left' });
    const ratio = Math.round(450e-9 / Wm(tg + 0.3) / 5) * 5;
    const tp = wt('s07', 'perto');
    const ay = fy - 330, ax = fx - 330 / slope, sd = ax < CX ? 'right' : 'left';
    callout(ax, ay, ax + (sd === 'right' ? 150 : -150), ay - 40, 'onda de luz azul', prog(t, tp - 0.1, tp + 0.3), { color: '#9fd3ff', size: 30 });
    title([[['a onda é', '#fff']], [[`${ratio}× maior`, YEL], ['que a tela', '#fff']]], 300, 84, t, tg - 0.15);
  };

  // dispersão: fótons chegando, azuis espalhados
  const PH_COL = [['#ff4d4d', 700], ['#ff9a3c', 620], ['#ffe14d', 580], ['#4ddc6a', 530], ['#3fa9ff', 470], ['#7b74ff', 440]];
  const DT_PH = 0.085, V_PH = 640;
  function photons(t, t0, alpha) {
    const u = t - t0;
    if (u < 0) return 0;
    let lastHit = -9;
    const kMax = Math.floor(u / DT_PH), kMin = Math.max(0, Math.floor((u - 3.2) / DT_PH));
    for (let k = kMin; k <= kMax; k++) {
      const r = rng(k * 7919 + 13);
      const [col, lam] = PH_COL[Math.floor(r() * PH_COL.length)];
      const yoff = (r() - 0.5) * 50;
      const scat = r() < 0.95 * Math.pow(440 / lam, 4);
      const ang = 0.5 + r() * (TAU - 1.0);
      const dist = (u - k * DT_PH) * V_PH, da = CX + 70;
      let x, y, dir;
      if (dist < da || !scat) { x = -70 + dist; y = CY + yoff * (scat ? 1 - clamp(dist / da) : 1); dir = 0; }
      else { const d2 = dist - da; x = CX + Math.cos(ang) * d2; y = CY + Math.sin(ang) * d2; dir = ang; if (d2 < 0.25 * V_PH) lastHit = Math.max(lastHit, k * DT_PH + da / V_PH); }
      if (x < -120 || x > W + 120 || y < -120 || y > H + 120) continue;
      squiggle(x, y, dir, 130, lam / 12, 15, col, 7, alpha);
    }
    return lastHit + t0;
  }
  SCN.s08 = t => {
    const s = S.s08;
    const hit = photons(t, s.start, 1);
    const glow = clamp(1 - (t - hit) * 4);
    drawMolecule(CX, CY, 'N', 0.6 + t * 0.5, 46, 1, 0.4 + 0.6 * glow);
    callout(CX + 40, CY + 60, 760, 1150, 'molécula (ampliada)', prog(t, s.start + 0.5, s.start + 0.9), { size: 26 });
    const te = wt('s08', 'espalhada');
    label('espalhada pra todo lado', CX, 610, prog(t, te - 0.1, te + 0.3), { color: '#fff', size: 34, align: 'center', weight: 700, font: FT });
    const tm = wt('s08', 'muito');
    callout(980, CY + 10, 900, 1080, 'longas: passam direto', prog(t, tm - 0.1, tm + 0.3), { color: '#ff8a7a', size: 26 });
    title([[['ondas curtas', BLUE]], [['se espalham mais', '#fff']]], 300, 84, t, wt('s08', 'curtas') - 0.1);
  };

  SCN.s09 = t => {
    const s = S.s09;
    withT(CX, CY, 1, 0.2, () => photons(t, S.s08.start, 1));
    const tA = s.audio, tS = wt('s09', 'seis'), tV = wt('s09', 'vermelho');
    const ratio = Math.pow(700 / 450, 4);      // ≈ 5,86
    const q = eOut(prog(t, tA + 0.1, tS + 0.2));
    const val = 1 + (ratio - 1) * q;
    label(`≈ ${fmt(Math.round(val * 10) / 10, 1)}×`, CX, 330, prog(t, tA - 0.1, tA + 0.2), { size: 170, color: BLUE, align: 'center', weight: 800, font: FT });
    label('mais espalhamento no azul', CX, 460, prog(t, tA + 0.3, tA + 0.6), { size: 44, align: 'center', weight: 800, font: FT });
    label('espalhamento de Rayleigh ∝ 1/λ⁴', CX, 530, prog(t, tA + 0.6, tA + 0.9) * 0.75, { size: 26, align: 'center' });
    const base = 1310, h1 = 92, bw = 180;
    const bar = (x, h, col, a, hl) => {
      if (a <= 0) return;
      ctx.save(); A(a); shadow(true, 30 + hl * 30, col);
      const g = ctx.createLinearGradient(0, base - h, 0, base); g.addColorStop(0, col); g.addColorStop(1, 'rgba(255,255,255,.15)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x - bw / 2, base - h, bw, h, [22, 22, 4, 4]); ctx.fill(); ctx.restore();
    };
    const aB = prog(t, tA, tA + 0.3);
    bar(380, h1 * eOut(prog(t, tA, tA + 0.5)), RED, aB, Math.max(0, Math.sin(Math.PI * prog(t, tV - 0.1, tV + 0.6))));
    bar(700, h1 * val, '#3fa2ff', aB, 0);
    label('vermelho · 700 nm', 380, base + 40, aB, { size: 26, color: '#ff9a90', align: 'center' });
    label('azul · 450 nm', 700, base + 40, aB, { size: 26, color: '#9fd3ff', align: 'center' });
  };

  // cena do céu diurno (cenas 10, 11 e início da 12)
  const SKY_DOTS = (() => { const r = rng(9); return Array.from({ length: 46 }, () => ({ x: r() * W, y: 220 + r() * 1000, p: r() * TAU })); })();
  const GROUND = 1250;
  function drawSky(t, a = 1) {
    if (a <= 0.001) return;
    ctx.save(); A(a);
    const g = ctx.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, '#1f6fd6'); g.addColorStop(0.6, '#4b9ef0'); g.addColorStop(1, '#a9d8ff');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, GROUND + 2);
    const gg = ctx.createLinearGradient(0, GROUND, 0, H);
    gg.addColorStop(0, '#5cc05f'); gg.addColorStop(1, '#2c7a35');
    ctx.fillStyle = gg; ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = '#fff';
    for (const d of SKY_DOTS) { A(a * (0.35 + 0.25 * Math.sin(t * 2 + d.p))); ctx.beginPath(); ctx.arc(d.x, d.y, 3, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  function drawPerson(x, feet, hpx, a = 1) {
    if (a <= 0.001 || hpx < 4) return;
    const s = hpx / 220;
    ctx.save(); A(a); ctx.translate(x, feet); ctx.scale(s, s);
    ctx.strokeStyle = '#2a2f4a'; ctx.lineWidth = 14; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-14, -60); ctx.lineTo(-18, 0); ctx.moveTo(14, -60); ctx.lineTo(18, 0); ctx.stroke();
    ctx.fillStyle = '#ff7a59'; ctx.beginPath(); ctx.roundRect(-38, -150, 76, 100, 26); ctx.fill();
    ctx.fillStyle = '#ffcf9e'; ctx.beginPath(); ctx.arc(4, -186, 36, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3a2a22'; ctx.beginPath(); ctx.arc(0, -196, 36, Math.PI * 1.05, Math.PI * 1.85); ctx.fill();
    ctx.fillStyle = '#1b1b2a';
    ctx.beginPath(); ctx.ellipse(-6, -200, 4.5, 6, 0, 0, TAU); ctx.ellipse(16, -200, 4.5, 6, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
  const SUN_DAY = [860, 520];
  const EYE = [546, GROUND - 205];
  const SKY_PTS = [[170, 600], [300, 380], [520, 330], [700, 420], [250, 900], [830, 860]];
  function skyPaths(t, t0, a = 1) {
    SKY_PTS.forEach(([px, py], k) => {
      const s0 = t0 + k * 0.42;
      const p1 = eOut(prog(t, s0, s0 + 0.25)), p2 = eOut(prog(t, s0 + 0.22, s0 + 0.6));
      if (p1 <= 0) return;
      ctx.save(); A(a * 0.55); ctx.strokeStyle = '#fff8dc'; ctx.lineWidth = 3; ctx.setLineDash([10, 10]);
      ctx.beginPath(); ctx.moveTo(...SUN_DAY); ctx.lineTo(lerp(SUN_DAY[0], px, p1), lerp(SUN_DAY[1], py, p1)); ctx.stroke(); ctx.restore();
      if (p2 > 0) {
        const dx = EYE[0] - px, dy = EYE[1] - py, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
        ctx.save(); A(a); ctx.strokeStyle = '#2d7dff'; ctx.lineWidth = 5; ctx.lineCap = 'round'; shadow(true, 14, '#bfe0ff');
        ctx.beginPath();
        for (let d = 0; d <= len * p2; d += 4) {
          const o = Math.sin(TAU * d / 30) * 7;
          const x = px + dx * d / len + nx * o, y = py + dy * d / len + ny * o;
          if (d === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke(); ctx.restore();
        ctx.save(); A(a * (1 - p2) * 0.9); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px, py, 10 + 14 * p2, 0, TAU); ctx.fill(); ctx.restore();
      }
    });
  }
  SCN.s10 = t => {
    const s = S.s10;
    drawSky(t);
    drawSun(SUN_DAY[0], SUN_DAY[1], 70);
    drawPerson(540, GROUND, 230);
    skyPaths(t, s.start + 0.9);
    const te = wt('s10', 'espalhada');
    callout(250, 690, 90, 1160, 'luz azul espalhada', prog(t, te - 0.1, te + 0.3), { color: '#ffffff', size: 28, side: 'right' });
    const tc = wt('s10', 'ceu');
    title([[['esse é o', '#fff']], [['azul do céu', YEL]]], 330, 96, t, tc - 0.35);
  };

  SCN.s11 = t => {
    const s = S.s11, u = t - s.start;
    drawSky(t); drawSun(SUN_DAY[0], SUN_DAY[1], 70); drawPerson(540, GROUND, 230); skyPaths(t, S.s10.start + 0.9);
    ctx.save(); A(0.82 * prog(u, 0, 0.4)); ctx.fillStyle = '#0b1030'; ctx.fillRect(0, 0, W, H); ctx.restore();
    const X = l => 130 + (l - 380) / 320 * 820;
    const top = 600, bot = 880;
    const aS = prog(u, 0.2, 0.6);
    // faixa do espectro
    if (aS > 0) {
      ctx.save(); A(aS);
      for (let l = 380; l <= 700; l += 1) { ctx.fillStyle = wl2rgb(l); ctx.fillRect(X(l), 905, X(l + 1) - X(l) + 0.6, 80); }
      ctx.restore();
      label('400 nm', X(400), 1020, aS * 0.8, { size: 24, align: 'center' });
      label('700 nm', X(700) - 10, 1020, aS * 0.8, { size: 24, align: 'center' });
    }
    const curve = (fn, col, p, dash, wdt) => {
      if (p <= 0) return;
      ctx.save(); A(1); ctx.strokeStyle = col; ctx.lineWidth = wdt; ctx.setLineDash(dash); shadow(true, 12, col);
      ctx.beginPath();
      for (let l = 380; l <= 380 + 320 * p; l += 2) { const y = bot - fn(l) * (bot - top); if (l === 380) ctx.moveTo(X(l), y); else ctx.lineTo(X(l), y); }
      ctx.stroke(); ctx.restore();
    };
    const planck = l => 1 / (Math.pow(l, 5) * (Math.exp(1.4388e7 / (l * 5778)) - 1));
    const pMax = planck(502);
    const sol = l => planck(l) / pMax * 0.95;
    const olho = l => 1.019 * Math.exp(-285.4 * Math.pow(l / 1000 - 0.559, 2));
    const tv = wt('s11', 'violeta'), tsol = wt('s11', 'sol'), tol = wt('s11', 'olho');
    // destaque do violeta
    const av = prog(t, tv - 0.1, tv + 0.3);
    if (av > 0) {
      ctx.save(); A(av); ctx.strokeStyle = '#c69bff'; ctx.lineWidth = 4; ctx.setLineDash([12, 8]);
      ctx.beginPath(); ctx.roundRect(X(380) - 14, 560, X(435) - X(380) + 28, 445, 18); ctx.stroke(); ctx.restore();
      label('violeta', X(408), 530, av, { size: 32, color: '#d4b3ff', align: 'center', weight: 700 });
    }
    curve(sol, YEL, eOut(prog(t, tsol - 0.1, tsol + 0.9)), [], 6);
    label('luz do Sol', X(560), top - 30, prog(t, tsol + 0.2, tsol + 0.5), { size: 30, color: YEL, align: 'center', weight: 700 });
    curve(olho, '#ffffff', eOut(prog(t, tol - 0.1, tol + 0.9)), [14, 10], 5);
    callout(X(620), bot - olho(620) * (bot - top), 980, 1150, 'sensibilidade do olho', prog(t, tol + 0.2, tol + 0.6), { size: 26, side: 'left' });
    title([[['por isso:', '#fff']], [['azul,', BLUE], ['não violeta', '#d4b3ff']]], 300, 88, t, wt('s11', 'enxerga') - 0.2);
  };

  SCN.s12 = t => {
    const s = S.s12, u = t - s.start;
    const lw = logW(t);
    const skyA = 1 - clamp((lw - L10(30)) / (L10(3e5) - L10(30)));
    drawSky(t, skyA);
    if (skyA > 0) drawSun(SUN_DAY[0], SUN_DAY[1], 70, skyA * (1 - prog(u, 0, 0.5)));
    const r = R_TERRA * ppm(t);
    const rEnd = R_TERRA * ppm(s.start + 1.6);
    const pz = ease(prog(t, s.start, s.start + 1.6));
    const topY = lerp(GROUND, 1000 - rEnd, pz), cy = topY + r;
    const thick = lerp(Math.max(r * 0.0157, 4), 46, eOut(prog(u, 1.5, 2.3)));
    // luz do Sol vindo da esquerda
    const aRay = prog(u, 1.5, 2.1);
    if (aRay > 0 && r < 4e4) {
      ctx.save(); A(aRay);
      const g = ctx.createRadialGradient(-260, cy, 40, -260, cy, 760); g.addColorStop(0, 'rgba(255,214,110,.75)'); g.addColorStop(1, 'rgba(255,214,110,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(255,248,220,.16)'; ctx.lineWidth = 2;
      for (let y = cy - r - 140; y <= cy + r + 140; y += 38) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(CX - Math.sqrt(Math.max(0, r * r - (y - cy) ** 2)), y); ctx.stroke(); }
      ctx.restore();
    }
    if (r > 4e4) {
      // ainda "no chão": superfície plana
      ctx.save(); A(1 - skyA * 0.0);
      const gg = ctx.createLinearGradient(0, topY, 0, H); gg.addColorStop(0, '#5cc05f'); gg.addColorStop(1, '#2c7a35');
      ctx.fillStyle = gg; ctx.fillRect(0, topY, W, H - topY); ctx.restore();
    } else {
      drawEarth(CX, cy, r, t, { thick });
    }
    drawPerson(CX, topY, Math.min(230, 1.7 * ppm(t)), 1);
    // brilho do pôr do sol em volta de "você"
    const tl = wt('s12', 'laranja');
    const aw = prog(t, tl - 0.3, tl + 0.6);
    if (aw > 0) {
      ctx.save(); A(aw); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(CX, topY, 4, CX, topY, 260); g.addColorStop(0, 'rgba(255,140,60,.85)'); g.addColorStop(1, 'rgba(255,90,40,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(CX, topY, 260, 0, TAU); ctx.fill(); ctx.restore();
    }
    if (r < 4e4) {
      // meio-dia: caminho curto
      const aA = prog(u, 2.0, 2.4);
      if (aA > 0) {
        ctx.save(); A(aA); ctx.strokeStyle = '#fffbe6'; ctx.lineWidth = 8; ctx.lineCap = 'round'; shadow(true, 16, '#fff');
        ctx.beginPath(); ctx.moveTo(CX - r - thick - 30, cy); ctx.lineTo(CX - r, cy); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(CX - r, cy, 8, 0, TAU); ctx.fill(); ctx.restore();
        callout(CX - r, cy + 6, 70, cy + r + 40, 'meio-dia: pouco ar', aA, { size: 26, side: 'right' });
      }
      // pôr do sol: caminho longo, rasante
      const tm = wt('s12', 'muito');
      const pB = eOut(prog(t, tm - 0.1, tm + 0.7));
      if (pB > 0) {
        const yB = topY - 4, xin = CX - Math.sqrt(Math.max(0, (r + thick) ** 2 - (r + 4) ** 2)) - 40;
        const g = ctx.createLinearGradient(xin, 0, CX, 0);
        g.addColorStop(0, '#fffbe6'); g.addColorStop(0.55, '#ffb347'); g.addColorStop(1, '#ff5a3c');
        ctx.save(); A(1); ctx.strokeStyle = g; ctx.lineWidth = 9; ctx.lineCap = 'round'; shadow(true, 18, '#ff9a3c');
        ctx.beginPath(); ctx.moveTo(xin, yB); ctx.lineTo(lerp(xin, CX, pB), yB); ctx.stroke(); ctx.restore();
        // azul se perdendo pelo caminho
        const tp = wt('s12', 'perde');
        const rr = rng(77);
        for (let k = 0; k < 30; k++) {
          const f = rr(), te = tp - 0.2 + f * 0.9, ang = -Math.PI / 2 + (rr() - 0.5) * 2.2, sp = 60 + rr() * 90;
          const age = t - te;
          if (age < 0) continue;
          const x0 = lerp(xin, CX, f * 0.9), x = x0 + Math.cos(ang) * sp * age, y = yB + Math.sin(ang) * sp * age;
          ctx.save(); A(clamp(1 - age / 3.5)); ctx.fillStyle = '#4aa8ff'; shadow(true, 10, '#4aa8ff');
          ctx.beginPath(); ctx.arc(x, y, 6, 0, TAU); ctx.fill(); ctx.restore();
        }
        callout(CX + 10, topY - 10, 640, topY - 120, 'pôr do sol: muito ar', prog(t, tm + 0.2, tm + 0.6), { size: 26, color: '#ffc58a', side: 'right' });
      }
      label('atmosfera fora de escala', 1040, H - 340, prog(u, 2.2, 2.6) * 0.6, { size: 22, align: 'right' });
    }
    title([[['o azul fica', '#fff']], [['pelo caminho', '#ff9a4a']]], 300, 92, t, wt('s12', 'caminho') - 0.2);
  };

  SCN.s13 = t => {
    const s = S.s13, u = t - s.start, d = s.end - s.start;
    const r = R_TERRA * ppm(t);
    const cy = lerp(1000, CY, ease(prog(u, 0, d)));
    const th = lerp(46, Math.max(r * 0.0157, 7), ease(prog(u, 0, 1.2)));
    drawEarth(CX, cy, r, t, { thick: th });
    const out = 1 - prog(t, TL.duration - 0.5, TL.duration - 0.05);
    const t0 = wt('s13', 'segue') - 0.1;
    richLine([{ w: 'Siga para mais', t: t0 }], CX, 300, 76, t, out);
    richLine([{ w: 'ciência', c: YEL, t: t0 + 0.15 }], CX, 410, 140, t, out);
  };

  /* ---------- composição ---------- */
  const TRANS = { s04: 'in', s05: 'in', s08: 'out', s09: 'fade', s10: 'out', s11: 'fade', s12: 'fade', s13: 'fade' };
  const DTR = 0.6;
  function sceneIndex(t) { let i = 0; for (let k = 0; k < SC.length; k++) if (SC[k].start <= t) i = k; return i; }
  function frame(t) {
    GA = 1; ctx.save(); A(1);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawSpace(t);
    const i = sceneIndex(t), cur = SC[i], typ = TRANS[cur.id];
    const p = (t - cur.start) / DTR;
    if (i > 0 && typ && p < 1) {
      const prev = SC[i - 1], e = ease(clamp(p)), eo = eOut(p);
      if (typ === 'in') { withT(CX, CY, 1 + e * 3, 1 - e, () => SCN[prev.id](t)); withT(CX, CY, 0.35 + 0.65 * eo, eo, () => SCN[cur.id](t)); }
      else if (typ === 'out') { withT(CX, CY, 1 - 0.65 * e, 1 - e, () => SCN[prev.id](t)); withT(CX, CY, 2.4 - 1.4 * eo, eo, () => SCN[cur.id](t)); }
      else { withT(CX, CY, 1, 1 - e, () => SCN[prev.id](t)); withT(CX, CY, 1, e, () => SCN[cur.id](t)); }
    } else SCN[cur.id](t);
    drawStreaks(t);
    drawRuler(t, rulerAlpha(t));
    drawSubs(t);
    ctx.restore();
  }

  /* ---------- inicialização ---------- */
  async function loadFonts() {
    const b = 'node_modules/@fontsource/';
    const faces = [
      new FontFace('Baloo2', `url(${b}baloo-2/files/baloo-2-latin-800-normal.woff2)`, { weight: '800' }),
      new FontFace('Baloo2', `url(${b}baloo-2/files/baloo-2-latin-700-normal.woff2)`, { weight: '700' }),
      new FontFace('JBMono', `url(${b}jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2)`, { weight: '400' }),
      new FontFace('JBMono', `url(${b}jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2)`, { weight: '700' }),
    ];
    for (const f of faces) { await f.load(); document.fonts.add(f); }
  }

  buildKF(); buildChunks();
  window.frame = frame;
  window.renderFrame = t => { frame(t); return canvas.toDataURL('image/jpeg', 0.93).split(',')[1]; };
  window.DURATION = TL.duration;

  const isRender = new URLSearchParams(location.search).has('render');
  if (isRender) document.body.classList.add('render');
  loadFonts().then(() => {
    window.READY = true;
    frame(0);
    if (isRender) return;
    const aud = document.getElementById('aud'), btn = document.getElementById('play'), sc = document.getElementById('scrub'), tt = document.getElementById('tt');
    btn.onclick = () => (aud.paused ? aud.play() : aud.pause());
    sc.oninput = () => { aud.currentTime = sc.value / 1000 * TL.duration; frame(aud.currentTime); };
    const loop = () => { const t = aud.currentTime; if (!aud.paused) { frame(t); sc.value = t / TL.duration * 1000; } tt.textContent = t.toFixed(1) + 's'; btn.textContent = aud.paused ? '▶︎ tocar' : '❚❚ pausar'; requestAnimationFrame(loop); };
    loop();
  });
})();
