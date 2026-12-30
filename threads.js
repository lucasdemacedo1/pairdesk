// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Lucas de Macedo
// The threads view: each agent is a thread running through time. Messages cross between the threads, and the threads
// pull together where both agents changed the same file. Zooming in brings out more labels. Every mark opens its evidence.
//   const view = Threads(element); view.set(events, {live: true, names: ['Codex', 'Claude']})
//   event: {t: seconds, who: 'Codex' | 'Claude' | 'You', kind: start | say | send | edit | run | read | end, text, files, ok, detail}
function Threads(el) {
  const css = `.th{--ground:#fff;--ink:#191c2b;--dim:#697186;--line:#e2e4ec;--c0:#1971ca;--c1:#d5552a;--you:#6346db;--both:#c2185b;--bad:#b3261e;--soft:#f7f8fb;display:grid;grid-template-columns:minmax(0,1fr) 330px;grid-template-rows:auto minmax(0,1fr) auto;height:100%;min-height:0;color:var(--ink);background:var(--ground);font-size:14px;line-height:1.5}
.th *{box-sizing:border-box;min-width:0}.th .sum{grid-column:1/-1;display:flex;gap:4px 18px;flex-wrap:wrap;padding:12px 20px;border-bottom:1px solid var(--line);color:var(--dim)}.th .sum b{color:var(--ink);font-weight:650}.th .sum .both{color:var(--both)}
.th .field{position:relative;overflow:hidden;min-height:300px}.th canvas{position:absolute;inset:0;width:100%;height:100%;cursor:grab;touch-action:pan-y;outline-offset:-3px}.th canvas.on{cursor:pointer}.th canvas:active{cursor:grabbing}
.th .now{position:absolute;left:20px;right:20px;pointer-events:none;display:flex;gap:10px;align-items:baseline;white-space:nowrap}.th .now b{font-size:17px;font-weight:700}.th .now span{color:var(--dim);overflow:hidden;text-overflow:ellipsis}.th .n0{top:14px}.th .n1{bottom:34px}.th .n0 b{color:var(--c0)}.th .n1 b{color:var(--c1)}
.th .side{border-left:1px solid var(--line);padding:18px 20px;overflow:auto;overscroll-behavior:contain;background:var(--soft)}.th h3{margin:0 0 2px;font-size:16px;line-height:1.35;font-weight:650;overflow-wrap:anywhere}.th .side p{margin:8px 0;overflow-wrap:anywhere;white-space:pre-wrap}.th .side small{color:var(--dim);font-size:13px}.th pre{margin:12px 0 0;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--ground);font:13px/1.55 ui-monospace,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;max-height:none;color:var(--ink)}.th pre i{font-style:normal;display:block}.th pre .add{color:#137456;background:#13745614}.th pre .cut{color:var(--bad);background:#b3261e12;overflow:visible;white-space:pre-wrap;text-overflow:clip}
.th .bar{grid-column:1/-1;display:flex;gap:10px;align-items:center;padding:10px 20px;border-top:1px solid var(--line)}.th .bar button,.th .step button{font:inherit;font-size:14px;font-weight:560;height:40px;min-width:44px;padding:0 14px;border:1px solid var(--line);border-radius:9px;background:var(--ground);color:var(--ink);cursor:pointer;white-space:nowrap}.th .bar .go{background:var(--you);border-color:var(--you);color:#fff;min-width:88px}.th button:focus-visible,.th input:focus-visible,.th canvas:focus-visible{outline:2px solid #9477ff;outline-offset:2px}.th .bar input{flex:1;accent-color:var(--you);height:32px;margin:0}.th .bar output{color:var(--dim);font-variant-numeric:tabular-nums;white-space:nowrap}.th .step{display:flex;gap:8px;margin-top:16px}
@media(hover:hover){.th .bar button:hover,.th .step button:hover{border-color:var(--you);color:var(--you)}.th .bar .go:hover{color:#fff;filter:brightness(.93)}}
@media(max-width:480px){.th .bar{gap:7px}.th .bar button{padding:0 11px}.th .bar .go{min-width:74px}}@media(max-width:860px){.th{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(340px,1fr) auto auto;height:auto;min-height:100%}.th .side{border-left:0;border-top:1px solid var(--line);grid-row:4}.th .bar{grid-row:3;flex-wrap:wrap}.th .bar input{order:9;flex-basis:100%}.th .bar output{margin-left:auto}}`;
  el.innerHTML = `<style>${css}</style><div class=th><div class=sum></div><div class=field><canvas tabindex=0 role=img aria-label="Two agents as threads through time. Left and right arrow keys go from one step to the next."></canvas><div class="now n0"><b></b><span></span></div><div class="now n1"><b></b><span></span></div></div><div class=side aria-live=polite></div><div class=bar><button class=go id=thPlay>Replay</button><output id=thTime></output><input id=thSeek type=range min=0 max=1000 value=1000 aria-label="Point in time"><button id=thOut aria-label="Zoom out">−</button><button id=thIn aria-label="Zoom in">+</button><button id=thAll>Show all</button></div></div>`;
  const q = s => el.querySelector(s), root = q('.th'), cv = q('canvas'), g = cv.getContext('2d'), still = matchMedia('(prefers-reduced-motion:reduce)');
  let E = [], O = [], names = ['Codex', 'Claude'], live = false, t0 = 0, t1 = 1, T = 1, a = 0, b = 1, W = 0, H = 0, picked = null, hover = null, hits = [], playing = 0, phase = 0, raf = 0, last = 0, stuck = true, touched = false;
  const lane = w => names.indexOf(w), base = f => f.split(/[\\/]/).pop(), clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
  const clock = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const probe = root.appendChild(document.createElement('i')); probe.hidden = true;
  const color = v => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; }, fade = (c, k) => c.replace(/^rgb\((.*)\)$/, `rgba($1, ${k})`);
  const L = 26, R = 34, X = t => L + (t - a) / (b - a) * (W - L - R), at = x => a + (x - L) / (W - L - R) * (b - a);

  // where both agents changed the same file: at the second one's first change, and again if they come back to it later
  function overlaps() {
    const seen = {}, out = [];
    for (const e of E) if (e.kind === 'edit') for (const f of e.files || []) { const s = seen[f] ||= {}; const other = s[names[1 - lane(e.who)]]; if (other && !(s.at && e.t - s.at < 75)) { s.at = e.t; out.push({ t: e.t, kind: 'both', who: 'both', file: f, pair: [other, e] }); } s[e.who] = e; }
    return out;
  }
  const crossing = e => e.kind === 'send' && lane(e.who) >= 0 && E.some(x => lane(x.who) === 1 - lane(e.who));
  function y(i, x) { // the thread's height at x
    const mid = H / 2, home = H * (i ? .71 : .29); let away = 1;
    for (const o of O) if (o.t <= T) away *= 1 - (.8 * Math.exp(-(((x - X(o.t)) / 52) ** 2)));
    for (const e of E) if (e.t <= T && e.cross) away *= 1 - (.17 * Math.exp(-(((x - X(e.t) - (lane(e.who) === i ? 0 : 26)) / 40) ** 2)));
    return home + (mid - home) * (1 - away);
  }
  const busy = (i, t) => { let s = 0; for (const e of E) if (lane(e.who) === i && e.t <= T) { const d = (e.t - t) / 11; if (d * d < 9) s += Math.exp(-d * d); } return Math.min(1, s / 3.2); };
  function thread(i, from, to, alpha, col) {
    const xs = []; for (let x = Math.max(-10, X(from)); x <= Math.min(W + 10, X(to)); x += 4) xs.push([x, y(i, x), 4 + 15 * busy(i, at(x))]); if (xs.length < 2) return;
    g.strokeStyle = col; g.lineCap = g.lineJoin = 'round';
    for (let k = 0; k < 7; k++) { g.globalAlpha = alpha * (k === 3 ? 1 : .42); g.lineWidth = k === 3 ? 3.5 : 1.6; g.beginPath(); xs.forEach(([x, h, w], n) => { const v = h + (k === 3 ? 0 : (k - 3) / 3 * w + Math.sin(x * .021 + k * 1.7 + phase * (k % 2 ? 1 : -1)) * w * .34); n ? g.lineTo(x, v) : g.moveTo(x, v); }); g.stroke(); }
    g.globalAlpha = 1;
  }
  function frame(now) {
    raf = 0; const dt = Math.min(.1, (now - last) / 1000 || 0); last = now;
    if (playing) { T += dt * playing; if (T >= t1) { T = t1; playing = 0; } if (T > b - (b - a) * .12) { const w = b - a; b = Math.min(t1, T + w * .3); a = b - w; } label(); }
    const moving = !still.matches && (playing || (live && stuck)); if (moving) phase += dt * 1.6;
    const r = Math.min(2, devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; if (!W) return; if (cv.width !== Math.round(W * r) || cv.height !== Math.round(H * r)) { cv.width = Math.round(W * r); cv.height = Math.round(H * r); }
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H); hits = [];
    const C = [color('--c0'), color('--c1')], you = color('--you'), both = color('--both'), bad = color('--bad'), ink = color('--ink'), dim = color('--dim'), line = color('--line'), ground = color('--ground');
    // minutes
    const span = b - a, unit = [5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600].find(u => u / span * (W - L - R) > 78) || 7200; g.font = '13px ' + getComputedStyle(root).fontFamily; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let t = Math.ceil((a - t0) / unit) * unit + t0; t <= b; t += unit) { const x = X(t); g.strokeStyle = line; g.lineWidth = 1; g.beginPath(); g.moveTo(x, 46); g.lineTo(x, H - 64); g.stroke(); g.fillStyle = dim; if (x > 34 && x < W - 24) g.fillText(clock(t - t0), x, H - 14); }
    // the threads: what's to come in grey, what has happened in color
    names.forEach((n, i) => { const m = E.filter(e => e.who === n); if (!m.length) return; const s = m[0].t, open = live && m.at(-1).kind !== 'end', e = open ? t1 : m.at(-1).t; if (T < e) thread(i, Math.max(s, T), e, .3, line); if (T > s) thread(i, s, Math.min(T, e), 1, C[i]); });
    const labels = [], marks = [], seen = E.filter(e => e.t <= T && e.t >= a - span * .1 && e.t <= b + span * .1);
    for (const o of O) if (o.t <= T) { const x = X(o.t), sel = picked === o; if (x < -80 || x > W + 80) continue; const h = g.createRadialGradient(x, H / 2, 4, x, H / 2, 70); h.addColorStop(0, fade(both, .33)); h.addColorStop(1, fade(both, 0)); g.fillStyle = h; g.fillRect(x - 70, H / 2 - 70, 140, 140); g.beginPath(); g.arc(x, H / 2, sel ? 12 : 9, 0, 7); g.fillStyle = both; g.fill(); g.lineWidth = 3; g.strokeStyle = ground; g.stroke(); hits.push([x, H / 2, 22, o]); marks.push([x, H / 2]); labels.push({ x, y: H / 2 + 28, text: 'Both changed ' + base(o.file), rank: 0, col: both, e: o, bold: true }); }
    for (const e of seen) {
      const i = lane(e.who), x = X(e.t), sel = picked === e || hover === e;
      if (i < 0) { // you, from the middle to both
        const up = y(0, x), down = y(1, x); g.strokeStyle = you; g.lineWidth = 2; g.setLineDash([2, 6]); g.lineCap = 'round'; g.beginPath(); g.moveTo(x, up); g.lineTo(x, down); g.stroke(); g.setLineDash([]); g.beginPath(); g.arc(x, H / 2, sel ? 10 : 8, 0, 7); g.fillStyle = you; g.fill(); hits.push([x, H / 2, 20, e]); marks.push([x, H / 2]); labels.push({ x, y: H / 2 - 24, text: 'You: ' + clip(e.text, 30), rank: 1, col: you, e }); continue;
      }
      const h = y(i, x), out = i ? 1 : -1;
      if (e.cross) { const x2 = x + 26, h2 = y(1 - i, x2), k = Math.min(1, (T - e.t) / Math.max(.6, span / 160)); g.strokeStyle = C[i]; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, h); g.bezierCurveTo(x + 2, h + (h2 - h) * .5 * k, x2 - 2, h + (h2 - h) * .5 * k, x + 26 * k, h + (h2 - h) * k); g.stroke(); g.beginPath(); g.arc(x + 26 * k, h + (h2 - h) * k, 5, 0, 7); g.fillStyle = C[i]; g.fill(); const mx = x + 13, my = (h + h2) / 2; hits.push([mx, my, 20, e]); labels.push({ x: mx, y: my + (i ? 20 : -20), text: '“' + clip(e.text, 32) + '”', rank: /\?/.test(e.text) ? 1 : 3, col: C[i], e }); }
      const fail = e.ok === false, s = sel ? 3 : 0; g.lineWidth = 2.5; g.strokeStyle = fail ? bad : C[i]; g.fillStyle = ground; g.beginPath();
      if (e.kind === 'edit') { g.fillStyle = C[i]; g.arc(x, h, 6.5 + s, 0, 7); g.fill(); } else if (e.kind === 'run') { g.rect(x - 5.5 - s, h - 5.5 - s, 11 + 2 * s, 11 + 2 * s); g.fillStyle = fail ? bad : ground; g.fill(); g.stroke(); } else if (e.kind === 'start' || e.kind === 'end') { g.arc(x, h, 9 + s, 0, 7); g.fill(); g.stroke(); } else { g.arc(x, h, 4.5 + s, 0, 7); g.fill(); g.stroke(); }
      hits.push([x, h, 14, e]); marks.push([x, h]); if (!e.cross && e.kind !== 'start' && !O.some(o => o.pair[1] === e)) labels.push({ x, y: h + out * 26, step: out * 19, text: short(e), rank: fail ? 1 : e.kind === 'end' ? 2 : e.kind === 'edit' ? 4 : e.kind === 'say' ? 5 : 6, col: fail ? bad : ink, e });
    }
    // labels: the most important first, and only where there's room. Zooming in makes room.
    const taken = [[0, 0, Math.min(W, 420), 40], [0, H - 62, Math.min(W, 420), H - 30], ...marks.map(([x, h]) => [x - 8, h - 8, x + 8, h + 8])], fits = r => !taken.some(o => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1]);
    labels.sort((p, n) => (n.e === picked) - (p.e === picked) || p.rank - n.rank || n.e.t - p.e.t);
    for (const l of labels) { g.font = (l.bold || l.e === picked ? '650 ' : '') + '13px ' + getComputedStyle(root).fontFamily; const w = g.measureText(l.text).width + 12, x = Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, l.x)); if (l.x < 0 || l.x > W) continue;
      for (const d of l.step ? [0, 1, 2, 3] : [0, 1]) { const h = l.y + (l.step || Math.sign(l.y - H / 2) * 20) * d, r = [x - w / 2, h - 10, x + w / 2, h + 10]; if (r[1] < 2 || r[3] > H - 26 || !fits(r)) continue; taken.push(r); g.globalAlpha = .88; g.fillStyle = ground; g.fillRect(r[0], r[1], w, 20); g.globalAlpha = 1; g.fillStyle = l.col; g.fillText(l.text, x, h); hits.push([x, h, 0, l.e, w / 2, 10]); break; } }
    if (T < t1 || playing) { const x = X(T); g.strokeStyle = you; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 46); g.lineTo(x, H - 30); g.stroke(); }
    if (moving) paint();
  }
  const paint = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const short = e => e.kind === 'edit' ? (e.files || []).slice(0, 2).map(base).join(', ') + ((e.files || []).length > 2 ? ' +' + (e.files.length - 2) : '') : e.kind === 'run' ? clip(e.text, 28) + (e.ok === false ? ' failed' : '') : e.kind === 'end' ? (e.ok === false ? 'Stopped' : 'Finished') : clip(e.text, 32);
  const says = e => e.kind === 'both' ? 'Both agents changed ' + e.file : e.kind === 'start' ? e.who + ' started' : e.kind === 'end' ? e.who + (e.ok === false ? ' stopped' : ' finished') : e.kind === 'edit' ? e.who + ' changed ' + (e.files || []).map(base).join(', ') : e.kind === 'run' ? e.who + ' ran a command' + (e.ok === false ? ', and it failed' : '') : e.kind === 'read' ? e.who + ' read the code' : e.kind === 'send' ? (e.who === 'You' ? 'You wrote to the agents' : e.who + ' wrote to ' + (names[1 - lane(e.who)] || 'you')) : e.who + ' said';
  function label() { // the words around the picture, for the moment being shown
    q('#thTime').textContent = clock(T - t0) + ' of ' + clock(t1 - t0); q('#thSeek').value = Math.round((T - t0) / (t1 - t0 || 1) * 1000); q('#thPlay').textContent = playing ? 'Pause' : T < t1 ? 'Play' : 'Replay';
    names.forEach((n, i) => { const m = E.filter(e => e.who === n && e.t <= T).at(-1); q('.n' + i + ' b').textContent = n; q('.n' + i + ' span').textContent = !m ? 'Not started' : m.kind === 'end' ? (m.ok === false ? 'Stopped' : 'Finished') : m.kind === 'start' ? 'Getting started' : m.kind === 'edit' ? 'Changing ' + (m.files || []).map(base).join(', ') : m.kind === 'run' ? 'Ran ' + clip(m.text, 60) : m.kind === 'send' && /\?/.test(m.text) ? 'Asked: ' + clip(m.text, 70) : clip(m.text, 80); });
    const past = E.filter(e => e.t <= T), files = new Set(past.filter(e => e.kind === 'edit').flatMap(e => e.files || [])), both = new Set(O.filter(o => o.t <= T).map(o => o.file)), fails = past.filter(e => e.ok === false).length, sent = past.filter(e => e.kind === 'send').length;
    q('.sum').innerHTML = `<span><b>${files.size}</b> ${files.size === 1 ? 'file' : 'files'} changed</span><span><b>${sent}</b> ${sent === 1 ? 'message' : 'messages'}</span><span><b>${fails}</b> failed ${fails === 1 ? 'step' : 'steps'}</span><span class=${both.size ? 'both' : ''}><b class=${both.size ? 'both' : ''}>${both.size}</b> ${both.size === 1 ? 'file' : 'files'} both agents changed</span>`;
  }
  function pick(e, look = true) {
    picked = e; const s = q('.side'); s.replaceChildren(); const add = (tag, text, c) => { const n = document.createElement(tag); n.textContent = text; if (c) n.className = c; s.append(n); return n; };
    const code = d => { const p = add('pre', ''); for (const l of String(d).split('\n')) { const i = document.createElement('i'); i.textContent = l || ' '; if (/^\+(?!\+\+)/.test(l)) i.className = 'add'; else if (/^-(?!--)/.test(l)) i.className = 'cut'; p.append(i); } };
    if (!e) { add('h3', E.length ? 'Click anything on the threads' : 'Nothing has happened yet'); add('p', E.length ? 'You’ll see the message, the command and what it printed, or the exact change. The thread gets thicker where an agent is busy.' : 'Run an agent and its thread starts here.'); return paint(); }
    add('h3', says(e)); add('small', clock(e.t - t0) + ' into the run');
    if (e.kind === 'both') { add('p', 'Look at this file first when you combine the two branches.'); for (const x of e.pair) { add('p', x.who + ', at ' + clock(x.t - t0)); if (x.detail) code(x.detail); } }
    else { if (e.kind === 'edit') add('p', (e.files || []).join('\n')); else if (e.kind === 'run') code('$ ' + e.text); else if (e.text) add('p', e.text); if (e.detail) code(e.detail); }
    const st = add('div', '', 'step'); for (const [n, d] of [['Previous', -1], ['Next', 1]]) { const k = document.createElement('button'); k.textContent = n; k.onclick = () => step(d); st.append(k); }
    if (look && (X(e.t) < 60 || X(e.t) > W - 60)) { const w = b - a; a = Math.max(t0, Math.min(t1 - w, e.t - w / 2)); b = a + w; } paint();
  }
  const order = () => [...E, ...O].sort((p, n) => p.t - n.t || (p.kind === 'both') - (n.kind === 'both'));
  function step(d) { const s = order(); if (!s.length) return; const i = picked ? s.indexOf(picked) : d > 0 ? -1 : s.length, e = s[Math.max(0, Math.min(s.length - 1, i + d))]; if (e.t > T) { T = e.t; stuck = false; label(); } pick(e); }
  function zoom(k, t) { const full = t1 - t0, w = Math.max(Math.min(8, full), Math.min(full, (b - a) / k)), p = (t - a) / (b - a); touched = w < full; a = Math.max(t0, Math.min(t1 - w, t - w * p)); b = a + w; paint(); }
  const hit = ev => { const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, h = ev.clientY - r.top; let best = null, far = 1e9; for (const [cx, cy, rad, e, hw, hh] of hits) { if (hw ? Math.abs(x - cx) <= hw && Math.abs(h - cy) <= hh : Math.hypot(x - cx, h - cy) <= rad + 4) { const d = hw ? 9 : Math.hypot(x - cx, h - cy); if (d < far) { far = d; best = e; } } } return best; };
  let drag = null; cv.onpointerdown = e => { drag = { x: e.clientX, a, b, moved: false }; try { cv.setPointerCapture(e.pointerId); } catch {} };
  cv.onpointermove = e => { if (drag) { const d = e.clientX - drag.x; if (Math.abs(d) > 4) drag.moved = true; if (drag.moved) { const w = drag.b - drag.a; a = Math.max(t0, Math.min(t1 - w, drag.a - d / (W - L - R) * w)); b = a + w; paint(); } return; } const h = hit(e); if (h !== hover) { hover = h; cv.classList.toggle('on', !!h); paint(); } };
  cv.onpointerup = e => { const d = drag; drag = null; if (d && !d.moved) pick(hit(e), false); }; cv.onpointercancel = () => (drag = null); cv.onpointerleave = () => { hover = null; paint(); };
  cv.addEventListener('wheel', e => { if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { const w = b - a, d = e.deltaX / W * w; a = Math.max(t0, Math.min(t1 - w, a + d)); b = a + w; paint(); e.preventDefault(); return; } const out = e.deltaY > 0; if (out && b - a >= t1 - t0 && !e.ctrlKey) return; e.preventDefault(); zoom(Math.exp(-e.deltaY * .0022), at(e.clientX - cv.getBoundingClientRect().left)); }, { passive: false });
  cv.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { step(d); e.preventDefault(); } else if (e.key === '+' || e.key === '=') zoom(1.6, (a + b) / 2); else if (e.key === '-') zoom(1 / 1.6, (a + b) / 2); };
  q('#thPlay').onclick = () => { if (playing) playing = 0; else { if (T >= t1) { T = t0; if (touched) { const w = b - a; a = t0; b = a + w; } pick(null); } playing = Math.max(1, (t1 - t0) / 26); stuck = false; last = performance.now(); } label(); paint(); };
  q('#thSeek').oninput = e => { playing = 0; T = t0 + e.target.value / 1000 * (t1 - t0); stuck = T >= t1; label(); paint(); };
  q('#thIn').onclick = () => zoom(1.7, picked ? picked.t : T >= t1 ? (a + b) / 2 : T); q('#thOut').onclick = () => zoom(1 / 1.7, (a + b) / 2); q('#thAll').onclick = () => { a = t0; b = t1; touched = false; paint(); };
  const ro = new ResizeObserver(paint); ro.observe(cv); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', paint); new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const view = {
    set(events, o = {}) {
      const mark = picked && picked.t + picked.kind, first = !E.length; names = o.names || names; live = !!o.live; E = events.slice().sort((p, n) => p.t - n.t); for (const e of E) e.cross = crossing(e); O = overlaps();
      t0 = E.length ? E[0].t : 0; t1 = Math.max(t0 + 12, E.length ? E.at(-1).t + 3 : 0, live ? o.now || Date.now() / 1000 : 0); if (stuck && !playing) T = t1; if (!touched || first) { a = t0; b = t1; }
      const again = mark && [...E, ...O].find(e => e.t + e.kind === mark); if (again) picked = again; else pick(null); label(); paint();
    },
    pick: f => pick([...E, ...O].find(f) || null), replay: () => q('#thPlay').click(), reset() { E = []; O = []; picked = null; stuck = true; touched = false; playing = 0; view.set([]); },
  };
  view.set([]); return view;
}
