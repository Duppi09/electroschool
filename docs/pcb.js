// ElectroSchool – jednovrstvý plošný spoj (DPS) ze schématu elektrotechniky:
// pouzdra s nastavitelnou roztečí, rozmístění na desku, automatické trasování po jedné vrstvě,
// kontrola izolačních mezer a export motivu k vyleptání (SVG v měřítku 1:1).
// Bez závislosti na DOM (kreslí do předaného 2D kontextu, testovatelné v jsc).
(function (root) {
'use strict';
const ES = root.ES, IN = 2.54, G = 1.27, CLR = 0.4, EDGE = 1.0;
const SIZES = { s: { name: 'Malá 50 × 50 mm', W: 50, H: 50 }, m: { name: 'Střední 100 × 80 mm', W: 100, H: 80 }, l: { name: 'Velká 160 × 100 mm (Eurokarta)', W: 160, H: 100 } };
const WIDTHS = [[0.6, 'Tenké spoje 0,6 mm'], [0.8, 'Spoje 0,8 mm'], [1.0, 'Silné spoje 1,0 mm'], [1.5, 'Silové spoje 1,5 mm']];

function empty(size) { const s = SIZES[size || 'm']; return { size: size || 'm', W: s.W, H: s.H, pos: {}, fp: {}, tracks: [], tw: 0.8 }; }

// ---------------------------------------------------------------- pouzdra
// Popis pouzdra: typ rozmístění vývodů, výchozí rozteč p (mm), rozteč řad rs, vrták d,
// map = pořadí fyzických vývodů → index svorky ve schématu (null = nezapojený, 'GND'/'VCC' = napájení IO)
const AX = (p, d) => ({ lay: 'line', n: 2, p, d: d || 0.8, map: [0, 1], out: 'axial' });
const RAD = (p, D, extra) => Object.assign({ lay: 'line', n: 2, p, d: 0.8, map: [0, 1], out: 'circle', D }, extra || {});
const TERM = (n, lab) => ({ lay: 'line', n, p: 5.08, d: 1.3, map: Array.from({ length: n }, (_, i) => i), out: 'term', lab, pkg: 'svorkovnice' });
const GATE_PINS = { not: { 1: 0, 2: 1 }, and: { 1: 0, 2: 1, 3: 2 }, or: { 1: 0, 2: 1, 3: 2 }, nand: { 1: 0, 2: 1, 3: 2 }, xor: { 1: 0, 2: 1, 3: 2 }, nor: { 1: 2, 2: 0, 3: 1 } };
const GATE_IC = { not: '74HC04', and: '74HC08', or: '74HC32', nand: '74HC00', nor: '74HC02', xor: '74HC86' };
function base(it) {
  const d = ES.getDef(it.type); if (!d || d.kind !== 'el') return null;
  switch (d.sub) {
    case 'gnd': case 'vcc': case 'vm': return null; // značky napájení a voltmetr se na desku neosazují
    case 'res': return Object.assign(AX(10.16), { pkg: 'rezistor 0,25 W' });
    case 'diode': return Object.assign(AX(7.62), { lab: ['A', 'K'], pkg: 'DO-35', band: true });
    case 'zener': return Object.assign(AX(7.62), { lab: ['K', 'A'], pkg: 'DO-35', band: true });
    case 'ind': return Object.assign(AX(10.16), { pkg: 'tlumivka' });
    case 'fuse': return Object.assign(AX(22.86, 1.3), { pkg: 'držák pojistky 5×20' });
    case 'reed': return Object.assign(AX(15.24), { pkg: 'jazýčkový kontakt' });
    case 'cap': return { lay: 'line', n: 2, p: 5.08, d: 0.8, map: [0, 1], out: 'rect', bw: 7, bh: 3.5, pkg: 'keramický' };
    case 'ecap': return RAD(2.54, 6.3, { lab: ['+', '−'], pkg: 'elektrolyt 6,3 mm', plus: true });
    case 'led': return RAD(2.54, 5, { lab: ['A', 'K'], pkg: 'LED 5 mm', flat: true });
    case 'ldr': return RAD(5.08, 5.2, { pkg: 'fotorezistor' });
    case 'ntc': return RAD(5.08, 4, { pkg: 'termistor' });
    case 'phtr': return RAD(2.54, 5, { lab: ['C', 'E'], pkg: 'fototranzistor 5 mm' });
    case 'buzz': return RAD(7.62, 12, { lab: ['+', '−'], pkg: 'bzučák 12 mm' });
    case 'rgb': return { lay: 'line', n: 4, p: 2.54, d: 0.8, map: [0, 3, 1, 2], out: 'circle', D: 5, lab: ['R', 'K', 'G', 'B'], pkg: 'RGB LED 5 mm' };
    case 'pot': return { lay: 'line', n: 3, p: 5.08, d: 1.0, map: [0, 2, 1], out: 'rect', bw: 10, bh: 10, lab: ['1', 'J', '2'], pkg: 'trimr / potenciometr' };
    case 'npn': case 'pnp': return { lay: 'line', n: 3, p: 2.54, d: 0.8, map: [0, 1, 2], out: 'to92', lab: ['C', 'B', 'E'], pkg: 'TO-92' };
    case 'nmos': return { lay: 'line', n: 3, p: 2.54, d: 1.0, map: [1, 0, 2], out: 'to220', lab: ['G', 'D', 'S'], pkg: 'TO-220 (IRLZ44N)' };
    case 'reg': return { lay: 'line', n: 3, p: 2.54, d: 1.0, map: [0, 1, 2], out: 'to220', lab: ['IN', 'G', 'OUT'], pkg: 'TO-220' };
    case 'opto': return { lay: 'dip', n: 4, p: 2.54, rs: 7.62, d: 0.8, pins: { 1: 0, 2: 1, 3: 3, 4: 2 }, pkg: 'DIP-4' };
    case 'seg7': return { lay: 'dip', n: 10, p: 2.54, rs: 15.24, d: 0.8, pins: { 1: 4, 2: 3, 3: 8, 4: 2, 5: 7, 6: 1, 7: 0, 8: null, 9: 5, 10: 6 }, pkg: 'displej 0,56″ SK' };
    case 'gate': return { lay: 'dip', n: 14, p: 2.54, rs: 7.62, d: 0.8, pins: Object.assign({ 7: 'GND', 14: 'VCC' }, GATE_PINS[d.fn]), pkg: 'DIP-14 ' + GATE_IC[d.fn] };
    case 'push': case 'pushnc': return { lay: 'line', n: 2, p: 5.08, d: 1.0, map: [0, 1], out: 'rect', bw: 6, bh: 6, pkg: 'mikrotlačítko' };
    case 'toggle': return { lay: 'line', n: 2, p: 5.08, d: 1.2, map: [0, 1], out: 'rect', bw: 8, bh: 6, pkg: 'páčkový spínač' };
    case 'spdt': return { lay: 'line', n: 3, p: 2.54, d: 1.0, map: [1, 0, 2], out: 'rect', bw: 9, bh: 4, lab: ['1', 'C', '2'], pkg: 'posuvný přepínač' };
    case 'relay': return { lay: 'relay', n: 5, p: 12.0, rs: 12.2, d: 1.3, pkg: 'relé SRD (Songle)' };
    case 'lamp': return Object.assign(TERM(2), { pkg: 'svorkovnice k žárovce' });
    case 'motor': return Object.assign(TERM(2, ['+', '−']), { pkg: 'svorkovnice k motorku' });
    case 'bat': case 'dc': case 'sq': return Object.assign(TERM(2, ['+', '−']), { pkg: 'svorkovnice napájení' });
    case 'prox': return Object.assign(TERM(3, ['BN', 'BU', 'BK']), { pkg: 'svorkovnice čidla' });
    case 'am': return { lay: 'line', n: 2, p: 2.54, d: 1.0, map: [0, 1], out: 'header', pkg: 'kolíky + propojka (měření proudu)' };
    case 'conv': return { lay: 'module', n: 4, p: d.boost ? 30.48 : 38.1, rs: d.boost ? 12.7 : 15.24, d: 1.2, lab: ['IN+', 'IN−', 'OUT+', 'OUT−'], pkg: d.boost ? 'modul MT3608' : 'modul LM2596' };
    case 'board': return { lay: 'board', p: 2.54, d: 1.0, pkg: 'kolíková lišta k ' + d.name };
  }
  return { lay: 'line', n: (d.terms || []).length, p: 2.54, d: 0.8, map: (d.terms || []).map((_, i) => i), out: 'header', pkg: 'kolíková lišta' };
}
// pouzdro s uživatelskou roztečí; výsledek: plošky v místních souřadnicích (mm, střed v 0,0)
function footprint(it, pcb, nets) {
  const b = base(it); if (!b) return null;
  const o = (pcb && pcb.fp[it.uid]) || {}, p = +o.p > 0 ? +o.p : b.p, rs = +o.rs > 0 ? +o.rs : b.rs, dr = +o.d > 0 ? +o.d : b.d;
  const pads = [], d = ES.getDef(it.type);
  const pad = (x, y, t, lab) => pads.push({ x, y, t, lab: lab || '' });
  if (b.lay === 'line') for (let i = 0; i < b.n; i++) pad(i * p, 0, b.map[i], (b.lab || [])[i] || '');
  else if (b.lay === 'dip') {
    const h = b.n / 2;
    for (let k = 1; k <= b.n; k++) { const left = k <= h, i = left ? k - 1 : b.n - k; pad(left ? 0 : rs, i * p, b.pins[k] === undefined ? null : b.pins[k], String(k)); }
  } else if (b.lay === 'module') { pad(0, 0, 0, 'IN+'); pad(0, rs, 1, 'IN−'); pad(p, 0, 2, 'OUT+'); pad(p, rs, 3, 'OUT−'); }
  else if (b.lay === 'relay') { pad(0, 0, 2, 'COM'); pad(2, -p / 2, 0, 'A1'); pad(2, p / 2, 1, 'A2'); pad(2 + rs, -p / 2, 3, 'NC'); pad(2 + rs, p / 2, 4, 'NO'); }
  else if (b.lay === 'board') {
    const B = root.ES.Elec.BOARDS[d.board], used = [];
    B.pins.forEach((pn, i) => { if (!nets || nets.used(it, i)) used.push([i, pn.n]); });
    used.forEach(([i, n], k) => pad(k * p, 0, i, n));
  }
  if (!pads.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of pads) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, padD = Math.max(1.8, dr + 1.1);
  pads.forEach((q, i) => { q.x -= cx; q.y -= cy; q.d = dr; q.r = padD / 2; q.sq = i === 0; });
  // obrys pro osazovací potisk
  const w = x1 - x0, h = y1 - y0; let box;
  if (b.out === 'circle') box = { type: 'circle', r: b.D / 2 };
  else if (b.out === 'axial') box = { type: 'axial', w: Math.max(2, w - 2.6), h: 2.4 };
  else if (b.out === 'rect') box = { type: 'rect', w: Math.max(b.bw, w + padD), h: Math.max(b.bh, h + padD) };
  else if (b.out === 'to92') box = { type: 'to92', w: w + 2.4, h: 4.6 };
  else if (b.out === 'to220') box = { type: 'to220', w: Math.max(10.2, w + 2.4), h: 4.6 };
  else box = { type: 'rect', w: w + padD + (b.lay === 'dip' ? -2.6 : 0.6), h: h + padD + 0.6 };
  if (b.lay === 'dip') box.notch = true;
  return { it, pads, box, p, rs, d: dr, base: b, pkg: b.pkg, band: b.band, plus: b.plus, flat: b.flat, name: (it.t[0] || '').trim() || d.pre || '?', w: w + padD, h: h + padD };
}

// ---------------------------------------------------------------- spoje (sítě) ze schématu
function netsOf(doc) {
  const sn = ES.buildNets(doc), name = new Map();
  const key = (it, i) => { const t = ES.termsOf(it)[i]; return t ? sn.ofKey.get(t[0] + ',' + t[1]) : undefined; };
  for (const it of doc.items) {
    const d = ES.getDef(it.type); if (d.kind !== 'el') continue;
    if (d.sub === 'gnd') name.set(key(it, 0), 'GND');
    if (d.sub === 'vcc') name.set(key(it, 0), 'VCC');
  }
  const cnt = new Map();
  for (const it of doc.items) if (ES.getDef(it.type).kind === 'el') ES.termsOf(it).forEach((_, i) => { const k = key(it, i); cnt.set(k, (cnt.get(k) || 0) + 1); });
  return {
    of(it, t) { if (t === 'GND' || t === 'VCC') return t; if (t === null || t === undefined) return null; const k = key(it, t); if (k === undefined) return null; return name.get(k) || 'N' + k; },
    used(it, i) { const k = key(it, i); return k !== undefined && (cnt.get(k) || 0) > 1; },
  };
}

// ---------------------------------------------------------------- scéna desky
function rotP(x, y, r) { for (let i = 0; i < (r & 3); i++) { const t = x; x = -y; y = t; } return [x, y]; }
function scene(doc) {
  const pcb = doc.pcb, nets = netsOf(doc), fps = [], pads = [];
  for (const it of doc.items) {
    const f = footprint(it, pcb, nets); if (!f) continue;
    const ps = pcb.pos[it.uid]; if (!ps) continue;
    f.x = ps[0]; f.y = ps[1]; f.r = ps[2] || 0;
    f.abs = f.pads.map(q => { const [dx, dy] = rotP(q.x, q.y, f.r); const a = { x: f.x + dx, y: f.y + dy, r: q.r, d: q.d, sq: q.sq, lab: q.lab, net: nets.of(it, q.t), fp: f, t: q.t }; pads.push(a); return a; });
    fps.push(f);
  }
  return { pcb, fps, pads, nets };
}
const snapG = v => Math.round(v / G) * G;
// Doplní polohy nově přidaných součástek (rozmístění podle schématu), smaže zaniklé.
function sync(doc) {
  if (!doc.pcb) doc.pcb = empty('m');
  const pcb = doc.pcb, nets = netsOf(doc), live = new Set();
  const todo = [];
  for (const it of doc.items) { const f = footprint(it, pcb, nets); if (!f) continue; live.add(String(it.uid)); if (!pcb.pos[it.uid]) todo.push(f); }
  for (const k of Object.keys(pcb.pos)) if (!live.has(k)) { delete pcb.pos[k]; delete pcb.fp[k]; }
  if (todo.length) placeAll(doc, todo);
  return todo.length;
}
// Rozmístění podle polohy ve schématu: rozložení schématu se zmenší na desku (zachová se,
// co je vedle čeho, takže se spoje dobře trasují), překryvy se odsunou na nejbližší volné místo.
function schemaOrient(it) {
  const t = ES.termsOf(it); if (t.length !== 2) return 0;
  const dx = t[1][0] - t[0][0], dy = t[1][1] - t[0][1];
  return Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 1 : 3) : (dx >= 0 ? 0 : 2);
}
function placeAll(doc, list) {
  const pcb = doc.pcb, nets = netsOf(doc), all = !list, GAP = 2.2, M = EDGE + 2.5;
  if (all) { list = []; for (const it of doc.items) { const f = footprint(it, pcb, nets); if (f) list.push(f); } pcb.pos = {}; }
  const occ = [];
  if (!all) for (const f of scene(doc).fps) occ.push(rectOf(f, f.x, f.y, f.r, GAP));
  // cílové polohy ze schématu
  const ctr = f => { const t = ES.termsOf(f.it); let x = 0, y = 0; for (const p of t) { x += p[0]; y += p[1]; } return [x / t.length, y / t.length]; };
  const src = (all ? list : doc.items.map(it => footprint(it, pcb, nets)).filter(Boolean)).map(ctr);
  let sx0 = Infinity, sy0 = Infinity, sx1 = -Infinity, sy1 = -Infinity; for (const [x, y] of src) { sx0 = Math.min(sx0, x); sy0 = Math.min(sy0, y); sx1 = Math.max(sx1, x); sy1 = Math.max(sy1, y); }
  const area = list.reduce((a, f) => a + (f.w + GAP * 2) * (f.h + GAP * 2), 0);
  const fill = Math.min(1, Math.sqrt(area * 2.2 / ((pcb.W - 2 * M) * (pcb.H - 2 * M)))); // využitá část desky
  const kx = (pcb.W - 2 * M) * fill / Math.max(1, sx1 - sx0), ky = (pcb.H - 2 * M) * fill / Math.max(1, sy1 - sy0), k = Math.min(kx, ky);
  const ox = M + ((pcb.W - 2 * M) - (sx1 - sx0) * k) / 2, oy = M + ((pcb.H - 2 * M) - (sy1 - sy0) * k) / 2;
  list.sort((a, b) => b.w * b.h - a.w * a.h); // velké první
  let out = 0;
  for (const f of list) {
    let r = f.base.lay === 'line' && f.pads.length === 2 ? schemaOrient(f.it) : (f.base.lay === 'line' && f.pads.length > 2 && f.base.out === 'term' ? 1 : 0);
    const [w, h] = r & 1 ? [f.h, f.w] : [f.w, f.h], [px, py] = ctr(f), tx = ox + (px - sx0) * k, ty = oy + (py - sy0) * k;
    let best = null;
    for (let rad = 0; rad < Math.max(pcb.W, pcb.H) && !best; rad += G) {
      const cand = [];
      for (let a = 0; a < Math.max(1, Math.round(rad / G) * 8); a++) { const ang = a / Math.max(1, Math.round(rad / G) * 8) * Math.PI * 2; cand.push([tx + rad * Math.cos(ang), ty + rad * Math.sin(ang)]); }
      for (const [x0, y0] of cand) {
        const x = snapPad(f, x0, r, 0), y = snapPad(f, y0, r, 1);
        if (x - w / 2 < M - 1 || y - h / 2 < M - 1 || x + w / 2 > pcb.W - M + 1 || y + h / 2 > pcb.H - M + 1) continue;
        const R = rectOf(f, x, y, r, GAP);
        if (occ.some(o => R[0] < o[2] && R[2] > o[0] && R[1] < o[3] && R[3] > o[1])) continue;
        best = [x, y, R]; break;
      }
    }
    if (best) { pcb.pos[f.it.uid] = [best[0], best[1], r]; occ.push(best[2]); }
    else { pcb.pos[f.it.uid] = [snapG(pcb.W + 8 + w / 2), snapG(EDGE + 4 + out + h / 2), r]; out += h + 4; }
  }
  return out > 0;
}
// střed součástky tak, aby první ploška ležela v rastru 1,27 mm
function snapPad(f, v, r, axis) { const [dx, dy] = rotP(f.pads[0].x, f.pads[0].y, r), o = axis ? dy : dx; return snapG(v + o) - o; }
function rectOf(f, x, y, r, g) { g = g === undefined ? 1.5 : g; const [w, h] = r & 1 ? [f.h, f.w] : [f.w, f.h]; return [x - w / 2 - g, y - h / 2 - g, x + w / 2 + g, y + h / 2 + g]; }

// ---------------------------------------------------------------- geometrie
function segPt(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy; let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function segSeg(a, b, c, d) {
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(segPt(a[0], a[1], c[0], c[1], d[0], d[1]), segPt(b[0], b[1], c[0], c[1], d[0], d[1]), segPt(c[0], c[1], a[0], a[1], b[0], b[1]), segPt(d[0], d[1], a[0], a[1], b[0], b[1]));
}
function trackNear(t, x, y, r) { const P = t.pts; for (let i = 1; i < P.length; i++) if (segPt(x, y, P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]) <= r) return true; return P.length === 1 && Math.hypot(P[0][0] - x, P[0][1] - y) <= r; }

// Síť spoje = síť plošek, kterých se dotýká. Spoj spojující dvě různé sítě je chybný.
function trackNets(sc, t) {
  const s = new Set();
  for (const q of sc.pads) { if (!q.net) continue; const e = t.pts, a = e[0], b = e[e.length - 1]; if (Math.hypot(a[0] - q.x, a[1] - q.y) <= q.r + 0.05 || Math.hypot(b[0] - q.x, b[1] - q.y) <= q.r + 0.05) s.add(q.net); }
  return s;
}
// Připojenost: skupiny plošek propojené spoji (pro čáry nespojených spojů)
function connectivity(sc) {
  const pcb = sc.pcb, P = sc.pads, n = P.length, T = pcb.tracks, par = [];
  for (let i = 0; i < n + T.length; i++) par.push(i);
  const f = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }, u = (a, b) => { a = f(a); b = f(b); if (a !== b) par[a] = b; };
  T.forEach((t, k) => {
    const ends = t.j ? [t.pts[0], t.pts[t.pts.length - 1]] : t.pts;
    P.forEach((q, i) => { if (ends.some(p => Math.hypot(p[0] - q.x, p[1] - q.y) <= q.r + 0.05) || (!t.j && trackNear(t, q.x, q.y, q.r * 0.6))) u(n + k, i); });
  });
  for (let a = 0; a < T.length; a++) for (let b = a + 1; b < T.length; b++) {
    const A = T[a], B = T[b]; if (A.j || B.j) continue;
    const ea = [A.pts[0], A.pts[A.pts.length - 1]], eb = [B.pts[0], B.pts[B.pts.length - 1]];
    if (ea.some(p => trackNear(B, p[0], p[1], 0.3)) || eb.some(p => trackNear(A, p[0], p[1], 0.3))) u(n + a, n + b);
  }
  return { group: i => f(i) };
}
// chybějící spoje: dvojice plošek stejné sítě v různých skupinách (minimální kostra)
function ratsnest(sc) {
  const C = connectivity(sc), by = new Map(), out = [];
  sc.pads.forEach((q, i) => { if (!q.net) return; if (!by.has(q.net)) by.set(q.net, []); by.get(q.net).push(i); });
  for (const [net, idx] of by) {
    const groups = new Map(); for (const i of idx) { const g = C.group(i); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(i); }
    if (groups.size < 2) continue;
    const G_ = [...groups.values()], inT = [G_.shift()];
    while (G_.length) {
      let best = null;
      for (const A of inT) for (const a of A) for (let gi = 0; gi < G_.length; gi++) for (const b of G_[gi]) {
        const d = Math.hypot(sc.pads[a].x - sc.pads[b].x, sc.pads[a].y - sc.pads[b].y); if (!best || d < best.d) best = { d, a, b, gi };
      }
      out.push({ net, a: sc.pads[best.a], b: sc.pads[best.b] }); inT.push(G_.splice(best.gi, 1)[0]);
    }
  }
  return out;
}
// kontrola izolačních mezer mezi mědí různých sítí a okrajem desky
function drc(sc) {
  const pcb = sc.pcb, bad = [], T = pcb.tracks.filter(t => !t.j), mn = CLR - 0.05;
  const tn = T.map(t => [...trackNets(sc, t)][0] || null);
  T.forEach((t, k) => {
    const w = t.w || pcb.tw;
    for (const q of sc.pads) {
      if (q.net && tn[k] === q.net) continue;
      if (!q.net && trackNets(sc, t).size === 0) continue;
      for (let i = 1; i < t.pts.length; i++) { const d = segPt(q.x, q.y, t.pts[i - 1][0], t.pts[i - 1][1], t.pts[i][0], t.pts[i][1]) - q.r - w / 2; if (d < mn) { bad.push([q.x, q.y]); break; } }
    }
    for (let m = k + 1; m < T.length; m++) {
      if (tn[k] && tn[k] === tn[m]) continue; const u = T[m], w2 = u.w || pcb.tw;
      for (let i = 1; i < t.pts.length; i++) for (let j = 1; j < u.pts.length; j++) {
        const d = segSeg(t.pts[i - 1], t.pts[i], u.pts[j - 1], u.pts[j]) - w / 2 - w2 / 2;
        if (d < mn) { bad.push([(t.pts[i - 1][0] + t.pts[i][0]) / 2, (t.pts[i - 1][1] + t.pts[i][1]) / 2]); i = t.pts.length; break; }
      }
    }
    if (trackNets(sc, t).size > 1) bad.push(t.pts[0]);
  });
  for (let i = 0; i < sc.pads.length; i++) for (let j = i + 1; j < sc.pads.length; j++) {
    const a = sc.pads[i], b = sc.pads[j]; if (a.net && a.net === b.net) continue;
    if (Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r < mn) bad.push([(a.x + b.x) / 2, (a.y + b.y) / 2]);
  }
  for (const q of sc.pads) if (q.x - q.r < 0 || q.y - q.r < 0 || q.x + q.r > pcb.W || q.y + q.r > pcb.H) bad.push([q.x, q.y]);
  return bad;
}
// po přesunu součástky / změně schématu: smazat spoje, které spojují různé sítě nebo se dotýkají cizích plošek
function validate(doc) {
  const sc = scene(doc), pcb = doc.pcb; let n = 0;
  pcb.tracks = pcb.tracks.filter(t => {
    const ns = trackNets(sc, t); if (ns.size > 1) { n++; return false; }
    if (t.j) { if (!ns.size) { n++; return false; } return true; }
    const net = [...ns][0], w = t.w || pcb.tw;
    for (const q of sc.pads) if (q.net !== net || !net) { for (let i = 1; i < t.pts.length; i++) if (segPt(q.x, q.y, t.pts[i - 1][0], t.pts[i - 1][1], t.pts[i][0], t.pts[i][1]) < q.r + w / 2 + CLR - 0.1) { n++; return false; } }
    return true;
  });
  return n;
}
// smaže spoje dotýkající se plošek dané součástky (před přetrasováním po přesunu)
function detach(doc, uids) {
  const sc = scene(doc), pads = sc.pads.filter(q => uids.has(q.fp.it.uid)); let n = 0;
  doc.pcb.tracks = doc.pcb.tracks.filter(t => { if (pads.some(q => trackNear(t, q.x, q.y, q.r + 0.05))) { n++; return false; } return true; });
  return n;
}

// ---------------------------------------------------------------- trasování (A* v rastru 1,27 mm, jedna vrstva)
function Heap() { const a = []; return { push(v, p) { a.push([p, v]); let i = a.length - 1; while (i) { const j = (i - 1) >> 1; if (a[j][0] <= a[i][0]) break; [a[i], a[j]] = [a[j], a[i]]; i = j; } },
  pop() { const t = a[0], e = a.pop(); if (a.length) { a[0] = e; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; } } return t[1]; },
  get size() { return a.length; } }; }
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

function router(sc, w) {
  const pcb = sc.pcb, NX = Math.floor(pcb.W / G) + 1, NY = Math.floor(pcb.H / G) + 1, N = NX * NY;
  const ids = new Map(), nid = s => { if (!s) return -3; if (!ids.has(s)) ids.set(s, ids.size); return ids.get(s); };
  const blk = new Int32Array(N).fill(-1), occ = new Int32Array(N).fill(-1), tb = new Int32Array(N).fill(-1), hist = new Float32Array(N), halo = w > 0.85 ? 1 : 0;
  const cx = i => (i % NX) * G, cy = i => Math.floor(i / NX) * G;
  // okraj desky
  for (let i = 0; i < N; i++) { const x = cx(i), y = cy(i); if (x < EDGE + w / 2 || y < EDGE + w / 2 || x > pcb.W - EDGE - w / 2 || y > pcb.H - EDGE - w / 2) blk[i] = -2; }
  const padCells = new Map();
  for (const q of sc.pads) {
    const n = nid(q.net), R = q.r + CLR + w / 2, own = [];
    const i0 = Math.floor((q.x - R) / G), i1 = Math.ceil((q.x + R) / G), j0 = Math.floor((q.y - R) / G), j1 = Math.ceil((q.y + R) / G);
    for (let j = Math.max(0, j0); j <= Math.min(NY - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(NX - 1, i1); i++) {
      const c = j * NX + i, d = Math.hypot(i * G - q.x, j * G - q.y);
      if (d < R - 1e-6) { if (blk[c] === -1) blk[c] = n; else if (blk[c] !== n) blk[c] = -2; }
      if (d <= Math.max(q.r, G * 0.72)) own.push(c);
    }
    padCells.set(q, own);
  }
  // pod ploškou vlastní sítě je cesta volná, i kdyby kraj zasahoval do okraje desky
  for (const [q, own] of padCells) { const n = nid(q.net); for (const c of own) if (blk[c] === -2 && !sc.pads.some(o => o !== q && o.net !== q.net && Math.hypot(o.x - cx(c), o.y - cy(c)) < o.r + CLR + w / 2)) blk[c] = n; }
  const mark = (t, n) => { // zapsat stávající spoj do obsazení
    const P = t.pts, tw = t.w || w;
    for (let k = 1; k < P.length; k++) {
      const [ax, ay] = P[k - 1], [bx, by] = P[k], L = Math.hypot(bx - ax, by - ay), st = Math.max(1, Math.ceil(L / (G / 3)));
      for (let s = 0; s <= st; s++) {
        const x = ax + (bx - ax) * s / st, y = ay + (by - ay) * s / st, rr = (tw + w) / 2 + CLR;
        const i0 = Math.floor((x - rr) / G), i1 = Math.ceil((x + rr) / G), j0 = Math.floor((y - rr) / G), j1 = Math.ceil((y + rr) / G);
        for (let j = Math.max(0, j0); j <= Math.min(NY - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(NX - 1, i1); i++) {
          const c = j * NX + i, d = Math.hypot(i * G - x, j * G - y);
          if (d < G * 0.5) occ[c] = occ[c] === -1 || occ[c] === n ? n : -2;
          else if (d < rr - 1e-6) { if (tb[c] === -1) tb[c] = n; else if (tb[c] !== n) tb[c] = -2; }
        }
      }
    }
  };
  const free = (c, n) => (blk[c] === -1 || blk[c] === n) && (occ[c] === -1 || occ[c] === n) && (tb[c] === -1 || tb[c] === n);
  const soft = (c, n) => blk[c] === -1 || blk[c] === n;
  const other = (c, n) => (occ[c] !== -1 && occ[c] !== n) || (tb[c] !== -1 && tb[c] !== n);
  const haloOk = (c, n) => { if (!halo) return true; const i = c % NX, j = (c / NX) | 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue; const o = occ[jj * NX + ii]; if (o !== -1 && o !== n) return false; } return true; };
  // A*: ze sady startovních buněk do cílových buněk; stav = buňka × směr (penalizace zalomení)
  function astar(n, starts, targets, tx, ty, rip) {
    const T = new Set(targets), g = new Float32Array(N * 9).fill(Infinity), from = new Int32Array(N * 9).fill(-1), hp = Heap();
    const h = c => { const dx = Math.abs(cx(c) - tx) / G, dy = Math.abs(cy(c) - ty) / G; return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    for (const c of starts) { const s = c * 9 + 8; g[s] = 0; hp.push(s, h(c)); }
    let it = 0;
    while (hp.size && it++ < 400000) {
      const s = hp.pop(), c = (s / 9) | 0, dir = s % 9;
      if (T.has(c)) { const path = []; let k = s; while (k >= 0) { path.push((k / 9) | 0); k = from[k]; } return path; }
      const i = c % NX, j = (c / NX) | 0, gs = g[s];
      for (let k = 0; k < 8; k++) {
        const [a, b] = DIRS[k], ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue;
        const nc = jj * NX + ii;
        if (rip) { if (!soft(nc, n)) continue; if (a && b && (!soft(j * NX + ii, n) || !soft(jj * NX + i, n))) continue; }
        else { if (!free(nc, n) || !haloOk(nc, n)) continue; if (a && b && (!free(j * NX + ii, n) || !free(jj * NX + i, n))) continue; } // diagonála jen mezi volnými buňkami
        const turn = dir === 8 || dir === k ? 0 : (DIRS[dir][0] * a + DIRS[dir][1] * b > 0 ? 0.35 : 1.2);
        const ng = gs + (a && b ? 1.414 : 1) + turn + (occ[nc] === n ? -0.3 : 0) + (rip && other(nc, n) ? 12 + hist[nc] : 0), ns = nc * 9 + k;
        if (ng < g[ns]) { g[ns] = ng; from[ns] = s; hp.push(ns, ng + h(nc)); }
      }
    }
    return null;
  }
  return { nid, mark, astar, padCells, occ, NX, cx, cy, blk, hist };
}
function simplify(pts) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) { const a = out[out.length - 1], b = pts[i], c = pts[i + 1]; if (Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 1e-6) out.push(b); }
  out.push(pts[pts.length - 1]); return out.map(p => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]);
}
// Natrasuje chybějící spoje (stávající ponechá). Vrací { routed, failed, tracks }.
function autoroute(doc, opt) {
  opt = opt || {};
  const pcb = doc.pcb, w = pcb.tw || 0.8, keep = pcb.tracks.slice(), t0 = Date.now();
  const attempt = order => {
    const sc = scene(doc); pcb.tracks = keep.slice();
    let R = null; const hist = new Map();
    const rebuild = () => { R = router(sc, w); for (const t of pcb.tracks) if (!t.j) R.mark(t, R.nid(t.net || [...trackNets(sc, t)][0])); for (const [c, v] of hist) R.hist[c] = v; };
    rebuild();
    const miss = ratsnest(sc); let nets = [...new Set(miss.map(m => m.net))];
    const hp = net => { const ps = sc.pads.filter(q => q.net === net); const xs = ps.map(q => q.x), ys = ps.map(q => q.y); return Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys); };
    nets.sort((a, b) => hp(a) - hp(b)); if (order) nets = order(nets);
    const queue = nets.slice(), LIMIT = opt.rips === undefined ? nets.length * 3 + 10 : opt.rips; let rips = 0, failed = [], routed = 0;
    while (queue.length && Date.now() - t0 < (opt.budget || 3000)) {
      const net = queue.shift(), n = R.nid(net);
      const bad = new Set(); // plošky, ke kterým se cestu najít nepodařilo
      for (;;) {
        const C = connectivity(sc), pads = sc.pads.filter(q => q.net === net), gs = new Map();
        pads.forEach(q => { const g = C.group(sc.pads.indexOf(q)); if (!gs.has(g)) gs.set(g, []); gs.get(g).push(q); });
        if (gs.size < 2) break;
        const groups = [...gs.values()], A = groups[0], gA = C.group(sc.pads.indexOf(A[0]));
        const rest = groups.slice(1).flat().filter(q => !bad.has(q)); if (!rest.length) break;
        const starts = new Set(); for (const q of A) for (const c of R.padCells.get(q)) starts.add(c);
        for (let c = 0; c < R.occ.length; c++) if (R.occ[c] === n) { const x = R.cx(c), y = R.cy(c); if (pcb.tracks.some((t, k) => !t.j && C.group(sc.pads.length + k) === gA && trackNear(t, x, y, 0.3))) starts.add(c); }
        let best = null; for (const b of rest) for (const a of A) { const d = Math.hypot(a.x - b.x, a.y - b.y); if (!best || d < best.d) best = { d, b }; }
        const tgt = best.b;
        let path = R.astar(n, [...starts], R.padCells.get(tgt), tgt.x, tgt.y), victims = null;
        if (!path && rips < LIMIT) { // vytrhnout překážející spoje jiných sítí a vést je znovu
          path = R.astar(n, [...starts], R.padCells.get(tgt), tgt.x, tgt.y, true);
          if (path) victims = new Set();
        }
        if (!path) { failed.push({ net, b: tgt }); for (const q of groups.find(g => g.includes(tgt))) bad.add(q); continue; }
        const pts = path.map(c => [R.cx(c), R.cy(c)]); // od cíle ke startu
        pts.unshift([tgt.x, tgt.y]);
        const s0 = path[path.length - 1], sp = A.find(q => R.padCells.get(q).includes(s0)); if (sp) pts.push([sp.x, sp.y]);
        const t = { pts: simplify(pts), w, net };
        if (victims) {
          for (const u of pcb.tracks) if (!u.j && u.net !== net) {
            const uw = u.w || w; let hitT = false;
            for (let i = 1; i < t.pts.length && !hitT; i++) for (let j = 1; j < u.pts.length; j++) if (segSeg(t.pts[i - 1], t.pts[i], u.pts[j - 1], u.pts[j]) < (w + uw) / 2 + CLR - 0.02) { hitT = true; break; }
            if (hitT) victims.add(u.net || [...trackNets(sc, u)][0]);
          }
          victims.delete(net);
          pcb.tracks = pcb.tracks.filter(u => u.j || !victims.has(u.net || [...trackNets(sc, u)][0]));
          for (const c of path) hist.set(c, (hist.get(c) || 0) + 3);
          rips++; pcb.tracks.push(t); rebuild();
          for (const v of victims) if (!queue.includes(v)) queue.push(v);
        } else { pcb.tracks.push(t); R.mark(t, n); }
        routed++;
      }
    }
    let len = 0; for (const t of pcb.tracks) for (let k = 1; k < t.pts.length; k++) len += Math.hypot(t.pts[k][0] - t.pts[k - 1][0], t.pts[k][1] - t.pts[k - 1][1]);
    return { failed: ratsnest(sc), routed, len, tracks: pcb.tracks.slice() };
  };
  let best = attempt(null);
  const tries = [nets => { const f = new Set(best.failed.map(x => x.net)); return nets.filter(n => f.has(n)).concat(nets.filter(n => !f.has(n))); }, nets => nets.slice().reverse(),
    nets => { const s = nets.slice(); for (let i = s.length - 1; i > 0; i--) { const j = (i * 7919 + 13) % (i + 1); [s[i], s[j]] = [s[j], s[i]]; } return s; }];
  for (const o of tries) { if (!best.failed.length || Date.now() - t0 > (opt.budget || 2500)) break; const r = attempt(o); if (r.failed.length < best.failed.length || (r.failed.length === best.failed.length && r.len < best.len)) best = r; }
  pcb.tracks = best.tracks; for (const t of pcb.tracks) delete t.net;
  const left = ratsnest(scene(doc));
  return { routed: best.routed, failed: left.length, ms: Date.now() - t0 };
}
// drátové propojky (na straně součástek) pro spoje, které po jedné vrstvě vést nejde
function addJumpers(doc) {
  const miss = ratsnest(scene(doc));
  for (const m of miss) doc.pcb.tracks.push({ j: true, pts: [[m.a.x, m.a.y], [m.b.x, m.b.y]] });
  return miss.length;
}
// ruční spoj mezi dvěma ploškami stejné sítě
function routePair(doc, a, b) {
  const pcb = doc.pcb, w = pcb.tw || 0.8, sc = scene(doc), R = router(sc, w);
  const A = sc.pads.find(q => q.fp.it.uid === a.fp.it.uid && q.t === a.t && q.lab === a.lab), B = sc.pads.find(q => q.fp.it.uid === b.fp.it.uid && q.t === b.t && q.lab === b.lab);
  if (!A || !B || !A.net || A.net !== B.net) return null;
  for (const t of pcb.tracks) if (!t.j) R.mark(t, R.nid([...trackNets(sc, t)][0]));
  const n = R.nid(A.net), path = R.astar(n, R.padCells.get(A), R.padCells.get(B), B.x, B.y); if (!path) return null;
  const pts = path.map(c => [R.cx(c), R.cy(c)]); pts.unshift([B.x, B.y]); pts.push([A.x, A.y]);
  const t = { pts: simplify(pts), w }; pcb.tracks.push(t); return t;
}

// ---------------------------------------------------------------- kreslení
const COL = { board: '#2f6b3c', boardEdge: '#1e4a28', cu: '#d08a3c', cuSel: '#4c9bff', hole: '#1b1b1b', silk: '#f4f4f0', rat: '#ffd23f', bad: '#ff3b30' };
function drawOutline(c, f, col, lw) {
  const b = f.box; c.strokeStyle = col; c.lineWidth = lw; c.beginPath();
  if (b.type === 'circle') { c.arc(0, 0, b.r, 0, 7); if (f.flat) { c.moveTo(b.r * 0.85, -b.r * 0.55); c.lineTo(b.r * 0.85, b.r * 0.55); } }
  else if (b.type === 'axial') { c.rect(-b.w / 2, -b.h / 2, b.w, b.h); const W = f.pads[1].x - f.pads[0].x; c.moveTo(-W / 2 + 1, 0); c.lineTo(-b.w / 2, 0); c.moveTo(b.w / 2, 0); c.lineTo(W / 2 - 1, 0); }
  else if (b.type === 'to92') { c.moveTo(-b.w / 2, 1.2); c.lineTo(b.w / 2, 1.2); c.arc(0, 1.2, b.w / 2, 0, Math.PI, true); }
  else if (b.type === 'to220') { c.rect(-b.w / 2, -1.6, b.w, 4.6); c.moveTo(-b.w / 2, 1.6); c.lineTo(b.w / 2, 1.6); }
  else { c.rect(-b.w / 2, -b.h / 2, b.w, b.h); if (b.notch) { c.moveTo(-1.2, -b.h / 2); c.arc(0, -b.h / 2, 1.2, Math.PI, 0, true); } }
  c.stroke();
  if (f.band) { const W = f.box.w; c.fillStyle = col; const x = f.base.lab && f.base.lab[1] === 'K' ? W / 2 - 1 : -W / 2 + 0.4; c.fillRect(x, -b.h / 2, 0.6, b.h); }
  if (f.plus) { c.fillStyle = col; c.font = '2px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('+', f.pads[0].x, -b.r - 1.2 > -b.r ? 0 : -b.r + 1.4); }
}
// opt: { sel: Set uid, tsel: index spoje, rats, bad, bottom (pohled zespodu), mouse, hoverPad }
function draw(c, sc, opt) {
  opt = opt || {};
  const pcb = sc.pcb;
  c.save();
  if (opt.bottom) { c.translate(pcb.W, 0); c.scale(-1, 1); }
  c.fillStyle = COL.board; c.fillRect(0, 0, pcb.W, pcb.H); c.strokeStyle = COL.boardEdge; c.lineWidth = 0.4; c.strokeRect(0, 0, pcb.W, pcb.H);
  // rastr 2,54 mm
  c.fillStyle = 'rgba(255,255,255,.13)'; for (let x = IN; x < pcb.W; x += IN) for (let y = IN; y < pcb.H; y += IN) c.fillRect(x - 0.1, y - 0.1, 0.2, 0.2);
  // měď: spoje
  c.lineCap = 'round'; c.lineJoin = 'round';
  pcb.tracks.forEach((t, k) => {
    if (t.j) return;
    c.strokeStyle = k === opt.tsel ? COL.cuSel : COL.cu; c.globalAlpha = opt.bottom ? 1 : 0.92; c.lineWidth = t.w || pcb.tw;
    c.beginPath(); t.pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke();
  });
  c.globalAlpha = 1;
  for (const q of sc.pads) {
    c.fillStyle = q === opt.hoverPad ? COL.cuSel : COL.cu;
    if (q.sq) c.fillRect(q.x - q.r, q.y - q.r, 2 * q.r, 2 * q.r); else { c.beginPath(); c.arc(q.x, q.y, q.r, 0, 7); c.fill(); }
    c.fillStyle = COL.hole; c.beginPath(); c.arc(q.x, q.y, q.d / 2, 0, 7); c.fill();
  }
  // osazovací potisk (jen pohled shora)
  if (!opt.bottom) for (const f of sc.fps) {
    c.save(); c.translate(f.x, f.y); c.rotate(f.r * Math.PI / 2);
    drawOutline(c, f, opt.sel && opt.sel.has(f.it.uid) ? '#7cc4ff' : COL.silk, opt.sel && opt.sel.has(f.it.uid) ? 0.35 : 0.2);
    c.restore();
    const [w, h] = f.r & 1 ? [f.h, f.w] : [f.w, f.h];
    c.fillStyle = COL.silk; c.font = '600 1.9px -apple-system, Helvetica, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'bottom';
    const big = Math.max(w, h) > 14;
    c.fillText(f.name, f.x, big ? f.y + 1 : f.y - h / 2 - 0.4);
    if (opt.labels !== false) { c.font = '1px -apple-system, Helvetica, Arial, sans-serif'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(255,255,255,.85)';
      for (const q of f.abs) if (q.lab && f.abs.length > 1 && (f.base.lay === 'board' || f.base.lay === 'module' || f.base.lay === 'relay' || f.base.lab)) c.fillText(q.lab, q.x, q.y + q.r + 0.8); }
  }
  // drátové propojky (strana součástek)
  pcb.tracks.forEach((t, k) => { if (!t.j) return; const a = t.pts[0], b = t.pts[t.pts.length - 1]; c.strokeStyle = k === opt.tsel ? COL.cuSel : '#e0e0e0'; c.lineWidth = 0.6; c.setLineDash([1.2, 0.8]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.setLineDash([]); });
  if (opt.rats) { c.strokeStyle = COL.rat; c.lineWidth = 0.22; c.setLineDash([0.8, 0.6]); for (const r of opt.rats) { c.beginPath(); c.moveTo(r.a.x, r.a.y); c.lineTo(r.b.x, r.b.y); c.stroke(); } c.setLineDash([]); }
  if (opt.bad) { c.strokeStyle = COL.bad; c.lineWidth = 0.35; for (const [x, y] of opt.bad) { c.beginPath(); c.arc(x, y, 1.6, 0, 7); c.stroke(); } }
  c.restore();
}

// ---------------------------------------------------------------- export k leptání (SVG 1:1)
function svg(doc, kind, mirror) {
  const sc = scene(doc), pcb = sc.pcb, W = pcb.W, H = pcb.H, m = 5, f2 = v => Math.round(v * 1000) / 1000;
  const tf = mirror ? ' transform="translate(' + f2(W) + ',0) scale(-1,1)"' : '';
  let s = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="' + (W + 2 * m) + 'mm" height="' + (H + 2 * m + 8) + 'mm" viewBox="' + (-m) + ' ' + (-m) + ' ' + (W + 2 * m) + ' ' + (H + 2 * m + 8) + '">\n';
  s += '<rect x="' + (-m) + '" y="' + (-m) + '" width="' + (W + 2 * m) + '" height="' + (H + 2 * m + 8) + '" fill="#fff"/>\n';
  const title = { cu: 'Měď (strana spojů) – motiv k leptání' + (mirror ? ', zrcadleně' : ', pohled ze strany součástek'), silk: 'Osazovací plán (strana součástek)', drill: 'Vrtací plán' }[kind];
  s += '<text x="0" y="' + f2(H + 5) + '" font-family="Helvetica,Arial" font-size="2.2">' + esc(title) + ' · ' + W + ' × ' + H + ' mm · tisk v měřítku 100 %</text>\n';
  s += '<g' + tf + '>\n';
  if (kind === 'cu') {
    s += '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="none" stroke="#000" stroke-width="0.15"/>\n';
    for (const t of pcb.tracks) if (!t.j) s += '<polyline points="' + t.pts.map(p => f2(p[0]) + ',' + f2(p[1])).join(' ') + '" fill="none" stroke="#000" stroke-width="' + (t.w || pcb.tw) + '" stroke-linecap="round" stroke-linejoin="round"/>\n';
    for (const q of sc.pads) {
      s += q.sq ? '<rect x="' + f2(q.x - q.r) + '" y="' + f2(q.y - q.r) + '" width="' + f2(2 * q.r) + '" height="' + f2(2 * q.r) + '" fill="#000"/>\n' : '<circle cx="' + f2(q.x) + '" cy="' + f2(q.y) + '" r="' + f2(q.r) + '" fill="#000"/>\n';
      s += '<circle cx="' + f2(q.x) + '" cy="' + f2(q.y) + '" r="0.35" fill="#fff"/>\n'; // středicí důlek pro vrtání
    }
  } else if (kind === 'silk') {
    s += '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="none" stroke="#000" stroke-width="0.25"/>\n';
    for (const t of pcb.tracks) if (!t.j) s += '<polyline points="' + t.pts.map(p => f2(p[0]) + ',' + f2(p[1])).join(' ') + '" fill="none" stroke="#e8c9a6" stroke-width="' + (t.w || pcb.tw) + '" stroke-linecap="round" stroke-linejoin="round"/>\n';
    for (const t of pcb.tracks) if (t.j) { const a = t.pts[0], b = t.pts[t.pts.length - 1]; s += '<line x1="' + f2(a[0]) + '" y1="' + f2(a[1]) + '" x2="' + f2(b[0]) + '" y2="' + f2(b[1]) + '" stroke="#000" stroke-width="0.5"/>\n'; }
    for (const q of sc.pads) s += '<circle cx="' + f2(q.x) + '" cy="' + f2(q.y) + '" r="' + f2(q.r) + '" fill="none" stroke="#777" stroke-width="0.15"/>\n';
    for (const f of sc.fps) {
      s += '<g transform="translate(' + f2(f.x) + ',' + f2(f.y) + ') rotate(' + f.r * 90 + ')" fill="none" stroke="#000" stroke-width="0.25">' + outlineSvg(f) + '</g>\n';
      const [w, h] = f.r & 1 ? [f.h, f.w] : [f.w, f.h], big = Math.max(w, h) > 14;
      s += '<text x="' + f2(f.x) + '" y="' + f2(big ? f.y + 1 : f.y - h / 2 - 0.4) + '" font-family="Helvetica,Arial" font-size="1.9" text-anchor="middle">' + esc(f.name) + '</text>\n';
    }
  } else {
    s += '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="none" stroke="#000" stroke-width="0.25"/>\n';
    for (const q of sc.pads) s += '<circle cx="' + f2(q.x) + '" cy="' + f2(q.y) + '" r="' + f2(q.d / 2) + '" fill="#000"/>\n';
  }
  s += '</g>\n';
  if (kind === 'drill') {
    const by = {}; for (const q of sc.pads) by[q.d] = (by[q.d] || 0) + 1;
    s += '<text x="0" y="' + f2(H + 9.5) + '" font-family="Helvetica,Arial" font-size="2.6">Vrtáky: ' + Object.keys(by).sort().map(d => '⌀ ' + String(d).replace('.', ',') + ' mm × ' + by[d]).join(' · ') + '</text>\n';
  }
  return s + '</svg>\n';
}
function outlineSvg(f) {
  const b = f.box, r2 = v => Math.round(v * 1000) / 1000;
  if (b.type === 'circle') return '<circle r="' + r2(b.r) + '"/>';
  if (b.type === 'axial') return '<rect x="' + r2(-b.w / 2) + '" y="' + r2(-b.h / 2) + '" width="' + r2(b.w) + '" height="' + r2(b.h) + '"/>';
  if (b.type === 'to92') return '<path d="M' + r2(-b.w / 2) + ',1.2 L' + r2(b.w / 2) + ',1.2 A' + r2(b.w / 2) + ',' + r2(b.w / 2) + ' 0 0 0 ' + r2(-b.w / 2) + ',1.2"/>';
  if (b.type === 'to220') return '<rect x="' + r2(-b.w / 2) + '" y="-1.6" width="' + r2(b.w) + '" height="4.6"/><line x1="' + r2(-b.w / 2) + '" y1="1.6" x2="' + r2(b.w / 2) + '" y2="1.6"/>';
  return '<rect x="' + r2(-b.w / 2) + '" y="' + r2(-b.h / 2) + '" width="' + r2(b.w) + '" height="' + r2(b.h) + '"/>';
}
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
// kusovník
function bom(doc) {
  const sc = scene(doc), rows = new Map();
  for (const f of sc.fps) { const d = ES.getDef(f.it.type), val = d.params && d.params[0] && d.params[0][2] !== 'sketch' ? (f.it.t[d.params[0][0]] || d.params[0][2]) : ''; const k = d.name + '|' + val + '|' + f.pkg; if (!rows.has(k)) rows.set(k, { name: d.name, val, pkg: f.pkg, refs: [] }); rows.get(k).refs.push(f.name); }
  return [...rows.values()];
}

// ---------------------------------------------------------------- uložení do .cad
function toFile(p, items) {
  const ix = new Map(items.map((it, i) => [it.uid, i])), j = { v: 1, size: p.size, W: p.W, H: p.H, tw: p.tw, pos: {}, fp: {}, tracks: p.tracks };
  for (const k in p.pos) if (ix.has(+k)) j.pos[ix.get(+k)] = p.pos[k].map(v => Math.round(v * 1000) / 1000);
  for (const k in p.fp) if (ix.has(+k)) j.fp[ix.get(+k)] = p.fp[k];
  return j;
}
function fromFile(j, items) {
  const p = empty(j.size || 'm'); p.W = +j.W || p.W; p.H = +j.H || p.H; p.tw = +j.tw || 0.8; p.tracks = Array.isArray(j.tracks) ? j.tracks : [];
  const U = i => items[i] && items[i].uid;
  for (const k in j.pos || {}) if (U(+k)) p.pos[U(+k)] = j.pos[k];
  for (const k in j.fp || {}) if (U(+k)) p.fp[U(+k)] = j.fp[k];
  return p;
}
function hasData(p) { return !!(p && (Object.keys(p.pos).length || p.tracks.length)); }

ES.PCB = { SIZES, WIDTHS, G, IN, empty, base, footprint, netsOf, scene, sync, placeAll, autoroute, addJumpers, routePair, ratsnest, drc, validate, detach, draw, svg, bom, toFile, fromFile, hasData, rotP, trackNear, snapPad, segPt };
})(typeof window !== 'undefined' ? window : this);
