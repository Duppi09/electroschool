// ElectroSchool – jednovrstvý plošný spoj (DPS) ze schématu elektrotechniky:
// pouzdra s nastavitelnou roztečí, rozmístění na desku, automatické trasování po jedné vrstvě,
// kontrola izolačních mezer a export motivu k vyleptání (SVG v měřítku 1:1).
// Bez závislosti na DOM (kreslí do předaného 2D kontextu, testovatelné v jsc).
(function (root) {
'use strict';
const ES = root.ES, IN = 2.54, G = 1.27, CLR = 0.4, EDGE = 1.0;
const SIZES = { s: { name: 'Malá 50 × 50 mm', W: 50, H: 50 }, m: { name: 'Střední 100 × 80 mm', W: 100, H: 80 }, l: { name: 'Velká 160 × 100 mm (Eurokarta)', W: 160, H: 100 } };
const WIDTHS = [[0.6, 'Tenké spoje 0,6 mm'], [0.8, 'Spoje 0,8 mm'], [1.0, 'Silné spoje 1,0 mm'], [1.5, 'Silové spoje 1,5 mm']];

function empty(size) { const s = SIZES[size || 'm'] || SIZES.m; return { size: size || 'm', W: s.W, H: s.H, pos: {}, fp: {}, tracks: [], tw: 0.8 }; }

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
    case 'xterm': { const n = (d.terms || []).length; return Object.assign(TERM(n, n > 1 ? ['1', '2'] : ['1']), { pkg: 'svorkovnice ' + n + 'pólová do DPS (5,08 mm)' }); }
    case 'rf': return { lay: 'line', n: 7, p: 2.54, d: 1.0, map: [4, 1, 0, 2, 3, 1, null], out: 'header', lab: ['ANT', 'GND', 'VCC', 'CS', 'DATA', 'GND', 'ANT'], pkg: 'modul SRX882S (7 pinů)' };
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
  // průměr plošky: nejméně vrták + 0,6 mm, ale mezi sousedními ploškami musí zůstat ≥ 0,9 mm mědi-volna
  // (rozteč 2,54 mm → plošky 1,64 mm; jinak se při tonerovém přenosu a leptání slijí)
  let dmin = Infinity; for (let i = 0; i < pads.length; i++) for (let j = i + 1; j < pads.length; j++) dmin = Math.min(dmin, Math.hypot(pads[i].x - pads[j].x, pads[i].y - pads[j].y));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, padD = Math.round(Math.max(dr + 0.6, Math.min(Math.max(2.0, dr + 1.1), dmin - 0.9)) * 100) / 100;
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
  let fresh = false;
  if (!doc.pcb) doc.pcb = empty('s');
  if (!Object.keys(doc.pcb.pos).length && !doc.pcb.tracks.length) fresh = true;
  const pcb = doc.pcb, nets = netsOf(doc), live = new Set();
  const todo = [];
  for (const it of doc.items) { const f = footprint(it, pcb, nets); if (!f) continue; live.add(String(it.uid)); if (!pcb.pos[it.uid]) todo.push(f); }
  for (const k of Object.keys(pcb.pos)) if (!live.has(k)) { delete pcb.pos[k]; delete pcb.fp[k]; }
  if (fresh && todo.length) { // nová deska: nejmenší velikost, na kterou se všechno vejde
    for (const k of ['s', 'm', 'l']) { Object.assign(pcb, { size: k, W: SIZES[k].W, H: SIZES[k].H }); if (!placeAll(doc)) break; }
    pcb._fresh = true; return todo.length;
  }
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
    if (t.pts.some(p => p[0] < w / 2 + 0.2 || p[1] < w / 2 + 0.2 || p[0] > pcb.W - w / 2 - 0.2 || p[1] > pcb.H - w / 2 - 0.2)) { n++; return false; } // mimo desku (po zmenšení)
    for (const q of sc.pads) if (q.net !== net || !net) { for (let i = 1; i < t.pts.length; i++) if (segPt(q.x, q.y, t.pts[i - 1][0], t.pts[i - 1][1], t.pts[i][0], t.pts[i][1]) < q.r + w / 2 + CLR - 0.05) { n++; return false; } }
    return true;
  });
  return n;
}
// oprava izolačních mezer před tiskem: smaže spoje, které jsou blíž než CLR k cizí plošce nebo k cizímu spoji
// (nebo spojují různé sítě), a znovu je natrasuje; co nejde vést, zůstane nevedené (propojky)
function fixClearance(doc, budget) {
  let removed = validate(doc);
  const sc = scene(doc), pcb = doc.pcb, T = pcb.tracks.filter(t => !t.j), tn = T.map(t => [...trackNets(sc, t)][0] || null), drop = new Set();
  for (let k = 0; k < T.length; k++) for (let m = k + 1; m < T.length; m++) {
    if (drop.has(T[m]) || (tn[k] && tn[k] === tn[m])) continue; const w = T[k].w || pcb.tw, w2 = T[m].w || pcb.tw;
    for (let i = 1; i < T[k].pts.length && !drop.has(T[m]); i++) for (let j = 1; j < T[m].pts.length; j++) if (segSeg(T[k].pts[i - 1], T[k].pts[i], T[m].pts[j - 1], T[m].pts[j]) - w / 2 - w2 / 2 < CLR - 0.05) { drop.add(T[m]); break; }
  }
  pcb.tracks = pcb.tracks.filter(t => !drop.has(t)); removed += drop.size;
  const r = removed ? autoroute(doc, { budget: budget || 3000 }) : { failed: ratsnest(scene(doc)).length };
  return { removed, failed: r.failed, bad: drc(scene(doc)).length };
}
// součástky, jejichž dva vývody jsou na stejné síti (u polovodičů téměř jistě chyba ve schématu)
const SEMI = new Set(['npn', 'pnp', 'nmos', 'pmos', 'diode', 'led', 'zener', 'schottky']);
function shortedPins(sc) {
  const out = [];
  for (const f of sc.fps) {
    const d = ES.getDef(f.it.type); if (!(SEMI.has(d.sub) || f.base.lay === 'dip')) continue;
    const by = new Map(); for (const a of f.abs) if (a.net) { if (!by.has(a.net)) by.set(a.net, []); by.get(a.net).push(a.lab || '?'); }
    for (const labs of by.values()) if (labs.length > 1 && !(f.base.lay === 'dip' && labs.every(l => /^(GND|VCC|NC)$/i.test(l)))) out.push({ name: f.name, pins: labs });
  }
  return out;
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
  return { nid, mark, astar, padCells, occ, tb, free, haloOk, NX, NY, N, cx, cy, blk, hist };
}
function simplify(pts) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) { const a = out[out.length - 1], b = pts[i], c = pts[i + 1]; if (Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 1e-6) out.push(b); }
  out.push(pts[pts.length - 1]); return out.map(p => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]);
}
// Vyjednávací trasování (PathFinder): všechny sítě se vedou opakovaně, buňky sdílené více sítěmi
// postupně zdražují (současné sdílení i historie), až se sítě „rozejdou“. Nakonec se vede natvrdo
// (bez sdílení) v pořadí od nejméně sporných sítí, cenu řídí naučená historie.
function negotiate(doc, opt) {
  opt = opt || {};
  const pcb = doc.pcb, w = pcb.tw || 0.8, sc = scene(doc), t0 = Date.now(), budget = opt.budget || 3000;
  const fixed = pcb.tracks.slice(), R = router(sc, w), N = R.N, NX = R.NX, NY = R.NY;
  for (const t of fixed) if (!t.j) R.mark(t, R.nid([...trackNets(sc, t)][0]));
  const halo = w > 0.87;
  // sítě a skupiny plošek (už propojené stávajícími spoji)
  const C = connectivity(sc), byNet = new Map();
  sc.pads.forEach((q, i) => { if (!q.net) return; if (!byNet.has(q.net)) byNet.set(q.net, new Map()); const m = byNet.get(q.net), g = C.group(i); if (!m.has(g)) m.set(g, []); m.get(g).push(q); });
  const nets = [];
  for (const [net, gm] of byNet) {
    if (gm.size < 2) continue; const n = R.nid(net);
    const groups = [...gm.entries()].map(([g, ps]) => { const cells = new Set(); for (const q of ps) for (const c of R.padCells.get(q)) cells.add(c);
      for (let c = 0; c < N; c++) if (R.occ[c] === n) { const x = R.cx(c), y = R.cy(c); if (fixed.some((t, k) => !t.j && C.group(sc.pads.length + k) === g && trackNear(t, x, y, 0.3))) cells.add(c); }
      return { pads: ps, cells: [...cells] }; });
    const xs = groups.flatMap(g => g.pads.map(q => q.x)), ys = groups.flatMap(g => g.pads.map(q => q.y));
    nets.push({ net, n, groups, size: Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys), paths: [], res: [] });
  }
  if (!nets.length) return { tracks: [], failed: 0 };
  const owner = new Int32Array(N).fill(-1), use = new Int16Array(N), hist = new Float32Array(N), hard = c => R.blk[c] === -1 || R.blk[c] === undefined;
  const okHard = (c, n) => (R.blk[c] === -1 || R.blk[c] === n) && (R.occ[c] === -1 || R.occ[c] === n) && (R.tb[c] === -1 || R.tb[c] === n);
  const cxx = c => c % NX, cyy = c => (c / NX) | 0;
  const g = new Float32Array(N * 9), from = new Int32Array(N * 9), stamp = new Int32Array(N * 9); let gen = 0;
  // A* ze stromu sítě do libovolné buňky cílových skupin; strict = sdílení zakázané
  // rychlá halda (typovaná pole) a pole vzdáleností k cílům (zkosená vzdálenost, dva průchody)
  let hk = new Float64Array(1 << 16), hv = new Int32Array(1 << 16), hn = 0;
  const hpush = (v, k) => { if (hn >= hk.length) { const a = new Float64Array(hk.length * 2), b = new Int32Array(hk.length * 2); a.set(hk); b.set(hv); hk = a; hv = b; } let i = hn++; while (i) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
  const hpop = () => { const v = hv[0], k = hk[--hn], x = hv[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = x; return v; };
  const dist = new Float32Array(N);
  function field(tcell) {
    dist.fill(1e9); for (const c of tcell.keys()) dist[c] = 0;
    const D = 1.414;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const c = j * NX + i; let d = dist[c];
      if (i > 0) d = Math.min(d, dist[c - 1] + 1); if (j > 0) { d = Math.min(d, dist[c - NX] + 1); if (i > 0) d = Math.min(d, dist[c - NX - 1] + D); if (i < NX - 1) d = Math.min(d, dist[c - NX + 1] + D); } dist[c] = d; }
    for (let j = NY - 1; j >= 0; j--) for (let i = NX - 1; i >= 0; i--) { const c = j * NX + i; let d = dist[c];
      if (i < NX - 1) d = Math.min(d, dist[c + 1] + 1); if (j < NY - 1) { d = Math.min(d, dist[c + NX] + 1); if (i < NX - 1) d = Math.min(d, dist[c + NX + 1] + D); if (i > 0) d = Math.min(d, dist[c + NX - 1] + D); } dist[c] = d; }
  }
  // A* ze stromu sítě do libovolné buňky cílových skupin; strict = sdílení zakázané
  function search(nt, starts, tcell, pres, strict) {
    gen++; hn = 0; field(tcell);
    for (const c of starts) { const s = c * 9 + 8; stamp[s] = gen; g[s] = 0; from[s] = -1; hpush(s, dist[c]); }
    let it = 0;
    while (hn && it++ < 200000) {
      const s = hpop(), c = (s / 9) | 0, dir = s % 9, gs = g[s];
      if (tcell.has(c)) { const path = []; let k = s; while (k >= 0) { path.push((k / 9) | 0); k = from[k]; } return path; }
      const i = c % NX, j = (c / NX) | 0;
      for (let k = 0; k < 8; k++) {
        const a = DIRS[k][0], b = DIRS[k][1], ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue;
        const nc = jj * NX + ii; if (!okHard(nc, nt.n)) continue;
        let share = use[nc];
        if (a && b) { const c1 = j * NX + ii, c2 = jj * NX + i; if (!okHard(c1, nt.n) || !okHard(c2, nt.n)) continue; share += 0.5 * (use[c1] + use[c2]); }
        if (strict) { if (owner[nc] >= 0 && owner[nc] !== nt.n) continue; if (a && b) { const o1 = owner[j * NX + ii], o2 = owner[jj * NX + i]; if ((o1 >= 0 && o1 !== nt.n) || (o2 >= 0 && o2 !== nt.n)) continue; } share = 0; }
        const turn = dir === 8 || dir === k ? 0 : (DIRS[dir][0] * a + DIRS[dir][1] * b > 0 ? 0.35 : 1.2);
        const ng = gs + (a && b ? 1.414 : 1) + turn + hist[nc] + pres * share, ns = nc * 9 + k;
        if (stamp[ns] !== gen || ng < g[ns]) { stamp[ns] = gen; g[ns] = ng; from[ns] = s; hpush(ns, ng + dist[nc]); }
      }
    }
    return null;
  }
  const resOf = path => { const r = new Set(path); for (let k = 1; k < path.length; k++) { const a = path[k - 1], b = path[k], ax = cxx(a), ay = cyy(a), bx = cxx(b), by = cyy(b); if (ax !== bx && ay !== by) { r.add(ay * NX + bx); r.add(by * NX + ax); } }
    if (halo) for (const c of [...r]) { const i = cxx(c), j = cyy(c); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < NX && jj < NY) r.add(jj * NX + ii); } }
    return r; };
  function rip(nt) { if (nt.own) for (const c of nt.own) use[c]--; nt.own = null; nt.paths = []; nt.res = []; nt.fail = 0; }
  function routeNet(nt, pres, strict) {
    const tree = new Set(nt.groups[0].cells), left = nt.groups.slice(1), own = nt.own = new Set();
    while (left.length) {
      const tcell = new Map(); left.forEach((gp, gi) => { for (const c of gp.cells) tcell.set(c, gi); });
      const path = search(nt, tree, tcell, pres, strict);
      if (!path) { nt.fail += left.length; break; }
      const gi = tcell.get(path[0]), gp = left[gi]; left.splice(gi, 1);
      const r = resOf(path); for (const c of r) if (!own.has(c)) { use[c]++; own.add(c); }
      nt.res.push(r); nt.paths.push({ path, to: gp });
      for (const c of path) tree.add(c); for (const c of gp.cells) tree.add(c);
    }
  }
  nets.sort((a, b) => a.size - b.size);
  if (opt.variant) { const rr = rng(opt.variant * 977 + 3); if (opt.variant % 3 === 1) nets.reverse(); else for (let i = nets.length - 1; i > 0; i--) { const j = Math.floor(rr() * (i + 1)); [nets[i], nets[j]] = [nets[j], nets[i]]; } }
  const HI = 0.5 + 0.3 * ((opt.variant || 0) % 4);
  let pres = 0.6, iter = 0, over = 1;
  const maxIt = opt.iters || 40;
  for (; iter < maxIt && Date.now() - t0 < budget * 0.75; iter++) {
    for (const nt of nets) { rip(nt); routeNet(nt, pres, false); }
    over = 0; for (let c = 0; c < N; c++) if (use[c] > 1) { over++; hist[c] += HI; }
    if (!over) break;
    pres *= 1.5;
  }
  // legalizace: ponechat cesty bez sporu (sítě s nejméně spory napřed), sporné vést znovu natvrdo
  if (over) {
    const conflicts = nt => { let k = 0; if (nt.own) for (const c of nt.own) if (use[c] > 1) k++; return k; };
    const order = nets.map(nt => [nt, conflicts(nt)]).sort((a, b) => a[1] - b[1] || a[0].size - b[0].size).map(x => x[0]);
    for (const nt of order) {
      const cmap = new Map(); nt.groups.forEach((gp, gi) => { for (const c of gp.cells) cmap.set(c, gi); });
      const par = nt.groups.map((_, i) => i), f = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
      const kept = [], keptRes = [];
      nt.paths.forEach((p, k) => {
        const r = nt.res[k], gt = nt.groups.indexOf(p.to), s0 = p.path[p.path.length - 1];
        if (!cmap.has(s0)) return;
        for (const c of r) if (owner[c] >= 0 && owner[c] !== nt.n) return;
        const a = f(gt), b = f(cmap.get(s0)); if (a !== b) par[a] = b;
        for (const c of p.path) cmap.set(c, gt); for (const c of r) owner[c] = nt.n;
        kept.push(p); keptRes.push(r);
      });
      // skupiny po ponechaných cestách
      const comp = new Map(); nt.groups.forEach((gp, gi) => { const r = f(gi); if (!comp.has(r)) comp.set(r, { pads: [], cells: [] }); const C2 = comp.get(r); C2.pads.push(...gp.pads); C2.cells.push(...gp.cells); });
      for (const [c, gi] of cmap) comp.get(f(gi)).cells.push(c);
      nt.paths = kept; nt.res = keptRes;
      if (comp.size > 1) {
        const saveG = nt.groups, saveP = nt.paths, saveR = nt.res; nt.groups = [...comp.values()]; nt.paths = []; nt.res = []; nt.fail = 0; nt.own = new Set();
        routeNet(nt, 0, true);
        for (const r of nt.res) for (const c of r) owner[c] = nt.n;
        nt.paths = saveP.concat(nt.paths); nt.res = saveR.concat(nt.res); nt.groups = saveG.concat(nt.groups);
      }
    }
  }
  // převod na spoje
  const tracks = [];
  for (const nt of nets) for (const { path, to } of nt.paths) {
    const pts = path.map(c => [R.cx(c), R.cy(c)]);
    const end = to.pads.find(q => R.padCells.get(q).includes(path[0])); if (end) pts.unshift([end.x, end.y]);
    const s0 = path[path.length - 1], sp = nt.groups.flatMap(gp => gp.pads).find(q => R.padCells.get(q).includes(s0)); if (sp) pts.push([sp.x, sp.y]);
    tracks.push({ pts: simplify(pts), w });
  }
  return { tracks, iters: iter, over };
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
  // vyjednávací trasování v několika variantách (pořadí sítí, rychlost učení), vybere se nejlepší
  { const keep0 = pcb.tracks.slice(), B = opt.budget || 3000; let bestN = null;
    for (let v = 0; v < 12 && (v === 0 || Date.now() - t0 < B); v++) {
      pcb.tracks = keep0.slice(); const r = negotiate(doc, { budget: Math.max(300, (B - (Date.now() - t0)) * 0.5), iters: 30, variant: v });
      pcb.tracks = keep0.concat(r.tracks); const left = ratsnest(scene(doc)).length, len = r.tracks.reduce((a, t) => a + t.pts.reduce((b, p, i) => i ? b + Math.hypot(p[0] - t.pts[i - 1][0], p[1] - t.pts[i - 1][1]) : 0, 0), 0);
      if (!bestN || left < bestN.n || (left === bestN.n && len < bestN.len)) bestN = { n: left, len, tracks: pcb.tracks.slice(), routed: r.tracks.length };
      if (!left) break;
    }
    pcb.tracks = bestN.tracks; return { routed: bestN.routed, failed: bestN.n, ms: Date.now() - t0 }; }
  let best = attempt(null);
  const tries = [nets => { const f = new Set(best.failed.map(x => x.net)); return nets.filter(n => f.has(n)).concat(nets.filter(n => !f.has(n))); }, nets => nets.slice().reverse(),
    nets => { const s = nets.slice(); for (let i = s.length - 1; i > 0; i--) { const j = (i * 7919 + 13) % (i + 1); [s[i], s[j]] = [s[j], s[i]]; } return s; }];
  for (const o of tries) { if (!best.failed.length || Date.now() - t0 > (opt.budget || 2500)) break; const r = attempt(o); if (r.failed.length < best.failed.length || (r.failed.length === best.failed.length && r.len < best.len)) best = r; }
  pcb.tracks = best.tracks; for (const t of pcb.tracks) delete t.net;
  if (neg && neg.n <= best.failed.length) pcb.tracks = neg.tracks;
  const left = ratsnest(scene(doc));
  return { routed: best.routed, failed: left.length, ms: Date.now() - t0 };
}
// ---------------------------------------------------------------- optimalizace rozmístění
// Žíhání (simulated annealing): posuny, otočení a záměny součástek. Cena = délka spojů (minimální
// kostra každé sítě) + velká pokuta za křížení spojů různých sítí (po jedné vrstvě se křížit nedají)
// + pokuta za spoj vedený přes cizí plošku. Překryv součástek a přesah desky jsou zakázané.
function rng(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
function optimize(doc, opt) {
  opt = opt || {};
  const pcb = doc.pcb, sc = scene(doc), F = sc.fps.filter(f => f.x >= 0 && f.x <= pcb.W && f.y >= 0 && f.y <= pcb.H), GAP = opt.gap || 1.9, M = EDGE + 2.0, rnd = rng(opt.seed || 1);
  if (F.length < 2) return 0;
  const lock = new Set(opt.lock || []);
  const st = F.map(f => ({ f, x: f.x, y: f.y, r: f.r || 0, pads: f.pads.map(q => ({ x: q.x, y: q.y, r: q.r, net: sc.nets.of(f.it, q.t) })) }));
  const netIds = new Map(); for (const s of st) for (const q of s.pads) if (q.net && !netIds.has(q.net)) netIds.set(q.net, netIds.size);
  const NN = netIds.size; for (const s of st) for (const q of s.pads) q.n = q.net ? netIds.get(q.net) : -1;
  const cnt = new Int32Array(NN); for (const s of st) for (const q of s.pads) if (q.n >= 0) cnt[q.n]++;
  const rect = (s, x, y, r) => rectOf(s.f, x, y, r, GAP / 2);
  const inside = (s, x, y, r) => { const R = rectOf(s.f, x, y, r, 0); return R[0] >= M - 0.5 && R[1] >= M - 0.5 && R[2] <= pcb.W - M + 0.5 && R[3] <= pcb.H - M + 0.5; };
  const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const R = st.map(s => rect(s, s.x, s.y, s.r));
  const ok = (i, x, y, r, skip) => { if (!inside(st[i], x, y, r)) return false; const q = rect(st[i], x, y, r); for (let k = 0; k < st.length; k++) if (k !== i && k !== skip && hit(q, R[k])) return false; return true; };
  // úhlednost: stejné součástky v řadě a stejně natočené, svorky a konektory u okraje, rozložení podobné schématu
  const TIDY = opt.tidy === undefined ? 1 : opt.tidy;
  const kindOf = s => { const d = ES.getDef(s.f.it.type); return d.sub + '|' + (s.f.pkg || ''); };
  const groups = new Map(); st.forEach((s, i) => { const k = kindOf(s); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); });
  const G2 = [...groups.values()].filter(g => g.length > 1); st.forEach(s => { s.g = null; }); G2.forEach(g => g.forEach(i => { st[i].g = g; }));
  const edgeRole = s => { const sub = ES.getDef(s.f.it.type).sub; return ['bat', 'dc', 'sq', 'board'].includes(sub) ? 'L' : sub === 'xterm' ? 'R' : sub === 'prox' ? 'E' : null; };
  st.forEach(s => { s.edge = edgeRole(s); s.line = s.f.base.lay === 'line' || s.f.base.lay === 'board'; });
  // cílové polohy ze schématu (rozložení schématu roztažené na desku)
  { const cs = st.map(s => { const t = ES.termsOf(s.f.it); let x = 0, y = 0; for (const p of t) { x += p[0]; y += p[1]; } return [x / t.length, y / t.length]; });
    const xs = cs.map(c => c[0]), ys = cs.map(c => c[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    st.forEach((s, i) => { s.tx = M + 6 + (cs[i][0] - x0) / Math.max(1, x1 - x0) * (pcb.W - 2 * M - 12); s.ty = M + 6 + (cs[i][1] - y0) / Math.max(1, y1 - y0) * (pcb.H - 2 * M - 12); }); }
  const std = a => { const m = a.reduce((p, q) => p + q, 0) / a.length; return Math.sqrt(a.reduce((p, q) => p + (q - m) * (q - m), 0) / a.length); };
  function tidy() {
    if (!TIDY) return 0; let c = 0;
    for (const g of G2) { const sx = std(g.map(i => st[i].x)), sy = std(g.map(i => st[i].y)); c += 5 * Math.min(sx, sy) * (g.length - 1);
      const cnt = [0, 0, 0, 0]; for (const i of g) cnt[st[i].r & 3]++; c += 20 * (g.length - Math.max(...cnt)); }
    for (const s of st) {
      c += 0.25 * (Math.abs(s.x - s.tx) + Math.abs(s.y - s.ty));
      if (!s.edge) continue;
      const Rr = rectOf(s.f, s.x, s.y, s.r, 0), dl = Rr[0] - M, dr = pcb.W - M - Rr[2], dt = Rr[1] - M, db = pcb.H - M - Rr[3], dm = Math.min(dl, dr, dt, db);
      c += 4 * Math.max(0, dm) + (s.edge === 'L' ? 0.6 * Math.max(0, dl) : s.edge === 'R' ? 0.6 * Math.max(0, dr) : 0);
      if (s.line) { const side = dm === dl || dm === dr; if (side !== !!(s.r & 1)) c += 15; } // vývody rovnoběžně s okrajem
    }
    return c * TIDY;
  }
  const P = [], pn = []; // absolutní plošky
  const abs = () => { P.length = 0; for (const s of st) for (const q of s.pads) { const [dx, dy] = rotP(q.x, q.y, s.r); P.push([s.x + dx, s.y + dy, q.n, q.r]); } };
  function cost() {
    abs(); const by = Array.from({ length: NN }, () => []); P.forEach((p, i) => { if (p[2] >= 0 && cnt[p[2]] > 1) by[p[2]].push(i); });
    const E = []; let L = 0;
    for (let n = 0; n < NN; n++) { const ix = by[n]; if (ix.length < 2) continue;
      const inT = new Uint8Array(ix.length), d = new Float64Array(ix.length).fill(Infinity), par = new Int32Array(ix.length).fill(-1); d[0] = 0;
      for (let k = 0; k < ix.length; k++) { let m = -1; for (let i = 0; i < ix.length; i++) if (!inT[i] && (m < 0 || d[i] < d[m])) m = i; inT[m] = 1;
        if (par[m] >= 0) { const a = P[ix[par[m]]], b = P[ix[m]]; L += d[m]; E.push([a[0], a[1], b[0], b[1], n]); }
        for (let i = 0; i < ix.length; i++) if (!inT[i]) { const a = P[ix[m]], b = P[ix[i]], dd = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]); if (dd < d[i]) { d[i] = dd; par[i] = m; } } } }
    let X = 0, H = 0;
    for (let i = 0; i < E.length; i++) { const e = E[i];
      for (let j = i + 1; j < E.length; j++) { const f = E[j]; if (f[4] === e[4]) continue; if (Math.max(e[0], e[2]) < Math.min(f[0], f[2]) || Math.max(f[0], f[2]) < Math.min(e[0], e[2]) || Math.max(e[1], e[3]) < Math.min(f[1], f[3]) || Math.max(f[1], f[3]) < Math.min(e[1], e[3])) continue;
        if (segSeg([e[0], e[1]], [e[2], e[3]], [f[0], f[1]], [f[2], f[3]]) === 0) X++; }
      for (const p of P) { if (p[2] === e[4]) continue; if (p[0] < Math.min(e[0], e[2]) - 2 || p[0] > Math.max(e[0], e[2]) + 2 || p[1] < Math.min(e[1], e[3]) - 2 || p[1] > Math.max(e[1], e[3]) + 2) continue; if (segPt(p[0], p[1], e[0], e[1], e[2], e[3]) < p[3] + 0.3) H++; } }
    return L + 30 * X + 6 * H + tidy();
  }
  let cur = cost(), best = cur, bestSt = st.map(s => [s.x, s.y, s.r]);
  const iters = opt.iters === undefined ? 12000 : opt.iters, T0 = opt.T0 || 25, t0 = Date.now(), budget = opt.budget || 2500;
  const span = Math.max(pcb.W, pcb.H);
  for (let it = 0; it < iters && Date.now() - t0 < budget; it++) {
    const T = T0 * Math.pow(0.002, it / iters), i = Math.floor(rnd() * st.length), s = st[i]; if (lock.has(s.f.it.uid)) continue;
    const mv = rnd(); let j = -1, old = [s.x, s.y, s.r], oldJ = null;
    let grp = null;
    if (mv >= 0.9 && s.g) { // posun celé řady stejných součástek, nebo zarovnání do řady
      if (rnd() < 0.5) { const d = Math.max(G, span * 0.3 * T / T0), dx = snapG((rnd() * 2 - 1) * d), dy = snapG((rnd() * 2 - 1) * d); grp = s.g.map(k => [k, st[k].x, st[k].y, st[k].r]);
        for (const [k] of grp) { st[k].x += dx; st[k].y += dy; }
        let bad = false; for (const [k] of grp) { const t = st[k]; if (!inside(t, t.x, t.y, t.r)) { bad = true; break; } const q = rect(t, t.x, t.y, t.r); for (let m = 0; m < st.length && !bad; m++) if (!s.g.includes(m) && hit(q, R[m])) bad = true; }
        if (bad) { for (const [k, x, y] of grp) { st[k].x = x; st[k].y = y; } continue; }
        for (const [k] of grp) R[k] = rect(st[k], st[k].x, st[k].y, st[k].r);
      } else { const ys = s.g.filter(k => k !== i).map(k => st[k].y).sort((a, b) => a - b), xs = s.g.filter(k => k !== i).map(k => st[k].x).sort((a, b) => a - b);
        const r = st[s.g.find(k => k !== i)].r, rowY = ys[ys.length >> 1], colX = xs[xs.length >> 1];
        let x = s.x, y = s.y; if (std(ys) <= std(xs)) y = rowY; else x = colX; x = snapPad(s.f, x, r, 0); y = snapPad(s.f, y, r, 1);
        if (!ok(i, x, y, r)) continue; s.x = x; s.y = y; s.r = r; }
    }
    else if (mv < 0.55) { const d = Math.max(G, span * 0.5 * T / T0); const x = snapPad(s.f, s.x + (rnd() * 2 - 1) * d, s.r, 0), y = snapPad(s.f, s.y + (rnd() * 2 - 1) * d, s.r, 1); if (!ok(i, x, y, s.r)) continue; s.x = x; s.y = y; }
    else if (mv < 0.8) { const r = (s.r + 1 + Math.floor(rnd() * 3)) & 3, x = snapPad(s.f, s.x, r, 0), y = snapPad(s.f, s.y, r, 1); if (!ok(i, x, y, r)) continue; s.x = x; s.y = y; s.r = r; }
    else if (mv < 0.9) { j = Math.floor(rnd() * st.length); const t = st[j]; if (j === i || lock.has(t.f.it.uid)) continue;
      const xi = snapPad(s.f, t.x, s.r, 0), yi = snapPad(s.f, t.y, s.r, 1), xj = snapPad(t.f, s.x, t.r, 0), yj = snapPad(t.f, s.y, t.r, 1);
      oldJ = [t.x, t.y, t.r]; const Ri = rect(s, xi, yi, s.r), Rj = rect(t, xj, yj, t.r);
      if (!inside(s, xi, yi, s.r) || !inside(t, xj, yj, t.r) || hit(Ri, Rj)) continue;
      let bad = false; for (let k = 0; k < st.length && !bad; k++) if (k !== i && k !== j && (hit(Ri, R[k]) || hit(Rj, R[k]))) bad = true; if (bad) continue;
      s.x = xi; s.y = yi; t.x = xj; t.y = yj; R[j] = Rj; }
    else continue;
    R[i] = rect(s, s.x, s.y, s.r);
    const c = cost();
    if (c <= cur || rnd() < Math.exp((cur - c) / T)) { cur = c; if (c < best) { best = c; bestSt = st.map(q => [q.x, q.y, q.r]); } }
    else if (grp) { for (const [k, x, y, r] of grp) { st[k].x = x; st[k].y = y; st[k].r = r; R[k] = rect(st[k], x, y, r); } }
    else { [s.x, s.y, s.r] = old; R[i] = rect(s, s.x, s.y, s.r); if (j >= 0) { const t = st[j]; [t.x, t.y, t.r] = oldJ; R[j] = rect(t, t.x, t.y, t.r); } }
  }
  st.forEach((s, k) => { pcb.pos[s.f.it.uid] = [bestSt[k][0], bestSt[k][1], bestSt[k][2]]; });
  return best;
}
// ---------------------------------------------------------------- úhledné rozmístění
// Stejné součástky (relé, tranzistory, rezistory…) tvoří pevné řady se stejnou roztečí a natočením,
// pořadí v řadě podle schématu; napájecí svorky a konektor Arduina u levého okraje, výstupní svorky
// u pravého. Žíhání pak posouvá a otáčí celé řady, mění pořadí v nich a polohu jednotlivých součástek
// tak, aby se spoje co nejméně křížily (cena jako u optimize) a rozložení zůstalo podobné schématu.
function tidyPlace(doc, opt) {
  opt = opt || {};
  const pcb = doc.pcb, nets = netsOf(doc), GAP = 2.0, M = EDGE + 2.0, rnd = rng(opt.seed || 1);
  const F = []; for (const it of doc.items) { const f = footprint(it, pcb, nets); if (f) F.push(f); }
  if (F.length < 2) return null;
  const parts = F.map(f => { const d = ES.getDef(f.it.type), t = ES.termsOf(f.it); let sx = 0, sy = 0; for (const p of t) { sx += p[0]; sy += p[1]; } sx /= t.length; sy /= t.length;
    return { f, sub: d.sub, kind: d.sub + '|' + (f.pkg || ''), sx, sy, x: 0, y: 0, r: 0, num: parseInt(String(f.name).replace(/^\D+/, '')) || 0,
      pads: f.pads.map(q => ({ x: q.x, y: q.y, r: q.r, net: nets.of(f.it, q.t) })) }; });
  // cíle ze schématu
  { const xs = parts.map(p => p.sx), ys = parts.map(p => p.sy), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    for (const p of parts) { p.tx = M + 8 + (p.sx - x0) / Math.max(1, x1 - x0) * (pcb.W - 2 * M - 16); p.ty = M + 6 + (p.sy - y0) / Math.max(1, y1 - y0) * (pcb.H - 2 * M - 12); } }
  const role = p => ['bat', 'dc', 'sq', 'board', 'prox'].includes(p.sub) ? 'L' : p.sub === 'xterm' ? 'R' : null;
  const units = [], byKind = new Map();
  for (const p of parts) { const e = role(p); if (e) { units.push({ k: 'e', m: [p], side: e, r: 1, y: p.ty }); continue; } if (!byKind.has(p.kind)) byKind.set(p.kind, []); byKind.get(p.kind).push(p); }
  for (const [, ps] of byKind) {
    if (ps.length < 2) { units.push({ k: 's', m: ps, r: ps[0].f.pads.length === 2 && ps[0].f.base.lay === 'line' ? schemaOrient(ps[0].f.it) & 1 : 0, x: ps[0].tx, y: ps[0].ty }); continue; }
    const spX = Math.max(...ps.map(p => p.sx)) - Math.min(...ps.map(p => p.sx)), spY = Math.max(...ps.map(p => p.sy)) - Math.min(...ps.map(p => p.sy)), ax = spX >= spY ? 0 : 1;
    ps.sort((a, b) => (ax ? a.sy - b.sy : a.sx - b.sx) || a.num - b.num);
    const cnt = [0, 0, 0, 0]; for (const p of ps) cnt[p.f.pads.length === 2 && p.f.base.lay === 'line' ? schemaOrient(p.f.it) : 0]++;
    let r = cnt.indexOf(Math.max(...cnt)); if (ps[0].f.base.lay === 'line' && ps[0].f.pads.length === 2) r = ax ? 0 : 1; // dvouvývodové v řadě: vývody napříč řadou
    units.push({ k: 'g', m: ps, r, ax, x: ps.reduce((a, p) => a + p.tx, 0) / ps.length, y: ps.reduce((a, p) => a + p.ty, 0) / ps.length });
  }
  // rozměr součástky včetně těla (kulatá LED, relé…), ne jen plošek
  for (const p of parts) { const b = p.f.box || {}, bw = b.type === 'circle' ? 2 * b.r : (b.w || 0), bh = b.type === 'circle' ? 2 * b.r : (b.h || 0); p.W = Math.max(p.f.w, bw); p.H = Math.max(p.f.h, bh); }
  const dims = (p, r) => r & 1 ? [p.H, p.W] : [p.W, p.H];
  const pitchOf = u => Math.ceil((Math.max(...u.m.map(p => dims(p, u.r)[u.ax])) + GAP + 0.3) / G) * G;
  // poloha členů jednotky (u.x, u.y = střed jednotky)
  function layout(u) {
    if (u.k === 'e') { const p = u.m[0], [w] = dims(p, u.r); p.r = u.r; p.x = snapPad(p.f, u.side === 'L' ? M + w / 2 : pcb.W - M - w / 2, p.r, 0); p.y = snapPad(p.f, u.y, p.r, 1); if (!insideP(p)) p.x += u.side === 'L' ? G : -G; return; }
    if (u.k === 's') { const p = u.m[0]; p.r = u.r; p.x = snapPad(p.f, u.x, p.r, 0); p.y = snapPad(p.f, u.y, p.r, 1); return; }
    const pt = pitchOf(u), n = u.m.length;
    const p0 = u.m[0], o0 = -(n - 1) / 2 * pt; p0.r = u.r; const bx = snapPad(p0.f, u.x + (u.ax ? 0 : o0), u.r, 0), by = snapPad(p0.f, u.y + (u.ax ? o0 : 0), u.r, 1);
    u.m.forEach((p, k) => { p.r = u.r; p.x = bx + (u.ax ? 0 : k * pt); p.y = by + (u.ax ? k * pt : 0); if (p !== p0 && p.f.pads[0] && p0.f.pads[0]) { p.x = snapPad(p.f, p.x, p.r, 0); p.y = snapPad(p.f, p.y, p.r, 1); } });
  }
  const rectB = (p, g) => { const [w, h] = dims(p, p.r); return [p.x - w / 2 - g, p.y - h / 2 - g, p.x + w / 2 + g, p.y + h / 2 + g]; };
  const rectP = p => rectB(p, GAP / 2 - 0.05);
  const insideP = p => { const R = rectB(p, 0); return R[0] >= M - 0.5 && R[1] >= M - 0.5 && R[2] <= pcb.W - M + 0.5 && R[3] <= pcb.H - M + 0.5; };
  const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  function valid(u) { // jednotka u uvnitř desky a bez překryvu s ostatními
    layout(u); const mine = new Set(u.m);
    for (const p of u.m) { if (!insideP(p)) return false; const R = rectP(p); for (const q of parts) if (!mine.has(q) && q.placed && hit(R, rectP(q))) return false; }
    for (let a = 0; a < u.m.length; a++) for (let b = a + 1; b < u.m.length; b++) if (hit(rectP(u.m[a]), rectP(u.m[b]))) return false;
    return true;
  }
  // počáteční rozmístění: řady a velké díly napřed, spirálové hledání kolem cíle ze schématu
  units.sort((a, b) => (b.k === 'e') - (a.k === 'e') || b.m.reduce((s, p) => s + p.f.w * p.f.h, 0) - a.m.reduce((s, p) => s + p.f.w * p.f.h, 0));
  const spiral = u => { const x0 = u.x, y0 = u.y;
    for (let rad = 0; rad < Math.max(pcb.W, pcb.H) * 1.5; rad += G) { const n = Math.max(1, Math.round(rad / G) * 8);
      for (let a = 0; a < n; a++) { const ang = a / n * Math.PI * 2; u.x = x0 + rad * Math.cos(ang); u.y = y0 + rad * Math.sin(ang); if (valid(u)) return true; } }
    u.x = x0; u.y = y0; return false; };
  for (let ui = 0; ui < units.length; ui++) {
    const u = units[ui]; let ok = spiral(u);
    if (!ok && u.k === 'g') { // řada se nevejde: jinak natočená, svislá / vodorovná, nebo rozdělit na dvě
      const r0 = u.r, ax0 = u.ax;
      for (const [ax, r] of [[ax0 ^ 1, r0], [ax0, r0 ^ 1], [ax0 ^ 1, r0 ^ 1]]) { u.ax = ax; u.r = r; if (spiral(u)) { ok = true; break; } }
      if (!ok) { u.ax = ax0; u.r = r0; const h = Math.ceil(u.m.length / 2), rest = u.m.splice(h);
        if (rest.length) { const v = { k: rest.length > 1 ? 'g' : 's', m: rest, r: u.r, ax: u.ax, x: u.x + (u.ax ? 12 : 0), y: u.y + (u.ax ? 0 : 12) }; units.splice(ui + 1, 0, v); }
        if (u.m.length === 1) u.k = 's'; ui--; continue; }
    }
    if (!ok) return null;
    for (const p of u.m) p.placed = true;
  }
  // cena: spoje (minimální kostra, křížení, průchod přes cizí plošku) + podobnost se schématem
  const netIds = new Map(); for (const p of parts) for (const q of p.pads) if (q.net && !netIds.has(q.net)) netIds.set(q.net, netIds.size);
  const NN = netIds.size; for (const p of parts) for (const q of p.pads) q.n = q.net ? netIds.get(q.net) : -1;
  const cntN = new Int32Array(NN); for (const p of parts) for (const q of p.pads) if (q.n >= 0) cntN[q.n]++;
  function cost() {
    const P = []; for (const p of parts) for (const q of p.pads) { const [dx, dy] = rotP(q.x, q.y, p.r); P.push([p.x + dx, p.y + dy, q.n, q.r]); }
    const by = Array.from({ length: NN }, () => []); P.forEach((p, i) => { if (p[2] >= 0 && cntN[p[2]] > 1) by[p[2]].push(i); });
    const E = []; let L = 0;
    for (let n = 0; n < NN; n++) { const ix = by[n]; if (ix.length < 2) continue;
      const inT = new Uint8Array(ix.length), d = new Float64Array(ix.length).fill(Infinity), par = new Int32Array(ix.length).fill(-1); d[0] = 0;
      for (let k = 0; k < ix.length; k++) { let m = -1; for (let i = 0; i < ix.length; i++) if (!inT[i] && (m < 0 || d[i] < d[m])) m = i; inT[m] = 1;
        if (par[m] >= 0) { const a = P[ix[par[m]]], b = P[ix[m]]; L += d[m]; E.push([a[0], a[1], b[0], b[1], n]); }
        for (let i = 0; i < ix.length; i++) if (!inT[i]) { const a = P[ix[m]], b = P[ix[i]], dd = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]); if (dd < d[i]) { d[i] = dd; par[i] = m; } } } }
    let X = 0, H = 0;
    for (let i = 0; i < E.length; i++) { const e = E[i];
      for (let j = i + 1; j < E.length; j++) { const f = E[j]; if (f[4] === e[4]) continue; if (Math.max(e[0], e[2]) < Math.min(f[0], f[2]) || Math.max(f[0], f[2]) < Math.min(e[0], e[2]) || Math.max(e[1], e[3]) < Math.min(f[1], f[3]) || Math.max(f[1], f[3]) < Math.min(e[1], e[3])) continue;
        if (segSeg([e[0], e[1]], [e[2], e[3]], [f[0], f[1]], [f[2], f[3]]) === 0) X++; }
      for (const p of P) { if (p[2] === e[4]) continue; if (p[0] < Math.min(e[0], e[2]) - 2 || p[0] > Math.max(e[0], e[2]) + 2 || p[1] < Math.min(e[1], e[3]) - 2 || p[1] > Math.max(e[1], e[3]) + 2) continue; if (segPt(p[0], p[1], e[0], e[1], e[2], e[3]) < p[3] + 0.3) H++; } }
    let S = 0; for (const p of parts) S += Math.abs(p.x - p.tx) + Math.abs(p.y - p.ty);
    return L + 30 * X + 6 * H + 0.15 * S;
  }
  const snap = () => units.map(u => ({ x: u.x, y: u.y, r: u.r, ax: u.ax, m: u.m.slice() }));
  const load = sv => sv.forEach((v, i) => { const u = units[i]; u.x = v.x; u.y = v.y; u.r = v.r; u.ax = v.ax; u.m = v.m.slice(); layout(u); });
  let cur = cost(), best = cur, bestS = snap();
  const iters = opt.iters || 7000, T0 = opt.T0 || 20, t0 = Date.now(), budget = opt.budget || 1200, span = Math.max(pcb.W, pcb.H);
  for (let it = 0; it < iters && Date.now() - t0 < budget; it++) {
    const T = T0 * Math.pow(0.003, it / iters), u = units[Math.floor(rnd() * units.length)], sv = { x: u.x, y: u.y, r: u.r, ax: u.ax, m: u.m.slice() }, mv = rnd();
    let u2 = null, sv2 = null;
    for (const p of u.m) p.placed = false;
    if (mv < 0.45) { const d = Math.max(G, span * 0.45 * T / T0); u.y += (rnd() * 2 - 1) * d; if (u.k !== 'e') u.x += (rnd() * 2 - 1) * d; }
    else if (mv < 0.6) { if (u.k === 'e') u.r ^= 2; else if (u.k === 'g' && u.m[0].f.base.lay === 'line' && u.m[0].f.pads.length === 2) u.r ^= 2; else u.r = (u.r + 1 + Math.floor(rnd() * 3)) & 3; }
    else if (mv < 0.68 && u.k === 'g') u.ax ^= 1;
    else if (mv < 0.85 && u.k === 'g') { const a = Math.floor(rnd() * u.m.length), b = Math.floor(rnd() * u.m.length); [u.m[a], u.m[b]] = [u.m[b], u.m[a]]; }
    else { u2 = units[Math.floor(rnd() * units.length)]; if (u2 === u || u2.k !== u.k || (u.k === 'e' && u2.side !== u.side) || (u.k === 'g' && u2.m.length !== u.m.length)) { for (const p of u.m) p.placed = true; continue; }
      sv2 = { x: u2.x, y: u2.y, r: u2.r, ax: u2.ax, m: u2.m.slice() }; for (const p of u2.m) p.placed = false; [u.x, u2.x] = [u2.x, u.x]; [u.y, u2.y] = [u2.y, u.y]; }
    let okv = valid(u); if (okv) for (const p of u.m) p.placed = true;
    if (okv && u2) { okv = valid(u2); if (okv) for (const p of u2.m) p.placed = true; }
    const undo = () => { for (const p of u.m) p.placed = false; Object.assign(u, { x: sv.x, y: sv.y, r: sv.r, ax: sv.ax, m: sv.m }); layout(u); for (const p of u.m) p.placed = true;
      if (u2) { for (const p of u2.m) p.placed = false; Object.assign(u2, { x: sv2.x, y: sv2.y, r: sv2.r, ax: sv2.ax, m: sv2.m }); layout(u2); for (const p of u2.m) p.placed = true; } };
    if (!okv) { undo(); continue; }
    const c = cost();
    if (c <= cur || rnd() < Math.exp((cur - c) / T)) { cur = c; if (c < best) { best = c; bestS = snap(); } } else undo();
  }
  load(bestS);
  pcb.pos = {}; for (const p of parts) pcb.pos[p.f.it.uid] = [p.x, p.y, p.r];
  return best;
}
// Rozmístit a natrasovat: několik variant rozmístění, každá se natrasuje, vybere se ta s nejmenším počtem nevedených spojů.
function autoplace(doc, opt) {
  opt = opt || {};
  const pcb = doc.pcb, t0 = Date.now(), budget = opt.budget || 8000;
  let best = null, k = 0;
  const keep = (r, cost) => { const n = r.failed, len = cost;
    if (!best || n < best.n || (n === best.n && len < best.len)) best = { n, len, pos: JSON.parse(JSON.stringify(pcb.pos)), tracks: JSON.parse(JSON.stringify(pcb.tracks)) }; };
  // současné rozmístění je také kandidát (opakované „Rozmístit“ výsledek jen zlepšuje)
  const sc0 = scene(doc);
  if (opt.tidy === false && sc0.fps.length && sc0.fps.every(f => f.x > 0 && f.x < pcb.W && f.y > 0 && f.y < pcb.H)) { pcb.tracks = []; const c = optimize(doc, { iters: 0 }); keep(autoroute(doc, { budget: 600 }), c); }
  if (opt.fromSchema !== false || !best) placeAll(doc);
  const base0 = JSON.parse(JSON.stringify(pcb.pos)), seed = opt.seed || 7;
  while (k === 0 || (best && best.n > 0 && Date.now() - t0 < budget - 1600)) {
    pcb.pos = JSON.parse(JSON.stringify(k % 2 && best ? best.pos : base0)); pcb.tracks = [];
    let c = opt.tidy === false ? null : tidyPlace(doc, { seed: seed + k * 101, budget: 1100 });
    if (c === null) c = optimize(doc, { seed: seed + k * 101, budget: 1000, iters: k % 2 ? 5000 : 9000, T0: k % 2 ? 6 : 25 });
    const r = autoroute(doc, { budget: 700 });
    keep(r, c); k++;
    if (opt.maxTries && k >= opt.maxTries) break;
  }
  pcb.pos = best.pos; pcb.tracks = best.tracks;
  return { failed: best.n, tries: k, ms: Date.now() - t0 };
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
const COL = { mask: '#1f6a3a', maskEdge: '#123f22', trace: '#3f9a58', cu: '#c9823a', pad: '#d9b25a', padEdge: '#a8822e', hole: '#151515', silk: '#f6f6f2', rat: 'rgba(255,214,80,.85)', bad: '#ff3b30', sel: '#5ab0ff', fr4: '#5a4a2c' };
const BANDS = ['#111', '#7a4a22', '#d62d20', '#f08a1c', '#f2d21b', '#2e9e44', '#2b6fd6', '#8e44ad', '#8d8d8d', '#f4f4f4'];
function resBands(v) { // 4 proužky: 1. a 2. číslice, násobitel, zlatá tolerance
  v = Math.max(1, Math.round(v)); let e = 0; while (v >= 100) { v /= 10; e++; } v = Math.round(v); if (v >= 100) { v /= 10; e++; }
  const d1 = Math.floor(v / 10) % 10, d2 = v % 10; return v < 10 ? [BANDS[v], BANDS[0], BANDS[Math.max(0, e - 1)] || BANDS[0], '#c9a227'] : [BANDS[d1], BANDS[d2], BANDS[e] || BANDS[0], '#c9a227'];
}
function rrect(c, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function sTxt(c, s, x, y, size, col, align, bold) { c.font = (bold ? '700 ' : '600 ') + size + 'px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif'; c.textAlign = align || 'center'; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(s, x, y); }
// pouzdro součástky při pohledu shora (místní souřadnice, ploše v ose x)
function drawBody(c, f) {
  const d = ES.getDef(f.it.type), sub = d.sub, P = f.pads, b = f.box, x0 = Math.min(...P.map(q => q.x)), x1 = Math.max(...P.map(q => q.x));
  const lead = () => { c.strokeStyle = '#b9bcc2'; c.lineWidth = 0.55; c.beginPath(); c.moveTo(P[0].x, 0); c.lineTo(P[P.length - 1].x, 0); c.stroke(); };
  const shade = (x, y, w, h, top, bot) => { const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, top); g.addColorStop(1, bot); return g; };
  c.save(); c.lineWidth = 0.15; c.strokeStyle = 'rgba(0,0,0,.55)';
  if (b.type === 'axial') {
    lead(); const w = b.w, h = sub === 'res' ? 2.3 : 2.1;
    let body = '#d9c49a'; if (sub === 'diode') body = '#c9622b'; if (sub === 'zener') body = '#d9822b'; if (sub === 'ind') body = '#2f7d4a'; if (sub === 'fuse') body = '#cfd6dc'; if (sub === 'reed') body = 'rgba(220,240,255,.75)';
    c.fillStyle = shade(0, -h / 2, w, h, body, body); rrect(c, -w / 2, -h / 2, w, h, sub === 'res' ? 0.9 : 0.5); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.28)'; rrect(c, -w / 2 + 0.3, -h / 2 + 0.25, w - 0.6, h * 0.3, 0.3); c.fill();
    if (sub === 'res') { const bs = resBands(ES.Elec.si(f.it.t[6], 1000)), st = w / 6.5; bs.forEach((col, i) => { c.fillStyle = col; c.fillRect(-w / 2 + st * (i < 3 ? 1 + i : 4.6), -h / 2, st * 0.55, h); }); }
    if (sub === 'diode' || sub === 'zener') { c.fillStyle = sub === 'diode' ? '#e8e8e8' : '#111'; const kx = (f.base.lab && f.base.lab[1] === 'K') ? w / 2 - 0.9 : -w / 2 + 0.3; c.fillRect(kx, -h / 2, 0.6, h); }
    if (sub === 'fuse') { c.fillStyle = '#9aa4ad'; c.fillRect(-w / 2, -h / 2, 1.6, h); c.fillRect(w / 2 - 1.6, -h / 2, 1.6, h); c.strokeStyle = '#555'; c.lineWidth = 0.15; c.beginPath(); c.moveTo(-w / 2 + 1.6, 0); c.lineTo(w / 2 - 1.6, 0); c.stroke(); }
  } else if (b.type === 'circle') {
    const r = b.r;
    let top = '#333', bot = '#111';
    if (sub === 'led' || sub === 'rgb') { const L = ES.Elec.LEDC[parseInt(f.it.t[4]) || 0] || ES.Elec.LEDC[0]; top = sub === 'rgb' ? '#f4f4f4' : L[1]; bot = sub === 'rgb' ? '#bbb' : L[1]; }
    if (sub === 'ecap') { top = '#2c4f9e'; bot = '#1b336b'; }
    if (sub === 'ldr') { top = '#e7a94a'; bot = '#b9792a'; }
    if (sub === 'ntc') { top = '#222'; bot = '#000'; }
    if (sub === 'phtr') { top = '#333'; bot = '#111'; }
    const g = c.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r); g.addColorStop(0, top); g.addColorStop(1, bot);
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.stroke();
    if (f.flat) { c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(r * 0.82, -r * 0.6, r * 0.18, r * 1.2); }
    if (sub === 'ecap') { c.fillStyle = '#b8c3d8'; c.beginPath(); c.arc(0, 0, r, Math.PI * 0.32, Math.PI * 0.68 + 0.001, false); c.lineTo(0, 0); c.closePath(); c.fill(); sTxt(c, '−', 0, r * 0.62, r * 0.45, '#1b336b', 'center', true); sTxt(c, '+', P[0].x, -r * 0.55, r * 0.45, '#fff', 'center', true); }
    if (sub === 'ldr') { c.strokeStyle = '#7a3a12'; c.lineWidth = 0.25; c.beginPath(); for (let i = -2; i <= 2; i++) { c.moveTo(-r * 0.6, i * r * 0.22); c.lineTo(r * 0.6, i * r * 0.22); } c.stroke(); }
    if (sub === 'buzz') { c.fillStyle = '#000'; c.beginPath(); c.arc(0, 0, r * 0.18, 0, 7); c.fill(); sTxt(c, '+', P[0].x, -r * 0.6, 1.6, '#ddd', 'center', true); }
    if (sub === 'led' || sub === 'rgb') { c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.arc(-r * 0.35, -r * 0.35, r * 0.25, 0, 7); c.fill(); }
  } else if (b.type === 'to92') {
    const w = b.w; c.fillStyle = shade(0, -w / 2, w, w, '#3a3a3a', '#141414'); c.beginPath(); c.moveTo(-w / 2, 1.2); c.lineTo(w / 2, 1.2); c.arc(0, 1.2, w / 2, 0, Math.PI, true); c.closePath(); c.fill(); c.stroke();
    sTxt(c, sub === 'pnp' ? 'BC557' : sub === 'nmos' ? '2N7000' : 'BC547', 0, -0.6, 0.9, '#bbb');
  } else if (b.type === 'to220') {
    const w = b.w; c.fillStyle = '#b8bec6'; c.fillRect(-w / 2, -3.2, w, 1.8); c.fillStyle = shade(0, -1.6, w, 4.6, '#333', '#111'); c.fillRect(-w / 2, -1.6, w, 4.6); c.strokeRect(-w / 2, -1.6, w, 4.6);
    sTxt(c, sub === 'reg' ? '7805' : 'IRLZ44N', 0, 0.5, 1.1, '#ccc');
  } else if (f.base.lay === 'dip') {
    const ys = P.map(q => q.y), xs = P.map(q => q.x), w = Math.max(...xs) - Math.min(...xs) - 1.6, h = Math.max(...ys) - Math.min(...ys) + 2.2;
    c.fillStyle = shade(0, -h / 2, w, h, '#2e2e2e', '#151515'); rrect(c, -w / 2, -h / 2, w, h, 0.4); c.fill(); c.stroke();
    c.fillStyle = '#444'; c.beginPath(); c.arc(0, -h / 2, 0.9, 0, Math.PI); c.fill(); c.beginPath(); c.arc(-w / 2 + 1, -h / 2 + 1, 0.35, 0, 7); c.fill();
    const lbl = sub === 'gate' ? (f.pkg.split(' ')[1] || '') : sub === 'opto' ? 'PC817' : '';
    if (sub === 'seg7') { c.strokeStyle = '#444'; c.lineWidth = 0.7; const s = Math.min(w, h) * 0.32; c.beginPath(); c.moveTo(-s / 2, -s); c.lineTo(s / 2, -s); c.lineTo(s / 2, s); c.lineTo(-s / 2, s); c.closePath(); c.moveTo(-s / 2, 0); c.lineTo(s / 2, 0); c.stroke(); }
    else if (lbl) { c.save(); c.rotate(h > w ? Math.PI / 2 : 0); sTxt(c, lbl, 0, 0, Math.min(1.4, Math.max(w, h) / 6), '#bdbdbd'); c.restore(); }
  } else if (f.base.lay === 'relay') {
    const xs = P.map(q => q.x), ys = P.map(q => q.y), X0 = Math.min(...xs) - 2.2, X1 = Math.max(...xs) + 2.2, Y0 = Math.min(...ys) - 2.6, Y1 = Math.max(...ys) + 2.6;
    c.fillStyle = shade(0, Y0, X1 - X0, Y1 - Y0, '#2f6fd6', '#1d4fa6'); rrect(c, X0, Y0, X1 - X0, Y1 - Y0, 0.6); c.fill(); c.stroke();
    sTxt(c, 'SRD-05VDC', (X0 + X1) / 2 + 2, (Y0 + Y1) / 2 - 1.2, 1.5, '#e8f0ff', 'center', true); sTxt(c, 'SONGLE', (X0 + X1) / 2 + 2, (Y0 + Y1) / 2 + 1.2, 1.1, '#bcd0f5');
  } else if (f.base.lay === 'module') {
    const xs = P.map(q => q.x), ys = P.map(q => q.y), X0 = Math.min(...xs) - 2, X1 = Math.max(...xs) + 2, Y0 = Math.min(...ys) - 2.2, Y1 = Math.max(...ys) + 2.2;
    c.fillStyle = shade(0, Y0, X1 - X0, Y1 - Y0, '#2459b8', '#173f88'); rrect(c, X0, Y0, X1 - X0, Y1 - Y0, 0.6); c.fill(); c.stroke();
    const cx = (X0 + X1) / 2, cy = (Y0 + Y1) / 2, rr = Math.min(X1 - X0, Y1 - Y0) * 0.28;
    c.fillStyle = '#2a2a2a'; c.fillRect(cx - rr, cy - rr, rr * 2, rr * 2); c.fillStyle = '#b07a3a'; c.beginPath(); c.arc(cx, cy, rr * 0.7, 0, 7); c.fill();
    c.fillStyle = '#111'; c.fillRect(cx + rr * 1.4, cy - rr * 0.5, rr * 0.9, rr); sTxt(c, f.pkg.replace('modul ', ''), cx, Y0 + 1.6, 1.3, '#e8f0ff', 'center', true);
  } else if (b.type === 'term' || f.base.out === 'term') {
    const w = x1 - x0 + 5.08, X0 = x0 - 2.54; c.fillStyle = shade(0, -4.6, w, 7.4, '#2f9e5a', '#1c7a40'); rrect(c, X0, -4.6, w, 7.4, 0.4); c.fill(); c.stroke();
    for (const q of P) { c.fillStyle = '#c9ccd1'; c.beginPath(); c.arc(q.x, -2.4, 1.5, 0, 7); c.fill(); c.strokeStyle = '#666'; c.lineWidth = 0.3; c.beginPath(); c.moveTo(q.x - 1, -2.4); c.lineTo(q.x + 1, -2.4); c.stroke(); }
  } else if (f.base.out === 'header' || f.base.lay === 'board') {
    const w = x1 - x0 + 2.54; c.fillStyle = '#1b1b1b'; c.fillRect(x0 - 1.27, -1.27, w, 2.54); c.strokeRect(x0 - 1.27, -1.27, w, 2.54);
    c.fillStyle = '#d9b25a'; for (const q of P) c.fillRect(q.x - 0.32, -0.32, 0.64, 0.64);
  } else if (b.type === 'rect') {
    let top = '#333', bot = '#151515';
    if (sub === 'cap') { top = '#e9a23b'; bot = '#c97f1d'; }
    if (sub === 'pot') { top = '#2b67c9'; bot = '#1b4a99'; }
    if (sub === 'toggle' || sub === 'spdt') { top = '#9aa1a9'; bot = '#6b737c'; }
    c.fillStyle = shade(0, -b.h / 2, b.w, b.h, top, bot); rrect(c, -b.w / 2, -b.h / 2, b.w, b.h, sub === 'cap' ? b.h / 2 : 0.5); c.fill(); c.stroke();
    if (sub === 'push' || sub === 'pushnc') { c.fillStyle = '#555'; c.beginPath(); c.arc(0, 0, Math.min(b.w, b.h) * 0.3, 0, 7); c.fill(); c.fillStyle = '#7a7a7a'; c.beginPath(); c.arc(-0.3, -0.3, Math.min(b.w, b.h) * 0.18, 0, 7); c.fill(); }
    if (sub === 'pot') { c.fillStyle = '#f2f2f2'; c.beginPath(); c.arc(0, 0, Math.min(b.w, b.h) * 0.3, 0, 7); c.fill(); c.strokeStyle = '#333'; c.lineWidth = 0.35; c.beginPath(); c.moveTo(-1.2, 0); c.lineTo(1.2, 0); c.moveTo(0, -1.2); c.lineTo(0, 1.2); c.stroke(); }
    if (sub === 'toggle' || sub === 'spdt') { c.fillStyle = '#e0e0e0'; c.fillRect(-0.8, -b.h / 2 - 1, 1.6, b.h * 0.6); }
  }
  c.restore();
}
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
// natočený obdélník součástky (pro kolize popisků)
function fpRect(f) { const [w, h] = f.r & 1 ? [f.h, f.w] : [f.w, f.h]; const b = f.box, bw = b.type === 'circle' ? 2 * b.r : (b.w || 0), bh = b.type === 'circle' ? 2 * b.r : (b.h || 0), [W, H] = f.r & 1 ? [Math.max(h, bh), Math.max(w, bw)] : [Math.max(w, bw), Math.max(h, bh)]; return [f.x - W / 2, f.y - H / 2, f.x + W / 2, f.y + H / 2]; }
// polohy popisků: zkouší nad / pod / vpravo / vlevo, aby se nepřekrývaly s jinými součástkami ani popisky
function labelSpots(sc, c) {
  const out = new Map(), taken = sc.fps.map(fpRect), hit = R => taken.some(o => R[0] < o[2] && R[2] > o[0] && R[1] < o[3] && R[3] > o[1]);
  c.font = '700 1.9px -apple-system, Helvetica, Arial, sans-serif';
  for (const f of sc.fps) {
    const r = fpRect(f), tw = c.measureText(f.name).width + 0.6, th = 2.2, cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2, m = 0.5;
    const cand = [[cx, r[1] - m - th / 2], [cx, r[3] + m + th / 2], [r[2] + m + tw / 2, cy], [r[0] - m - tw / 2, cy], [r[2] + tw / 2, r[1] - th / 2], [r[0] - tw / 2, r[1] - th / 2]];
    let best = cand[0];
    for (const p of cand) { const R = [p[0] - tw / 2, p[1] - th / 2, p[0] + tw / 2, p[1] + th / 2]; if (!hit(R)) { best = p; break; } }
    out.set(f, best); taken.push([best[0] - tw / 2, best[1] - th / 2, best[0] + tw / 2, best[1] + th / 2]);
  }
  return out;
}
// opt: { sel: Set uid, tsel: index spoje, rats, bad, bottom (pohled zespodu), hoverPad, hoverFp, pins }
function draw(c, sc, opt) {
  opt = opt || {};
  const pcb = sc.pcb, bot = !!opt.bottom, real = !!opt.real && !bot;
  c.save();
  if (bot) { c.translate(pcb.W, 0); c.scale(-1, 1); }
  // deska se zaoblenými rohy a stínem
  c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 6; c.shadowOffsetY = 1.2;
  c.fillStyle = bot ? COL.fr4 : real ? COL.mask : '#2f6b3c'; rrect(c, 0, 0, pcb.W, pcb.H, real ? 1.5 : 0.3); c.fill(); c.restore();
  c.strokeStyle = bot ? '#3a2e19' : real ? COL.maskEdge : '#1e4a28'; c.lineWidth = 0.35; rrect(c, 0, 0, pcb.W, pcb.H, real ? 1.5 : 0.3); c.stroke();
  c.fillStyle = bot ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.07)'; for (let x = IN; x < pcb.W; x += IN) for (let y = IN; y < pcb.H; y += IN) c.fillRect(x - 0.08, y - 0.08, 0.16, 0.16);
  // spoje: zespodu měď, shora prosvítají pod nepájivou maskou
  c.lineCap = 'round'; c.lineJoin = 'round';
  pcb.tracks.forEach((t, k) => {
    if (t.j) return; const w = t.w || pcb.tw;
    c.beginPath(); t.pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]));
    if (k === opt.tsel) { c.strokeStyle = 'rgba(90,176,255,.55)'; c.lineWidth = w + 1.2; c.stroke(); }
    c.strokeStyle = bot || !real ? COL.cu : COL.trace; c.lineWidth = w; c.stroke();
    if (bot || !real) { c.strokeStyle = 'rgba(255,230,180,.35)'; c.lineWidth = w * 0.3; c.stroke(); }
  });
  // plošky
  const padsOn = () => { for (const q of sc.pads) {
    const g = c.createRadialGradient(q.x - q.r * 0.3, q.y - q.r * 0.3, 0.1, q.x, q.y, q.r);
    g.addColorStop(0, real ? '#f3d58c' : '#f0b46a'); g.addColorStop(1, real ? COL.pad : COL.cu);
    c.fillStyle = q === opt.hoverPad ? COL.sel : g;
    if (q.sq) { rrect(c, q.x - q.r, q.y - q.r, 2 * q.r, 2 * q.r, 0.25); c.fill(); } else { c.beginPath(); c.arc(q.x, q.y, q.r, 0, 7); c.fill(); }
    c.fillStyle = COL.hole; c.beginPath(); c.arc(q.x, q.y, q.d / 2, 0, 7); c.fill();
    if (real) { c.fillStyle = '#c4c7cc'; c.beginPath(); c.arc(q.x, q.y, Math.min(q.d / 2 - 0.05, 0.3), 0, 7); c.fill(); } // vývod součástky
  } };
  if (bot) padsOn();
  if (!bot) {
    padsOn();
    // pouzdra součástek
    for (const f of sc.fps) {
      const s = opt.sel && opt.sel.has(f.it.uid);
      c.save(); c.translate(f.x, f.y); c.rotate(f.r * Math.PI / 2);
      if (real) drawBody(c, f); else drawOutline(c, f, s ? COL.sel : COL.silk, s ? 0.4 : 0.22);
      if (real && (s || f === opt.hoverFp)) { c.save(); c.shadowColor = COL.sel; c.shadowBlur = 3; drawOutline(c, f, s ? COL.sel : 'rgba(90,176,255,.6)', s ? 0.4 : 0.25); c.restore(); }
      c.restore();
    }
    // vývody nad pouzdrem (pájecí body)
    if (real) for (const q of sc.pads) if (q.fp.box.type === 'axial') { c.fillStyle = 'rgba(205,208,214,.95)'; c.beginPath(); c.arc(q.x, q.y, Math.min(q.d / 2, 0.42), 0, 7); c.fill(); }
    // označení součástek
    const spots = labelSpots(sc, c);
    for (const f of sc.fps) {
      const [x, y] = spots.get(f); c.save(); c.lineJoin = 'round'; c.font = '700 1.9px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.strokeStyle = 'rgba(10,40,20,.85)'; c.lineWidth = real ? 0.5 : 0.35; c.strokeText(f.name, x, y); c.fillStyle = COL.silk; c.fillText(f.name, x, y); c.restore();
    }
    // názvy vývodů jen u vybrané součástky / pod myší (nebo při velkém přiblížení u modulů a desek)
    for (const f of sc.fps) {
      const show = (opt.sel && opt.sel.has(f.it.uid)) || f === opt.hoverFp || f.base.lay === 'board' || f.base.lay === 'module' || f.base.lay === 'relay' || f.base.out === 'term' || !!f.base.lab && f.base.n > 4 || opt.pins;
      if (!show || f.abs.length < 2) continue;
      for (const q of f.abs) {
        const lab = q.lab || ''; if (!lab) continue; c.font = '700 0.95px -apple-system, Helvetica, Arial, sans-serif'; const tw = c.measureText(lab).width + 0.5;
        const [ox, oy] = rotP(0, q.r + 0.85, f.r & 1 ? 0 : 0); const x = q.x + ox, y = q.y + oy;
        c.fillStyle = 'rgba(0,0,0,.72)'; rrect(c, x - tw / 2, y - 0.6, tw, 1.2, 0.4); c.fill(); sTxt(c, lab, x, y + 0.02, 0.95, '#fff', 'center', true);
      }
    }
  }
  // drátové propojky (strana součástek)
  pcb.tracks.forEach((t, k) => { if (!t.j) return; const a = t.pts[0], b = t.pts[t.pts.length - 1]; c.lineCap = 'round';
    c.strokeStyle = k === opt.tsel ? COL.sel : 'rgba(0,0,0,.4)'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(a[0], a[1] + 0.15); c.lineTo(b[0], b[1] + 0.15); c.stroke();
    c.strokeStyle = bot ? 'rgba(220,220,220,.35)' : '#d9dde2'; c.lineWidth = 0.6; c.setLineDash(bot ? [1, 0.8] : []); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.setLineDash([]); });
  if (opt.rats && opt.rats.length) { c.strokeStyle = COL.rat; c.lineWidth = 0.2; c.setLineDash([0.7, 0.5]); for (const r of opt.rats) { c.beginPath(); c.moveTo(r.a.x, r.a.y); c.lineTo(r.b.x, r.b.y); c.stroke(); } c.setLineDash([]); }
  if (opt.bad) { c.strokeStyle = COL.bad; c.lineWidth = 0.35; for (const [x, y] of opt.bad) { c.beginPath(); c.arc(x, y, 1.6, 0, 7); c.stroke(); } }
  c.restore();
}

// ---------------------------------------------------------------- export k leptání (SVG 1:1)
// přídavek na podleptání po prvcích: spoj / ploška se rozšíří jen tolik, aby k mědi jiné sítě zůstalo ≥ GROW_GAP
const GROW_GAP = 0.5;
function growMap(sc, gw) {
  const pcb = sc.pcb, T = pcb.tracks.filter(t => !t.j), tn = T.map(t => [...trackNets(sc, t)][0] || null), P = sc.pads;
  const same = (a, b) => a != null && a === b, segs = T.map(t => { const a = []; for (let i = 1; i < t.pts.length; i++) a.push([t.pts[i - 1], t.pts[i]]); return a; });
  const tw = k => T[k].w || pcb.tw;
  const padGap = i => { const a = P[i]; let g = Infinity;
    P.forEach((b, j) => { if (j !== i && !same(a.net, b.net)) g = Math.min(g, Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r); });
    T.forEach((t, k) => { if (same(a.net, tn[k])) return; for (const [u, v] of segs[k]) g = Math.min(g, segPt(a.x, a.y, u[0], u[1], v[0], v[1]) - a.r - tw(k) / 2); });
    return g; };
  const trGap = k => { let g = Infinity;
    P.forEach(a => { if (same(a.net, tn[k])) return; for (const [u, v] of segs[k]) g = Math.min(g, segPt(a.x, a.y, u[0], u[1], v[0], v[1]) - a.r - tw(k) / 2); });
    T.forEach((t, m) => { if (m === k || same(tn[k], tn[m])) return; for (const [u, v] of segs[k]) for (const [c, e] of segs[m]) g = Math.min(g, segSeg(u, v, c, e) - tw(k) / 2 - tw(m) / 2); });
    return g; };
  const clamp = g => Math.max(0, Math.min(gw, g - GROW_GAP));
  const pg = P.map((_, i) => gw ? clamp(padGap(i)) : 0), tg = T.map((_, k) => gw ? clamp(trGap(k)) : 0);
  let minGap = Infinity; P.forEach((_, i) => { minGap = Math.min(minGap, padGap(i)); }); T.forEach((_, k) => { minGap = Math.min(minGap, trGap(k)); });
  return { T, pg, tg, minGap, limited: pg.filter(g => g < gw).length + tg.filter(g => g < gw).length };
}
// grow = přídavek na podleptání (mm): spoje o grow širší, plošky o grow/2 větší – motiv pro leptání je sytě černý
function svg(doc, kind, mirror, grow) {
  const sc = scene(doc), pcb = sc.pcb, W = pcb.W, H = pcb.H, m = 5, f2 = v => Math.round(v * 1000) / 1000, gw = kind === 'cu' ? (+grow || 0) : 0;
  const tf = mirror ? ' transform="translate(' + f2(W) + ',0) scale(-1,1)"' : '';
  let s = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="' + (W + 2 * m) + 'mm" height="' + (H + 2 * m + 8) + 'mm" viewBox="' + (-m) + ' ' + (-m) + ' ' + (W + 2 * m) + ' ' + (H + 2 * m + 8) + '">\n';
  s += '<rect x="' + (-m) + '" y="' + (-m) + '" width="' + (W + 2 * m) + '" height="' + (H + 2 * m + 8) + '" fill="#fff"/>\n';
  const title = { cu: 'Měď (strana spojů) – motiv k leptání' + (mirror ? ', zrcadleně' : ', pohled ze strany součástek') + (gw ? ', přídavek na podleptání +' + String(gw).replace('.', ',') + ' mm' : ''), silk: 'Osazovací plán (strana součástek)', drill: 'Vrtací plán' }[kind];
  s += '<text x="0" y="' + f2(H + 5) + '" font-family="Helvetica,Arial" font-size="2.2" fill="#000">' + esc(title) + ' · ' + W + ' × ' + H + ' mm · tisk v měřítku 100 %</text>\n';
  s += '<g' + tf + '>\n'; // pozor: žádný zděděný stroke – výchozí tloušťka 1 = 1 mm by plošky zvětšila a slila
  if (kind === 'cu') {
    s += '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="none" stroke="#000" stroke-width="0.15"/>\n';
    const G = growMap(sc, gw);
    G.T.forEach((t, k) => { s += '<polyline points="' + t.pts.map(p => f2(p[0]) + ',' + f2(p[1])).join(' ') + '" fill="none" stroke="#000" stroke-width="' + f2((t.w || pcb.tw) + G.tg[k]) + '" stroke-linecap="round" stroke-linejoin="round"/>\n'; });
    sc.pads.forEach((q, i) => {
      const r = q.r + G.pg[i] / 2;
      s += q.sq ? '<rect x="' + f2(q.x - r) + '" y="' + f2(q.y - r) + '" width="' + f2(2 * r) + '" height="' + f2(2 * r) + '" fill="#000"/>\n' : '<circle cx="' + f2(q.x) + '" cy="' + f2(q.y) + '" r="' + f2(r) + '" fill="#000"/>\n';
      s += '<circle cx="' + f2(q.x) + '" cy="' + f2(q.y) + '" r="0.35" fill="#fff" stroke="none"/>\n'; // středicí důlek pro vrtání
    });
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

ES.PCB = { fixClearance, shortedPins, growMap, GROW_GAP, tidyPlace, optimize, autoplace, fpRect, SIZES, WIDTHS, G, IN, empty, base, footprint, netsOf, scene, sync, placeAll, autoroute, addJumpers, routePair, ratsnest, drc, validate, detach, draw, svg, bom, toFile, fromFile, hasData, rotP, trackNear, snapPad, segPt };
})(typeof window !== 'undefined' ? window : this);
