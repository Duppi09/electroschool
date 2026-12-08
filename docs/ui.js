// ElectroSchool – editor a ovládání simulace.
(function () {
'use strict';
const ES = window.ES, $ = s => document.querySelector(s);
const cv = $('#cv'), ctx = ES.themeCtx(cv.getContext('2d')), stage = $('#stage'), dlg = $('#dlg'), form = $('#dlgform');
const native = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.es;
const G = 3, snap = v => Math.round(v / G) * G;

let doc = { items: [], trailer: ES.DEFAULT_TRAILER, real: ES.emptyReal() }, fileName = 'Bez názvu.cad', filePath = null, dirty = false, ver = 0;
const view = { s: 4, ox: 40, oy: 40 }, view_ = view;
let tool = { kind: 'select' }, sel = new Set(), sim = null, simTimer = null, pressed = null;
let undoStack = [], redoStack = [], clip = [], drag = null, spaceDown = false, placeRot = 0;
const mouse = { x: 0, y: 0, rx: 0, ry: 0, in: false };
let jcache = { ver: -1, set: null }, hover = null;
const hover_ = () => hover;
// prvky svázané označením s prvkem pod kurzorem / vybraným prvkem (zvýrazní se oranžově)
function linkedSet() {
  const src = hover || (sel.size === 1 ? doc.items.find(i => sel.has(i.uid)) : null);
  if (!src || tool.kind !== 'select') return null;
  const d = ES.getDef(src.type), k = ES.norm(src.t[0]);
  if (!k || !d.terms || !d.terms.length || d.kind === 'supply' || d.noAuto || d.kind === 'motor3' || d.kind === 'motorYD' || d.kind === 'motor1') return null;
  const out = new Set(); for (const i of doc.items) if (i !== src && ES.norm(i.t[0]) === k) { const e = ES.getDef(i.type); if (e.kind !== 'supply' && !e.noAuto) out.add(i.uid); }
  return out.size ? out : null;
}
function linkHint(it) {
  const k = ES.norm(it.t[0]); if (!k) return '';
  const group = doc.items.filter(i => ES.norm(i.t[0]) === k && ES.getDef(i.type).terms && ES.getDef(i.type).kind !== 'supply' && !ES.getDef(i.type).noAuto);
  if (group.length < 2) return '';
  const cnt = {}; for (const i of group) { const n = ES.getDef(i.type).name; cnt[n] = (cnt[n] || 0) + 1; }
  return it.t[0] + ' je svázané označením s: ' + Object.entries(cnt).map(([n, c]) => (c > 1 ? c + '× ' : '') + n.toLowerCase()).join(', ') + ' (oranžově).';
}

// ------------------------------------------------------------ pomocné
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function touch() { ver++; dirty = true; title(); }
function title() {
  document.title = (dirty ? '• ' : '') + fileName + ' – ElectroSchool';
  if (native) native.postMessage({ cmd: 'title', name: fileName, dirty });
}
function snap_() { return JSON.stringify({ items: doc.items, real: doc.real, pcb: doc.pcb || null, dist: doc.dist || null }); }
function pushUndo() { undoStack.push(snap_()); if (undoStack.length > 150) undoStack.shift(); redoStack = []; }
function restore(json) { const j = JSON.parse(json); if (Array.isArray(j)) doc.items = j; else { doc.items = j.items; doc.real = j.real || ES.emptyReal(); doc.pcb = j.pcb || null; doc.dist = j.dist || null; } sel = new Set(); rsel = new Set(); rwsel = -1; touch(); render(); }
function hint(s) { $('#hint').textContent = s; }
const HINTS = {
  connect: 'Propojení: klepněte na první svorku (nebo vodič), pak na druhou. Všechny vodiče se pak přepočítají tak, aby se nepřekrývaly. Prst můžete držet a posouvat, bod se vybere až po zvednutí prstu. Klepnutí do prázdna / Esc = zrušit začátek.',
  select: 'Výběr: klik = vybrat (na vodiči celý vodič, druhý klik jen úsek), tažení = přesun, ⌫ = smazat, dvojklik = vlastnosti, R = otočit, ⌫ = smazat. Posun plátna: dva prsty / mezerník + tažení, zoom: gesto nebo ⌘ + kolečko.',
  place: 'Kliknutím vložíte součástku. R = otočit, Esc = konec.',
  wire: 'Vodič: klik = začátek, další kliky = lomové body, konec na svorce (vodič spojí vždy jen tyto dva body – svorkami a vodiči, přes které jen prochází nebo se s nimi překrývá, se nespojí) nebo dvojklikem. Odbočka z vodiče vytvoří tečku; křížení bez tečky spojené není. Shift = obrátit lomení, Esc = konec.',
  gfx: 'Tažením nakreslíte tvar. Esc = konec.',
  text: 'Kliknutím umístíte text.',
  sim: 'SIMULACE: klikáním ovládáte jističe, tlačítka a spínače (Shift + klik = tlačítko zůstane stisknuté). Klik na tepelné relé = vybavení, na pojistku = přepálení/výměna. Najetím myší změříte napětí.',
};

function ask(html, buttons) {
  return new Promise(res => {
    form.innerHTML = html + '<div class="btns">' + buttons.map((b, i) => '<button value="' + b[0] + '"' + (i === buttons.length - 1 ? ' class="primary" autofocus' : '') + '>' + b[1] + '</button>').join('') + '</div>';
    dlg.returnValue = '';
    // Enter potvrdí dialog (jako OK), Esc zruší – kromě víceřádkového pole a otevřeného výběru
    form.onkeydown = e => {
      if (e.key !== 'Enter' || e.isComposing || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'BUTTON') return;
      e.preventDefault(); dlg.close(buttons[buttons.length - 1][0]);
    };
    dlg.onclose = () => res(dlg.returnValue);
    dlg.showModal();
  });
}
async function confirmDiscard() {
  if (!dirty) return true;
  return (await ask('<h2>Zahodit neuložené změny?</h2><p>Schéma „' + esc(fileName) + '“ obsahuje změny, které nejsou uložené.</p>', [['no', 'Zrušit'], ['yes', 'Zahodit']])) === 'yes';
}

// ------------------------------------------------------------ kódování souboru
const enc1250 = (() => { const m = new Map(); try { const d = new TextDecoder('windows-1250'); for (let b = 128; b < 256; b++) m.set(d.decode(new Uint8Array([b])), b); } catch (e) {} return m; })();
function decodeBytes(u8) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch (e) {}
  try { return new TextDecoder('windows-1250').decode(u8); } catch (e) { return Array.from(u8, b => String.fromCharCode(b)).join(''); }
}
function encodeText(s) {
  const out = new Uint8Array(s.length); let ok = true;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c < 128) out[i] = c; else if (enc1250.has(s[i])) out[i] = enc1250.get(s[i]); else { ok = false; break; } }
  return ok ? out : new TextEncoder().encode(s);
}
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }
function unb64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }

// ------------------------------------------------------------ geometrie / hit-test
function itemBox(it) {
  const d = ES.getDef(it.type), n = it.n;
  if (d.kind === 'wire' || d.kind === 'gfx') return [Math.min(n[8], n[10]), Math.min(n[9], n[11]), Math.max(n[8], n[10]), Math.max(n[9], n[11])];
  if (d.kind === 'text') { const h = Math.max(2.6, Math.abs(n[11] - n[9]) || 3.4); return [n[8], n[9], n[8] + Math.max(4, (it.extra || '').length * h * 0.55), n[9] + h]; }
  if (d.kind === 'node') return [n[8] - 1, n[9] - 1, n[8] + 1, n[9] + 1];
  if (d.kind === 'unknown') return [n[8] + n[12], n[9] + n[13], n[8] + Math.max(n[14], n[12] + 3), n[9] + Math.max(n[15], n[13] + 3)];
  const b = ES.bboxOf(it); return [n[8] + b[0], n[9] + b[1], n[8] + b[2], n[9] + b[3]];
}
function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy; let t = l ? ((px - x1) * dx + (py - y1) * dy) / l : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
}
function hit(x, y) {
  const its = doc.items; let best = null;
  for (let i = its.length - 1; i >= 0; i--) {
    const it = its[i], k = ES.getDef(it.type).kind;
    if (k === 'wire' || k === 'gfx' || k === 'node') continue;
    const b = itemBox(it); if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) {
      // přednost má prvek, jehož střed je blíž
      const dd = Math.hypot(x - (b[0] + b[2]) / 2, y - (b[1] + b[3]) / 2); if (!best || dd < best[1]) best = [it, dd];
    }
  }
  const tol = Math.max(1.2, 5 / view.s);
  for (let i = its.length - 1; i >= 0; i--) { const it = its[i], n = it.n; if (ES.WIRE.has(it.type) && segDist(x, y, n[8], n[9], n[10], n[11]) < tol) return (best && best[1] < 3) ? best[0] : it; }
  if (best) return best[0];
  for (let i = its.length - 1; i >= 0; i--) {
    const it = its[i], d = ES.getDef(it.type), n = it.n; if (d.kind !== 'gfx') continue;
    if (d.shape === 'line') { if (segDist(x, y, n[8], n[9], n[10], n[11]) < tol) return it; }
    else { const b = itemBox(it); if (x >= b[0] - tol && x <= b[2] + tol && y >= b[1] - tol && y <= b[3] + tol) return it; }
  }
  return null;
}
function termAt(x, y) { for (const it of doc.items) if (!ES.WIRE.has(it.type) && it.type !== ES.NODE) for (const [tx, ty] of ES.termsOf(it)) if (tx === x && ty === y) return true; return false; }
// prvky, které se v simulaci ovládají klepnutím
const PRESS_KINDS = new Set(['breaker', 'mswitch', 'mstarter', 'rcd', 'fuse', 'thermal', 'hsw', 'socket', 'socket3', 'load3']);
const pressable = d => !!(d.click || d.tariff || PRESS_KINDS.has(d.kind));
// cíl klepnutí v simulaci: přednost má ovladatelný prvek nejblíž prstu / kurzoru (obrys kontaktu
// sahá daleko doleva kvůli značce ovládání, takže by jinak mohl „vyhrát“ sousední pomocný kontakt)
function simTarget(x, y) {
  const tol = (T && T.id !== null) ? Math.max(1.5, 8 / view.s) : 0;
  let best = null;
  for (const it of doc.items) {
    const d = ES.getDef(it.type); if (!d.terms || !d.terms.length || ES.WIRE.has(it.type)) continue;
    const pr = pressable(d), t = pr ? tol : 0, b = itemBox(it);
    if (x < b[0] - t || x > b[2] + t || y < b[1] - t || y > b[3] + t) continue;
    // vzdálenost od čáry značky (svisle mezi svorkami) – rozhoduje, čí značka je prstu nejblíž
    const tp = ES.termsOf(it); let dd = Infinity;
    for (let i = 0; i < tp.length; i++) for (let j = i; j < tp.length; j++) dd = Math.min(dd, segDist(x, y, tp[i][0], tp[i][1], tp[j][0], tp[j][1]));
    dd = Math.min(dd, Math.hypot(x - (b[0] + b[2]) / 2, y - (b[1] + b[3]) / 2) + 2);
    if (!best || dd < best[1]) best = [it, dd];
  }
  return best ? best[0] : hit(x, y);
}
function connectsAt(x, y) {
  for (const it of doc.items) {
    if (ES.WIRE.has(it.type)) { const n = it.n; if ((n[8] === x && n[9] === y) || (n[10] === x && n[11] === y) || ES.onSeg(x, y, [n[8], n[9], n[10], n[11]])) return true; }
    else for (const [tx, ty] of ES.termsOf(it)) if (tx === x && ty === y) return true;
  }
  return false;
}
function bounds(items) {
  let b = null;
  for (const it of items) { const q = itemBox(it); b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])] : q.slice(); }
  return b;
}

// ------------------------------------------------------------ vykreslení
function resize() {
  const r = stage.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
}
function drawScene(c, opt) {
  const order = k => k === 'gfx' ? 0 : k === 'wire' ? 1 : k === 'text' ? 3 : 2;
  for (let pass = 0; pass < 4; pass++) for (const it of doc.items) {
    if (order(ES.getDef(it.type).kind) !== pass) continue;
    ES.drawItem(c, it, { sim: opt.sim, selected: opt.sel && opt.sel.has(it.uid), linked: opt.link && opt.link.has(it.uid) });
  }
  if (jcache.ver !== ver) { jcache = { ver, set: ES.junctions(doc) }; for (const it of doc.items) if (it.type === ES.NODE) jcache.set.add(it.n[8] + ',' + it.n[9]); }
  for (const k of jcache.set) {
    const [x, y] = k.split(',').map(Number); let col = '#1d1d1f';
    if (opt.sim) { const net = opt.sim.nets.ofKey.get(k); col = ES.potColor(net === undefined ? 0 : opt.sim.netPot[net], true); }
    c.fillStyle = col; c.beginPath(); c.arc(x, y, 0.75, 0, 7); c.fill();
  }
}
let pcache = { ver: -1, pts: [] }, passHover = false, ncache = { ver: -1, nets: null }, selNetHint = null;
function render() {
  resize(); ctx.themed = mode !== 'real' && mode !== 'pcb';
  if (mode === 'real') { renderReal(); updateInfo(); return; }
  if (mode === 'pcb') { renderPCB(); updateInfo(); return; }
  if (mode === 'dist') { renderDist(); updateInfo(); return; }
  const dpr = window.devicePixelRatio || 1, W = cv.width / dpr, H = cv.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  ctx.translate(view.ox, view.oy); ctx.scale(view.s, view.s);
  // papír
  const cb = bounds(doc.items) || [0, 0, 0, 0];
  const pg = [Math.min(0, cb[0] - 30), Math.min(0, cb[1] - 30), Math.max(420, cb[2] + 60), Math.max(297, cb[3] + 60)];
  ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 12; ctx.fillRect(pg[0], pg[1], pg[2] - pg[0], pg[3] - pg[1]); ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
  // mřížka
  if (!sim && view.s >= 2.2) {
    const step = view.s >= 4 ? G : G * 2, x0 = Math.max(pg[0], Math.floor(-view.ox / view.s / step) * step), y0 = Math.max(pg[1], Math.floor(-view.oy / view.s / step) * step);
    const x1 = Math.min(pg[2], (W - view.ox) / view.s), y1 = Math.min(pg[3], (H - view.oy) / view.s), r = 0.9 / view.s;
    ctx.fillStyle = '#b9bcc6';
    for (let x = x0; x <= x1; x += step) for (let y = y0; y <= y1; y += step) ctx.fillRect(x - r / 2, y - r / 2, r, r);
  }
  drawScene(ctx, { sim, sel, link: linkedSet() });
  if (sim && !sim.real && flowOn && sim.elec && sim.elec.flow) drawFlow(ctx, sim.elec.flow, sim.t);
  if (!sim) {
    // svorka, přes kterou vodič jen prochází, NENÍ spojená – červený kroužek upozorní žáka
    if (pcache.ver !== ver) {
      const ws = doc.items.filter(i => ES.WIRE.has(i.type)); pcache = { ver, pts: [] };
      for (const it of doc.items) if (!ES.WIRE.has(it.type) && it.type !== ES.NODE) for (const [x, y] of ES.termsOf(it))
        if (ws.some(w => ES.onSeg(x, y, [w.n[8], w.n[9], w.n[10], w.n[11]])) && !ws.some(w => (w.n[8] === x && w.n[9] === y) || (w.n[10] === x && w.n[11] === y))) pcache.pts.push([x, y]);
    }
    // vybraný vodič: zvýraznit celou jeho síť (co všechno je s ním opravdu spojené)
    if (sel.size === 1) {
      const w = doc.items.find(i => sel.has(i.uid));
      if (w && ES.WIRE.has(w.type) && w.type !== 10106) {
        if (ncache.ver !== ver) ncache = { ver, nets: ES.buildNets(doc) };
        const nets = ncache.nets, id = nets.ofKey.get(w.n[8] + ',' + w.n[9]);
        ctx.save(); ctx.globalAlpha = 0.3; ctx.strokeStyle = '#ff9100'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
        for (const i of doc.items) if (ES.WIRE.has(i.type) && nets.ofKey.get(i.n[8] + ',' + i.n[9]) === id) { ctx.beginPath(); ctx.moveTo(i.n[8], i.n[9]); ctx.lineTo(i.n[10], i.n[11]); ctx.stroke(); }
        ctx.globalAlpha = 0.9; ctx.lineWidth = 0.45; let k = 0;
        for (const i of doc.items) if (!ES.WIRE.has(i.type) && i.type !== ES.NODE) for (const [x, y] of ES.termsOf(i)) if (nets.ofKey.get(x + ',' + y) === id) { ctx.beginPath(); ctx.arc(x, y, 1.6, 0, 7); ctx.stroke(); k++; }
        ctx.restore();
        if (selNetHint !== w.uid) { selNetHint = w.uid; hint('Vybraný vodič: oranžově je zvýrazněno vše, co je s ním spojené (' + k + ' svorek). Tak snadno najdete špatné propojení.'); }
      }
    } else selNetHint = null;
    if (pcache.pts.length) { ctx.strokeStyle = '#d92b2b'; ctx.lineWidth = 0.45; for (const [x, y] of pcache.pts) { ctx.beginPath(); ctx.arc(x, y, 1.5, 0, 7); ctx.stroke(); } }
    // svorky při kreslení vodiče
    if (tool.kind === 'wire') {
      ctx.strokeStyle = '#0a66e8'; ctx.lineWidth = 0.25;
      for (const it of doc.items) for (const [x, y] of ES.termsOf(it)) ctx.strokeRect(x - 0.8, y - 0.8, 1.6, 1.6);
      if (mouse.in && !autoOn(tool)) { ctx.fillStyle = connectsAt(mouse.x, mouse.y) ? '#0a66e8' : 'rgba(10,102,232,.35)'; ctx.beginPath(); ctx.arc(mouse.x, mouse.y, 1.1, 0, 7); ctx.fill(); }
      if (autoOn(tool)) {
        if (tool.a) { const [ax, ay] = tool.a.p, b = cand ? cand.p : [mouse.rx, mouse.ry]; ctx.save(); ctx.setLineDash([1.2, 1]); ctx.strokeStyle = '#0a66e8'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.restore();
          ctx.fillStyle = '#16a34a'; ctx.beginPath(); ctx.arc(ax, ay, 1.6, 0, 7); ctx.fill(); ctx.strokeStyle = '#16a34a'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.arc(ax, ay, 3, 0, 7); ctx.stroke(); }
        if (cand) { ctx.strokeStyle = cand.term ? '#0a66e8' : '#c25400'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.arc(cand.p[0], cand.p[1], 2.4, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(cand.p[0], cand.p[1], 0.8, 0, 7); ctx.fillStyle = ctx.strokeStyle; ctx.fill(); }
      } else if (tool.start) { ctx.strokeStyle = '#0a66e8'; ctx.lineWidth = 0.4; ctx.beginPath(); const pts = route(tool.start, [mouse.x, mouse.y], tool.flip); ctx.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]); ctx.stroke(); }
    }
    if (tool.kind === 'place' && mouse.in) ES.drawItem(ctx, ES.newItem(tool.type, mouse.x, mouse.y, placeRot), { ghost: true });
    if (drag && drag.kind === 'gfx') { const g = ES.newItem(tool.type, drag.x0, drag.y0); g.n[10] = mouse.x; g.n[11] = mouse.y; ES.drawItem(ctx, g, {}); }
    if (drag && drag.cplan) { ctx.save(); ctx.setLineDash([1.2, 0.9]); ctx.strokeStyle = '#e07b00'; ctx.lineWidth = 0.4; for (const l of compLinkPts(drag.cplan)) { ctx.beginPath(); ctx.moveTo(l.a[0], l.a[1]); ctx.lineTo(l.b[0], l.b[1]); ctx.stroke(); } ctx.restore(); }
    if (drag && drag.kind === 'band') { ctx.strokeStyle = '#0a66e8'; ctx.fillStyle = 'rgba(10,102,232,.1)'; ctx.lineWidth = 1 / view.s; const x = Math.min(drag.x0, mouse.rx), y = Math.min(drag.y0, mouse.ry), w = Math.abs(mouse.rx - drag.x0), h = Math.abs(mouse.ry - drag.y0); ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h); }
  }
  $('#pos').textContent = (sim ? 'čas ' + sim.t.toFixed(1) + ' s   ' : '') + 'x ' + mouse.x + '  y ' + mouse.y + '   ' + Math.round(view.s * 25) + ' %';
  updateInfo();
}
// ------------------------------------------------------------ animace proudu (smysl od + k −)
let flowOn = (() => { try { return localStorage.getItem('es.flow') === '1'; } catch (e) { return false; } })();
function setFlow(on) {
  flowOn = on; try { localStorage.setItem('es.flow', on ? '1' : '0'); } catch (e) {}
  if (sim) { sim.flowOn = on; if (sim.elec) sim.elec.flow = on ? ES.Elec.flows(sim) : null; }
  syncFlowBtn(); render();
}
function syncFlowBtn() { const b = $('#flowbtn'); if (b) { b.classList.toggle('on', flowOn); b.setAttribute('aria-pressed', flowOn ? 'true' : 'false'); } }
function drawFlow(c, flow, t) {
  const GAP = 5;
  c.save();
  for (const [x1, y1, x2, y2, I] of flow) {
    const a = Math.abs(I); if (a < 2e-5) continue;
    const L = Math.hypot(x2 - x1, y2 - y1); if (L < 0.5) continue;
    const lg = Math.log10(a / 1e-4), v = Math.max(3, Math.min(36, 7 + 6 * lg)), r = Math.max(0.45, Math.min(1.05, 0.65 + 0.12 * lg));
    const ux = (x2 - x1) / L, uy = (y2 - y1) / L, sg = I > 0 ? 1 : -1;
    const off = ((sg * t * v) % GAP + GAP) % GAP;
    c.fillStyle = a > 0.5 ? '#ff3b2f' : a > 0.05 ? '#ff8a00' : '#ffb800'; c.strokeStyle = 'rgba(90,50,0,.55)'; c.lineWidth = 0.18;
    for (let s = off; s < L; s += GAP) { c.beginPath(); c.arc(x1 + ux * s, y1 + uy * s, r, 0, 7); c.fill(); c.stroke(); }
  }
  c.restore();
}
function route(a, b, flip) {
  if (a[0] === b[0] || a[1] === b[1]) return [a, b];
  let hfirst = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]); if (flip) hfirst = !hfirst;
  return hfirst ? [a, [b[0], a[1]], b] : [a, [a[0], b[1]], b];
}

// ------------------------------------------------------------ pohled
function curView() { return mode === 'real' ? rview : mode === 'pcb' ? pview : mode === 'dist' ? dview : view_; }
function zoomAt(f, cx, cy) {
  const view = curView(), lo = mode === 'real' ? 0.4 : mode === 'pcb' ? 1.5 : mode === 'dist' ? 0.4 : 0.8, hi = mode === 'real' ? 14 : mode === 'pcb' ? 80 : mode === 'dist' ? 12 : 24;
  const s = Math.max(lo, Math.min(hi, view.s * f)); f = s / view.s;
  view.ox = cx - (cx - view.ox) * f; view.oy = cy - (cy - view.oy) * f; view.s = s; render();
}
function fit() {
  const r = stage.getBoundingClientRect(), b = bounds(doc.items) || [0, 0, 300, 200];
  const w = Math.max(60, b[2] - b[0] + 30), h = Math.max(40, b[3] - b[1] + 30);
  view.s = Math.max(0.8, Math.min(9, Math.min(r.width / w, r.height / h)));
  view.ox = (r.width - (b[0] + b[2]) * view.s) / 2; view.oy = (r.height - (b[1] + b[3]) * view.s) / 2; render();
}
function toWorld(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - view.ox) / view.s, (e.clientY - r.top - view.oy) / view.s]; }

// ------------------------------------------------------------ úpravy
function autoName(d) {
  const lastOf = f => { for (let i = doc.items.length - 1; i >= 0; i--) { const k = ES.getDef(doc.items[i].type); if (f(k) && doc.items[i].t[0]) return doc.items[i].t[0]; } return null; };
  if (d.kind === 'el') return d.pre ? nextFree(d.pre) : '';
  if (d.noAuto) { if (d.kind === 'stage') return String(doc.items.filter(i => ES.getDef(i.type).kind === 'stage').length); return d.pre || ''; }
  if (d.kind === 'supply') return '-X';
  // Pomocný kontakt nemá vlastní pohon, patří k poslední vložené cívce. Stykač dostane
  // označení cívky, která ještě stykač nemá, jinak nové volné číslo (dřív kopíroval
  // označení předchozího stykače, takže jedna cívka spínala všechny stykače).
  if (d.kind === 'contact' && !d.click && d.src === 'act') return lastOf(k => k.kind === 'load' && ['coil', 'ton', 'toff', 'pulse', 'stair'].includes(k.sub)) || lastOf(k => k.kind === 'contactor') || '-KM1';
  if (d.kind === 'contactor') {
    const has = new Set(doc.items.filter(i => ES.getDef(i.type).kind === 'contactor').map(i => ES.norm(i.t[0])));
    const free = doc.items.find(i => ES.getDef(i.type).sub === 'coil' && i.t[0] && !has.has(ES.norm(i.t[0]))); if (free) return free.t[0];
  }
  if (d.kind === 'contact' && (d.src === 'ton' || d.src === 'toff')) return lastOf(k => k.sub === d.src) || lastOf(k => k.sub === 'ton' || k.sub === 'toff') || '-KT1';
  if (d.click === 'trip') return lastOf(k => k.kind === 'thermal') || '-F1';
  if (d.kind === 'load' && d.sub === 'coil') { // cívka převezme jméno stykače, který ještě cívku nemá
    const coils = new Set(doc.items.filter(i => ES.getDef(i.type).sub === 'coil').map(i => ES.norm(i.t[0])));
    const free = doc.items.find(i => ES.getDef(i.type).kind === 'contactor' && !coils.has(ES.norm(i.t[0]))); if (free) return free.t[0];
  }
  return nextFree(d.pre);
}
// nejbližší volné číslo pro předponu (napříč všemi prvky, -KM a KM je totéž)
function nextFree(pre, taken) {
  const base = ES.norm(pre), re = new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\d+)$');
  let max = 0;
  for (const it of doc.items) { const m = re.exec(ES.norm(it.t[0])); if (m) max = Math.max(max, +m[1]); }
  if (taken) for (const k of taken) { const m = re.exec(k); if (m) max = Math.max(max, +m[1]); }
  return pre + (max + 1);
}
// prvky, které samy něco ovládají (vlastní pohon); kontakty se k nim váží označením
function isDriver(d) { return d.kind === 'contactor' || d.kind === 'thermal' || d.kind === 'key' || (d.kind === 'load' && !['lamp', 'blink', 'horn', 'valve', 'light', 'bell'].includes(d.sub)) || (d.kind === 'contact' && (d.click === 'momentary' || d.click === 'toggle')); }
function place(type, x, y) {
  pushUndo(); const it = ES.newItem(type, x, y, placeRot), d = ES.getDef(type);
  if (d.pre !== undefined) it.t[0] = autoName(d);
  doc.items.push(it); touch(); return it;
}
function addWire(type, a, b) { if (a[0] === b[0] && a[1] === b[1]) return; const w = ES.newItem(type, a[0], a[1]); w.n[10] = b[0]; w.n[11] = b[1]; doc.items.push(w); }
// konec vodiče na jiném vodiči = odbočka: vloží spojovací tečku (uzel)
function autoNode(x, y, seg) {
  if (doc.items.some(i => i.type === ES.NODE && i.n[8] === x && i.n[9] === y)) return;
  if (termAt(x, y)) return; // konec na svorce = spoj se svorkou, ne odbočka z vodiče, který přes ni prochází
  const host = doc.items.filter(i => ES.WIRE.has(i.type) && ES.onSeg(x, y, [i.n[8], i.n[9], i.n[10], i.n[11]]));
  if (!host.length) return;
  // souběh (vodič položený podél jiného) spojením není – odbočka musí být napříč
  if (seg && host.every(i => (i.n[10] - i.n[8]) * (seg[3] - seg[1]) === (i.n[11] - i.n[9]) * (seg[2] - seg[0]))) return;
  const nd = ES.newItem(ES.NODE, x, y); nd.n[10] = x; nd.n[11] = y; doc.items.push(nd);
}
// uzly, u kterých po smazání nezůstal žádný konec vodiče, jsou zbytečné
function pruneNodes() {
  const ends = new Set(); for (const i of doc.items) if (ES.WIRE.has(i.type)) { ends.add(i.n[8] + ',' + i.n[9]); ends.add(i.n[10] + ',' + i.n[11]); }
  doc.items = doc.items.filter(i => i.type !== ES.NODE || ends.has(i.n[8] + ',' + i.n[9]));
}
function moveItems(dx, dy) {
  for (const it of doc.items) if (sel.has(it.uid)) {
    const k = ES.getDef(it.type).kind; it.n[8] += dx; it.n[9] += dy;
    if (k === 'wire' || k === 'gfx' || k === 'text' || k === 'node') { it.n[10] += dx; it.n[11] += dy; }
  }
  ver++;
}
// Posun úseku vodiče: napojené vodiče, svorky a odbočky ho následují (gumička).
// Ukotvený konec se posouvá jen kolmo k úseku (úsek se natáhne/zkrátí), kolmé navazující
// vodiče se prodlouží/zkrátí, jinde se doplní pravoúhlé zalomení – bez překryvů.
function wireDragPlan() {
  const its = doc.items.filter(i => sel.has(i.uid));
  if (!its.length || !its.every(i => ES.WIRE.has(i.type) || i.type === ES.NODE) || !its.some(i => ES.WIRE.has(i.type))) return null;
  const key = (x, y) => x + ',' + y, selW = its.filter(i => ES.WIRE.has(i.type)), segOf = w => [w.n[8], w.n[9], w.n[10], w.n[11]];
  const dirOf = w => w.n[9] === w.n[11] && w.n[8] !== w.n[10] ? 'h' : w.n[8] === w.n[10] && w.n[9] !== w.n[11] ? 'v' : 'd';
  const other = doc.items.filter(i => ES.WIRE.has(i.type) && !sel.has(i.uid));
  const comps = doc.items.filter(i => !ES.WIRE.has(i.type) && i.type !== ES.NODE && !['gfx', 'text'].includes(ES.getDef(i.type).kind));
  const pts = new Map(); // klíč -> {x, y, dirs, type}
  const addP = (x, y, w) => { const k = key(x, y); if (!pts.has(k)) pts.set(k, { x, y, dirs: new Set(), type: w.type }); pts.get(k).dirs.add(dirOf(w)); };
  for (const w of selW) { addP(w.n[8], w.n[9], w); addP(w.n[10], w.n[11], w); }
  for (const w of selW) {
    for (const o of other) for (const e of [8, 10]) if (ES.onSeg(o.n[e], o.n[e + 1], segOf(w))) addP(o.n[e], o.n[e + 1], w);
  }
  for (const w of selW) for (const p of pts.values()) if (ES.onSeg(p.x, p.y, segOf(w))) p.dirs.add(dirOf(w));
  const ends = new Map();
  for (const o of other) for (const e of [8, 10]) if (pts.has(key(o.n[e], o.n[e + 1]))) { if (!ends.has(o)) ends.set(o, []); ends.get(o).push(e); }
  const carry = [...ends].filter(([, es]) => es.length === 2).map(([o]) => o);
  for (const [k, p] of pts) {
    const att = [...ends].filter(([o, es]) => es.length === 1 && key(o.n[es[0]], o.n[es[0] + 1]) === k);
    const through = other.some(o => ES.onSeg(p.x, p.y, segOf(o)));
    const term = comps.some(c => ES.termsOf(c).some(([tx, ty]) => tx === p.x && ty === p.y));
    p.adj = att.length === 1 && !through && !term ? { w: att[0][0], e: att[0][1][0] } : null;
    p.jog = !p.adj && (att.length > 0 || through || term);
    // podél jediného směru úseku se ukotvený bod nehýbe (kromě pokračování stejným směrem)
    const d = p.dirs.size === 1 ? [...p.dirs][0] : 'd';
    p.lock = (p.adj || p.jog) && d !== 'd' && !(p.adj && dirOf(p.adj.w) === d) ? d : null;
  }
  const orig = new Map(); for (const i of [...its, ...carry, ...[...pts.values()].filter(p => p.adj).map(p => p.adj.w)]) orig.set(i, i.n.slice());
  return { its, selW, carry, pts, orig, made: [], key };
}
function wireDragApply(P, dx, dy) {
  for (const [i, n] of P.orig) for (let j = 8; j < 12; j++) i.n[j] = n[j];
  if (P.made.length) { const m = new Set(P.made); doc.items = doc.items.filter(i => !m.has(i)); P.made = []; }
  const mk = (type, a, b) => { if (a[0] === b[0] && a[1] === b[1]) return; const w = ES.newItem(type, a[0], a[1]); w.n[10] = b[0]; w.n[11] = b[1]; doc.items.push(w); P.made.push(w); };
  if (dx || dy) {
    const tgt = new Map();
    for (const [k, p] of P.pts) tgt.set(k, [p.x + (p.lock === 'h' ? 0 : dx), p.y + (p.lock === 'v' ? 0 : dy)]);
    const moveEnd = (i, e, n) => { const t = tgt.get(P.key(n[e], n[e + 1])); if (t) { i.n[e] = t[0]; i.n[e + 1] = t[1]; } };
    for (const i of P.its) { const n = P.orig.get(i); if (ES.WIRE.has(i.type)) { moveEnd(i, 8, n); moveEnd(i, 10, n); } else { i.n[8] += dx; i.n[9] += dy; i.n[10] += dx; i.n[11] += dy; } }
    for (const i of P.carry) { const n = P.orig.get(i); moveEnd(i, 8, n); moveEnd(i, 10, n); }
    for (const [k, p] of P.pts) {
      const [tx, ty] = tgt.get(k); if (tx === p.x && ty === p.y) continue;
      if (p.adj) {
        const { w, e } = p.adj, q = P.orig.get(w), ox = q[18 - e], oy = q[19 - e];
        if (ox === p.x && oy !== p.y && tx !== p.x) { w.n[e] = p.x; w.n[e + 1] = ty; mk(w.type, [p.x, ty], [tx, ty]); }
        else if (oy === p.y && ox !== p.x && ty !== p.y) { w.n[e] = tx; w.n[e + 1] = p.y; mk(w.type, [tx, p.y], [tx, ty]); }
        else { w.n[e] = tx; w.n[e + 1] = ty; }
      } else if (p.jog) {
        const c = p.dirs.has('h') ? [tx, p.y] : [p.x, ty];
        mk(p.type, [p.x, p.y], c); mk(p.type, c, [tx, ty]);
      }
    }
  }
  ver++;
}
// Přesun zapojeného prvku: vodiče od jeho svorek po nejbližší svorku / odbočku se při puštění
// přepočítají (vedou volnou cestou, ostatní vodiče zůstanou beze změny).
function compMovePlan() {
  const moved = doc.items.filter(i => sel.has(i.uid) && !ES.WIRE.has(i.type) && i.type !== ES.NODE && (ES.getDef(i.type).terms || []).length);
  if (!moved.length) return null;
  const K = (x, y) => x + ',' + y, wires = doc.items.filter(i => ROUTED_W.has(i.type) && !sel.has(i.uid));
  const ends = new Map(); for (const w of wires) for (const e of [8, 10]) { const k = K(w.n[e], w.n[e + 1]); if (!ends.has(k)) ends.set(k, []); ends.get(k).push([w, e]); }
  const termK = new Map(); for (const it of doc.items) if (!ES.WIRE.has(it.type) && it.type !== ES.NODE) ES.termsOf(it).forEach((p, ti) => termK.set(K(p[0], p[1]), [it, ti]));
  const nodes = new Set(doc.items.filter(i => i.type === ES.NODE).map(i => K(i.n[8], i.n[9])));
  const inner = (x, y) => wires.some(w => ES.onSeg(x, y, [w.n[8], w.n[9], w.n[10], w.n[11]]));
  const used = new Set(), links = [];
  for (const it of moved) ES.termsOf(it).forEach((p, ti) => {
    for (const [w0, e0] of ends.get(K(p[0], p[1])) || []) {
      if (used.has(w0)) continue;
      const chain = [w0]; used.add(w0); let w = w0, cx = w0.n[18 - e0], cy = w0.n[19 - e0];
      for (let g = 0; g < 1000; g++) {
        const k = K(cx, cy), at = ends.get(k) || [];
        if (termK.has(k) || nodes.has(k) || at.length !== 2 || inner(cx, cy)) break;
        const nx = at.find(([ww]) => ww !== w); if (!nx || used.has(nx[0])) break;
        w = nx[0]; chain.push(w); used.add(w); cx = w.n[18 - nx[1]]; cy = w.n[19 - nx[1]];
      }
      const far = termK.get(K(cx, cy));
      links.push({ it, ti, chain, P: [cx, cy], far: far && sel.has(far[0].uid) ? far : null, type: w0.type });
    }
  });
  if (!links.length) return null;
  const rm = new Set(links.flatMap(l => l.chain)); doc.items = doc.items.filter(i => !rm.has(i));
  return { links };
}
function compLinkPts(P) { return P.links.map(l => ({ a: ES.termsOf(l.it)[l.ti], b: l.far ? ES.termsOf(l.far[0])[l.far[1]] : l.P, type: l.type })).filter(l => l.a[0] !== l.b[0] || l.a[1] !== l.b[1]); }
function compMoveEnd(P) {
  const links = compLinkPts(P), res = R.routeLinks(doc, links);
  pruneNodes(); for (const l of links) autoNode(l.b[0], l.b[1]);
  if (res.failed) hint('Přesunuto. ' + res.failed + '× nešlo vodič vést volnou cestou – zkontrolujte ho.');
}
function wireDragEnd(P) {
  const all = [...P.orig.keys(), ...P.made];
  const zero = new Set(all.filter(i => ES.WIRE.has(i.type) && i.n[8] === i.n[10] && i.n[9] === i.n[11]));
  if (zero.size) doc.items = doc.items.filter(i => !zero.has(i));
  pruneNodes();
  for (const w of P.made) if (!zero.has(w)) { autoNode(w.n[8], w.n[9]); autoNode(w.n[10], w.n[11]); }
}
// rámeček vybere každý prvek, kterého se dotkne byť jen malou částí
function bandHits(it, x0, y0, x1, y1) {
  const k = ES.getDef(it.type).kind, n = it.n;
  if (ES.WIRE.has(it.type) || (k === 'gfx' && ES.getDef(it.type).shape === 'line')) return segRect(n[8], n[9], n[10], n[11], x0, y0, x1, y1);
  const b = itemBox(it); return b[0] <= x1 && b[2] >= x0 && b[1] <= y1 && b[3] >= y0;
}
function segRect(ax, ay, bx, by, x0, y0, x1, y1) {
  const inR = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  if (inR(ax, ay) || inR(bx, by)) return true;
  if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) return false;
  if (ax === bx || ay === by) return true;
  const side = (x, y) => Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
  const s = [side(x0, y0), side(x1, y0), side(x0, y1), side(x1, y1)];
  return Math.min(...s) <= 0 && Math.max(...s) >= 0;
}
// celý vodič: úseky navazující konci, dokud nenarazí na svorku, tečku, odbočku nebo rozvětvení
function wireChain(w0) {
  const K = (x, y) => x + ',' + y, ws = doc.items.filter(i => ES.WIRE.has(i.type) && (i.type === 10106) === (w0.type === 10106));
  const ends = new Map(); for (const w of ws) for (const e of [8, 10]) { const k = K(w.n[e], w.n[e + 1]); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(w); }
  const stop = new Set(); for (const it of doc.items) { if (it.type === ES.NODE) stop.add(K(it.n[8], it.n[9])); else if (!ES.WIRE.has(it.type)) for (const [x, y] of ES.termsOf(it)) stop.add(K(x, y)); }
  const inner = (x, y) => ws.some(w => ES.onSeg(x, y, [w.n[8], w.n[9], w.n[10], w.n[11]]));
  const out = new Set([w0]);
  for (const e0 of [8, 10]) {
    let w = w0, x = w0.n[e0], y = w0.n[e0 + 1];
    for (let g = 0; g < 2000; g++) {
      const k = K(x, y), at = ends.get(k) || [];
      if (stop.has(k) || at.length !== 2 || inner(x, y)) break;
      const nx = at.find(v => v !== w); if (!nx || out.has(nx)) break;
      out.add(nx); w = nx; const far = nx.n[8] === x && nx.n[9] === y ? 10 : 8; x = nx.n[far]; y = nx.n[far + 1];
    }
  }
  return [...out];
}
function del() { if (!sel.size || sim) return; pushUndo(); doc.items = doc.items.filter(i => !sel.has(i.uid)); pruneNodes(); sel = new Set(); touch(); render(); }
function rotateSel() {
  if (sim) return;
  if (tool.kind === 'place') { placeRot = (placeRot + 1) & 3; render(); return; }
  const its = doc.items.filter(i => sel.has(i.uid)); if (!its.length) return;
  pushUndo();
  const b = bounds(its), cx = snap((b[0] + b[2]) / 2), cy = snap((b[1] + b[3]) / 2), single = its.length === 1;
  for (const it of its) {
    const k = ES.getDef(it.type).kind, n = it.n;
    const rp = (x, y) => single && k !== 'wire' && k !== 'gfx' ? [x, y] : [cx - (y - cy), cy + (x - cx)];
    const p = rp(n[8], n[9]);
    if (k === 'wire' || k === 'gfx') { const q = rp(n[10], n[11]); n[10] = q[0]; n[11] = q[1]; }
    else if (k === 'text' || k === 'node') { n[10] += p[0] - n[8]; n[11] += p[1] - n[9]; }
    else n[17] = (n[17] + 1) & 3;
    n[8] = p[0]; n[9] = p[1];
  }
  touch(); render();
}
function copy() { clip = doc.items.filter(i => sel.has(i.uid)).map(i => JSON.stringify(i)); }
function paste() {
  if (!clip.length || sim) return; pushUndo(); sel = new Set();
  const its = clip.map(s => ES.cloneItem(JSON.parse(s)));
  // Kopie tlačítka, cívky, stykače… dostane nové označení; kontakty ve vložené skupině
  // se přejmenují s ní, ostatní kontakty zůstanou svázané s původní cívkou.
  const exist = new Set(doc.items.map(i => ES.norm(i.t[0])).filter(Boolean)), ren = new Map(), taken = new Set();
  for (const it of its) {
    const d = ES.getDef(it.type), k = ES.norm(it.t[0]);
    if (!k || !isDriver(d) || !exist.has(k) || ren.has(k)) continue;
    const pre = (it.t[0].match(/^(.*?)\d*$/) || [, it.t[0]])[1] || d.pre || 'X', nn = nextFree(pre, taken);
    ren.set(k, nn); taken.add(ES.norm(nn));
  }
  for (const it of its) {
    const k = ES.norm(it.t[0]); if (ren.has(k)) it.t[0] = ren.get(k);
    it.n[8] += 6; it.n[9] += 6; const kd = ES.getDef(it.type).kind; if (kd === 'wire' || kd === 'gfx' || kd === 'text' || kd === 'node') { it.n[10] += 6; it.n[11] += 6; }
    doc.items.push(it); sel.add(it.uid);
  }
  clip = its.map(i => JSON.stringify(i));
  touch(); render();
}

// ------------------------------------------------------------ vlastnosti
// příkon spotřebiče / zásuvky a časy spínacích hodin (společné pro schéma i realitu)
function powerFields(d, it, f) {
  let h = '';
  if (d.click === 'clock') h += f('Zapnuto (s)', 't5', it.t[5], 'type="number" min="0.5" step="0.5"') + f('Vypnuto (s)', 't6', it.t[6], 'type="number" min="0.5" step="0.5"') + '<p>Spínací hodiny v simulaci běží ve zkráceném čase: opakovaně sepnou na dobu „zapnuto“ a rozepnou na dobu „vypnuto“.</p>';
  if (d.defaults && d.defaults[9] && d.kind !== 'motor3') {
    const sock = d.kind === 'socket' || d.kind === 'socket3';
    h += f(sock ? 'Spotřebič v zásuvce (W)' : 'Příkon (W)', 't9', it.t[9], 'type="number" min="1" step="1" placeholder="' + d.defaults[9] + '"');
    if (sock || d.kind === 'load3') h += '<p>V simulaci ' + (sock ? 'kliknutím na zásuvku spotřebič zapojíte / vytáhnete.' : 'kliknutím spotřebič zapnete / vypnete.') + '</p>';
  }
  return h;
}
// jmenovité hodnoty a popis obvodu u jističe, chrániče, vypínače a pojistky (schéma i realita → rozvaděč)
function ratingFields(it) {
  const k = ES.getDef(it.type).kind; if (!['breaker', 'rcd', 'fuse', 'mswitch'].includes(k)) return '';
  const o = ES.Dist.devInfo(it), sel = (name, list, cur) => '<select name="' + name + '">' + list.map(([v, t]) => '<option value="' + v + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>';
  const ins = list => list.map(v => [v, v + ' A']);
  let h = '';
  if (k === 'breaker') h += '<label>Jistič<span class="pair">' + sel('rch', [['B', 'B'], ['C', 'C'], ['D', 'D']], o.ch) + sel('rin', ins([2, 4, 6, 10, 13, 16, 20, 25, 32, 40, 50, 63]), o.In) + '</span></label>';
  if (k === 'rcd') h += '<label>Jmenovitý proud' + sel('rin', ins([25, 40, 63, 80, 100]), o.In) + '</label><label>IΔn' + sel('ridn', [[10, '10 mA'], [30, '30 mA'], [100, '100 mA'], [300, '300 mA']], o.idn) + '</label><label>Typ' + sel('rtyp', [['AC', 'AC'], ['A', 'A'], ['F', 'F'], ['B', 'B']], o.typ) + '</label>';
  if (k === 'mswitch') h += '<label>Jmenovitý proud' + sel('rin', ins([16, 20, 25, 32, 40, 63, 80, 100, 125]), o.In) + '</label>';
  if (k === 'fuse') h += '<label>Pojistková vložka' + sel('rin', ins([2, 4, 6, 10, 13, 16, 20, 25, 32, 35, 50, 63]), o.In) + '</label>';
  if (k === 'breaker' || k === 'fuse') h += '<label>Popis obvodu<input name="rpopis" value="' + esc(o.popis) + '" placeholder="např. Zásuvky – kuchyň"></label>';
  h += '<p>Hodnoty a popis se přenesou do záložky Rozvaděč (jednopólové schéma) a na štítky. ' + (k === 'breaker' ? 'Jističe se podle norem barevně neoznačují – charakteristika a jmenovitý proud (např. B16) jsou natištěné na přístroji (ČSN EN 60898-1).' : k === 'fuse' ? 'Pojistkové vložky D / D0 mají barevný terčík podle jmenovitého proudu (ČSN EN 60269-3).' : '') + '</p>';
  return h;
}
function applyRating(it, v) {
  if (v.rin === undefined && v.rpopis === undefined) return;
  const P = ES.Dist.props(it), k = ES.getDef(it.type).kind;
  if (k === 'breaker' && v.rin !== undefined) P.r = (v.rch || 'B') + v.rin; else if (v.rin !== undefined) P.In = v.rin;
  if (v.ridn !== undefined) P.idn = v.ridn;
  if (v.rtyp !== undefined) P.typ = v.rtyp;
  if (v.rpopis !== undefined) P.p = v.rpopis.replace(/[#*$]/g, '').trim();
  ES.Dist.setProps(it, P);
}
async function editProps(it) {
  const d = ES.getDef(it.type), n = it.n; let h = '<h2>' + esc(d.name) + '</h2>';
  const f = (label, name, val, attr) => '<label>' + label + '<input name="' + name + '" value="' + esc(val) + '" ' + (attr || '') + '></label>';
  if (d.kind === 'wire') h += '<label>Typ vodiče<select name="wtype">' + [[4000, 'Fázový / obecný'], [4009, 'Nulový (N)'], [4010, 'Ochranný (PE)'], [10106, 'Spojnice GRAFCET']].map(o => '<option value="' + o[0] + '"' + (o[0] === it.type ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>';
  else if (d.kind === 'text') { h += '<label>Text<input name="extra" value="' + esc(it.extra) + '" autofocus></label>' + f('Velikost', 'size', Math.max(2, Math.abs(n[11] - n[9]) || 4), 'type="number" min="2" max="60" step="1"'); }
  else if (d.kind === 'gfx') h += f('Barva', 'color', '#' + [n[16] & 255, (n[16] >> 8) & 255, (n[16] >> 16) & 255].map(v => v.toString(16).padStart(2, '0')).join(''), 'type="color"') + f('Tloušťka', 'lw', n[18] || 0, 'type="number" min="0" max="8"');
  else if (d.kind === 'node' || d.kind === 'unknown') h += '<p>Tento prvek nemá upravitelné vlastnosti.</p>';
  else if (d.kind === 'el') {
    if (d.pre) h += f('Označení', 't0', it.t[0], 'autofocus');
    for (const [i, label, def] of d.params || []) {
      if (def === 'sketch') h += '<label>Ukázka<select id="skx"><option value="">Vložit ukázkový program…</option>' + Object.entries(ES.Elec.SKETCHES).map(([k, v]) => '<option value="' + k + '">' + esc(v[0]) + '</option>').join('') + '</select></label><textarea name="sketch" class="code" spellcheck="false" autocapitalize="off" autocorrect="off">' + esc(ES.Elec.sketchOf(it)) + '</textarea>' +
        '<p>Zjednodušený jazyk Arduino: <b>setup()</b>, <b>loop()</b>, pinMode, digitalWrite / digitalRead, analogRead / analogWrite (PWM), delay, millis, map, Serial.print / println, proměnné, pole, if / for / while a vlastní funkce. Výstup sériové linky se v simulaci zobrazí pod deskou. Pin výstupu dá 5 V přes asi 25 Ω – LED vždy přes rezistor!</p>';
      else if (def === 'led') h += '<label>' + label + '<select name="t4">' + ES.Elec.LEDC.map((c, k) => '<option value="' + k + '"' + ((parseInt(it.t[4]) || 0) === k ? ' selected' : '') + '>' + c[0] + ' (≈ ' + String(c[2]).replace('.', ',') + ' V)</option>').join('') + '</select></label>';
      else if (def === 'seg') h += '<label>' + label + '<select name="t4"><option value="0"' + (it.t[4] !== '1' ? ' selected' : '') + '>společná katoda (COM na GND)</option><option value="1"' + (it.t[4] === '1' ? ' selected' : '') + '>společná anoda (COM na +)</option></select></label>';
      else h += f(label, 'p' + i, it.t[i], 'placeholder="' + esc(def) + '"');
    }
    if (d.params && d.params.some(p => !['sketch', 'led', 'seg'].includes(p[2]))) h += '<p>Hodnoty lze psát s předponami: 4k7, 100n, 2,2M, 470u. Prázdné pole = výchozí hodnota.</p>';
    const pb = ES.PCB.base(it);
    if (pb && pb.lay !== 'board') { const o = (doc.pcb && doc.pcb.fp[it.uid]) || {}; h += '<label>Rozteč vývodů DPS (mm)<input name="pcbp" type="number" step="0.01" min="0.5" max="80" value="' + (o.p || '') + '" placeholder="' + pb.p + '"></label><p>Pouzdro na desce: ' + esc(pb.pkg) + '. Rozteč změříte posuvkou na skutečné součástce; prázdné pole = výchozí ' + String(pb.p).replace('.', ',') + ' mm.</p>'; }
    h += '<p>' + esc(d.norm || '') + '</p>';
  }
  else {
    if (d.kind !== 'trans') h += f(d.kind === 'stage' ? 'Číslo kroku' : 'Označení', 't0', it.t[0], 'autofocus');
    if (d.kind === 'contact' || d.kind === 'contactor') h += '<p>Kontakt se ovládá cívkou (relé, časovačem, tlačítkem) se stejným označením.</p>';
    if (d.sub === 'ton' || d.sub === 'toff' || d.sub === 'stair' || d.click === 'pir') h += f(d.sub === 'stair' || d.click === 'pir' ? 'Doba svitu (s)' : 'Čas (s)', 't5', it.t[5], 'type="number" min="0" step="0.1"');
    h += powerFields(d, it, f) + ratingFields(it);
    if (d.kind === 'hsw' || d.home) h += '<p>' + esc(d.norm || '') + '</p>';
    if (d.tariff) h += '<p>Moderní (chytrý) elektroměr s měřením ve dvou tarifech: <b>VT</b> – vysoký (denní) a <b>NT</b> – nízký tarif (noční proud). Tarif přepíná distributor signálem HDO; výstupní relé R1–R2 je v NT sepnuté a ovládá cívku instalačního stykače spotřebičů na NT (bojler, akumulační kamna). Elektroměry: ČSN EN IEC 62052-11, ČSN EN IEC 62053-21, ČSN EN 50470-3 (MID); tarifní řízení: ČSN EN 62054-11 / -21. V simulaci klik = signál HDO.</p>';
    if (d.kind === 'mstarter' || d.kind === 'thermal') h += f('Nastavení Iᵣ (A)', 't8', it.t[8], 'type="number" min="0" step="0.1" placeholder="jen ruční vybavení"') + '<p>Proud, na který je nastavená tepelná spoušť (obvykle jmenovitý proud motoru). Při 6× Iᵣ vybaví asi za 15 s.</p>';
    if (d.kind === 'motor3' || d.kind === 'motorYD' || d.kind === 'motor1') h += f('Výkon motoru (kW)', 't9', it.t[9], 'type="number" min="0.1" step="0.1" placeholder="' + (d.kind === 'motor1' ? '0,75' : d.kind === 'motorYD' ? '7,5' : '4') + '"');
    if (d.kind === 'trafo') h += f('Primární napětí (V)', 't6', it.t[6] || '230', 'type="number" min="1"') + f('Sekundární napětí (V)', 't7', it.t[7] || '24', 'type="number" min="1"');
    if (d.sub === 'lamp' || d.sub === 'blink') h += '<label>Barva<select name="t4">' + ES.LAMP_NAME.map((c, i) => '<option value="' + i + '"' + ((parseInt(it.t[4]) || 0) === i ? ' selected' : '') + '>' + c + '</option>').join('') + '</select></label>';
    if (d.kind === 'trans') h += '<label>Podmínka<input name="extra" value="' + esc(it.extra) + '" autofocus></label><p>Název tlačítka / čidla, čas od aktivace kroku (např. <b>5S</b>), spojky <b>*</b> (a), <b>+</b> (nebo), <b>/</b> (negace). Prázdné = vždy splněno.</p>';
    if (d.kind === 'action') h += '<label>Druh akce<select name="t6">' + [['0', 'po dobu kroku'], ['1', 'Set (zapnout a držet)'], ['2', 'Reset (vypnout)']].map(o => '<option value="' + o[0] + '"' + ((it.t[6] || '0').trim() === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>';
    const nt = d.kind === 'supply' ? 0 : (d.terms || []).filter((_, i) => d.labels[i] !== undefined).length;
    if (nt) { h += '<p style="margin:10px 0 0">Popisy svorek</p><div class="terms">'; for (let i = 0; i < nt; i++) h += '<input name="term' + i + '" value="' + esc(it.t[2 + i]) + '">'; h += '</div>'; }
  }
  const answer = ask(h, [['no', 'Zrušit'], ['ok', 'OK']]);
  const skx = form.querySelector('#skx'), ta = form.querySelector('textarea.code');
  if (skx && ta) skx.onchange = () => { if (skx.value) ta.value = ES.Elec.SKETCHES[skx.value][1]; skx.value = ''; };
  if (ta) ta.onkeydown = e => { if (e.key === 'Tab') { e.preventDefault(); const a = ta.selectionStart; ta.setRangeText('  ', a, ta.selectionEnd, 'end'); } };
  if ((await answer) !== 'ok') return;
  const v = Object.fromEntries(new FormData(form)); pushUndo();
  if (v.sketch !== undefined) ES.Elec.setSketch(it, v.sketch);
  if (v.pcbp !== undefined) { if (!doc.pcb) doc.pcb = ES.PCB.empty('m'); const o = Object.assign({}, doc.pcb.fp[it.uid]); const pv = parseFloat(String(v.pcbp).replace(',', '.')); if (pv > 0) o.p = pv; else delete o.p; if (Object.keys(o).length) doc.pcb.fp[it.uid] = o; else delete doc.pcb.fp[it.uid]; }
  for (const k in v) if (/^p\d$/.test(k)) it.t[+k.slice(1)] = String(v[k]).replace(/[#*$]/g, '').replace('µ', 'u').trim();
  if (v.wtype) it.type = +v.wtype;
  if (v.t0 !== undefined) it.t[0] = v.t0.replace(/[#*]/g, '');
  if (v.extra !== undefined) it.extra = v.extra.replace(/[#$]/g, '').replace(/\*(\d+)\*(\d+)/g, '·$1·$2');
  if (v.size) { n[10] = n[8] + 6; n[11] = n[9] + (+v.size || 4); }
  if (v.t5 !== undefined) it.t[5] = String(Math.max(0, parseFloat(v.t5) || 0));
  for (const k of ['t6', 't7', 't8', 't9']) if (v[k] !== undefined) it.t[+k.slice(1)] = v[k] === '' ? '' : String(Math.max(0, parseFloat(String(v[k]).replace(',', '.')) || 0));
  if (v.t4 !== undefined) it.t[4] = v.t4; applyRating(it, v);
  if (v.t6 !== undefined) it.t[6] = v.t6;
  if (v.color) { const c = parseInt(v.color.slice(1), 16); n[16] = ((c >> 16) & 255) | (c & 0xff00) | ((c & 255) << 16); n[18] = +v.lw || 0; }
  for (const k in v) if (k.startsWith('term')) it.t[2 + +k.slice(4)] = v[k].replace(/[#*]/g, '');
  touch(); render();
}

// ------------------------------------------------------------ myš
// ---- automatické vodiče: vyber dva body, všechny vodiče se přetrasují bez překryvů
let autoRoute = (() => { try { const v = localStorage.getItem('es.autoroute'); if (v !== null) return v === '1'; } catch (e) {} return !!(window.matchMedia && matchMedia('(pointer: coarse)').matches); })();
let cand = null;
const autoOn = t => autoRoute && t.kind === 'wire' && t.type !== 10106;
const ROUTED_W = new Set([4000, 4009, 4010]);
function pickPoint(rx, ry) {
  const rad = Math.max(2.4, (T && T.id !== null ? 24 : 14) / view.s); let best = null;
  for (const it of doc.items) for (const [x, y] of ES.termsOf(it)) { const d = Math.hypot(x - rx, y - ry); if (d < rad && (!best || d < best.d)) best = { p: [x, y], d, term: true }; }
  if (best) return best; // svorka v dosahu má vždy přednost (prstem se nepřipojí omylem k cizímu vodiči)
  for (const it of doc.items) {
    if (!ROUTED_W.has(it.type)) continue;
    const [x1, y1, x2, y2] = [it.n[8], it.n[9], it.n[10], it.n[11]]; let q;
    if (x1 === x2) q = [x1, Math.min(Math.max(snap(ry), Math.min(y1, y2)), Math.max(y1, y2))];
    else if (y1 === y2) q = [Math.min(Math.max(snap(rx), Math.min(x1, x2)), Math.max(x1, x2)), y1];
    else q = Math.hypot(x1 - rx, y1 - ry) < Math.hypot(x2 - rx, y2 - ry) ? [x1, y1] : [x2, y2];
    const d = Math.hypot(q[0] - rx, q[1] - ry) + 0.5;
    if (d < rad && (!best || d < best.d)) best = { p: q, d, term: false };
  }
  return best;
}
function connectPick(c) {
  if (!c) { if (tool.a) { tool.a = null; render(); hint('Začátek zrušen. ' + HINTS.connect); } else hint('Tady není svorka ani vodič – klepněte přesně na svorku.'); return; }
  if (!tool.a) { tool.a = c; hint('Začátek: ' + c.p[0] + ', ' + c.p[1] + ' – teď klepněte na druhý bod.'); render(); return; }
  if (tool.a.p[0] === c.p[0] && tool.a.p[1] === c.p[1]) { tool.a = null; hint(HINTS.connect); render(); return; }
  pushUndo(); const t0 = Date.now();
  const res = R.rerouteSchema(doc, [[tool.a.p, c.p, tool.type]]); tool.a = null; touch(); render();
  hint('Propojeno. Přepočítáno ' + res.wires + ' úseků vodičů za ' + (Date.now() - t0) + ' ms' + (res.failed ? ', ' + res.failed + '× nešlo vést bez překryvu' : ' bez překryvů') + (res.conflicts ? ', ' + res.conflicts + ' svorek leží přímo na sobě' : '') + '.');
}
function setAutoRoute(v) {
  autoRoute = v; try { localStorage.setItem('es.autoroute', v ? '1' : '0'); } catch (e) {}
  $('#autort').classList.toggle('on', v); if (tool.kind === 'wire') { tool.a = null; tool.start = null; setTool(tool); }
}
function setTool(t) {
  tool = t; if (t.kind !== 'place') placeRot = 0;
  if (t.kind !== 'select') { lastTool = { kind: t.kind, type: t.type }; drawLastBtns(); }
  markTools();
  cv.style.cursor = t.kind === 'select' ? 'default' : 'crosshair';
  cand = null; hint(autoOn(t) ? HINTS.connect : HINTS[t.kind]); render();
}
cv.addEventListener('mousedown', e => {
  if (mode === 'real') return rDown(e);
  if (mode === 'pcb') return pDown(e);
  if (mode === 'dist') return dDown(e);
  const [rx, ry] = toWorld(e), x = snap(rx), y = snap(ry);
  mouse.rx = rx; mouse.ry = ry; mouse.x = x; mouse.y = y;
  if (e.button === 1 || spaceDown) { drag = { kind: 'pan', cx: e.clientX, cy: e.clientY }; cv.style.cursor = 'grabbing'; return; }
  if (e.button !== 0) return;
  if (sim) { const it = simTarget(rx, ry); if (it && ES.simPress(sim, it, true, e.shiftKey, partOf(it, rx, ry))) { pressed = it; simTick(0); } return; }
  if (tool.kind === 'place') { place(tool.type, x, y); render(); return; }
  if (autoOn(tool)) { cand = pickPoint(rx, ry); drag = { kind: 'conn' }; render(); return; }
  if (tool.kind === 'wire') {
    if (!tool.start) { tool.start = [x, y]; render(); return; }
    if (tool.start[0] === x && tool.start[1] === y) { tool.start = null; render(); return; }
    pushUndo(); const pts = route(tool.start, [x, y], tool.flip || e.shiftKey);
    const end = connectsAt(x, y), onTerm = termAt(x, y);
    for (let i = 1; i < pts.length; i++) addWire(tool.type, pts[i - 1], pts[i]);
    if (tool.type !== 10106) { const s0 = [...pts[0], ...pts[1]], s1 = [...pts[pts.length - 2], ...pts[pts.length - 1]]; autoNode(pts[0][0], pts[0][1], s0); autoNode(x, y, s1); }
    // vodič vždy spojuje jen dva body: na svorce nebo na vodiči končí, další spoj se začne novým klikem
    tool.start = end ? null : [x, y]; touch(); render();
    if (onTerm) hint('Spojeno – vodič vede jen mezi těmito dvěma body (svorkami, přes které prochází, se nespojí). Další spoj začněte klikem na svorku.');
    return;
  }
  if (tool.kind === 'gfx') { drag = { kind: 'gfx', x0: x, y0: y }; return; }
  if (tool.kind === 'text') {
    ask('<h2>Text</h2><label>Text<input name="extra" autofocus></label><label>Velikost<input name="size" type="number" value="4" min="2" max="60"></label>', [['no', 'Zrušit'], ['ok', 'Vložit']]).then(r => {
      const v = Object.fromEntries(new FormData(form)); if (r !== 'ok' || !v.extra) return;
      pushUndo(); const it = ES.newItem(8, x, y); it.extra = v.extra.replace(/[#$*]/g, ''); it.n[10] = x + 6; it.n[11] = y + (+v.size || 4); doc.items.push(it); touch(); setTool({ kind: 'select' });
    }); return;
  }
  const it = hit(rx, ry);
  if (it) {
    // vodič: klik označí celý vodič (všechny úseky od svorky / odbočky po svorku / odbočku),
    // další klik na už označený vodič vybere jen tento úsek (pro posun úseku)
    const isW = ES.WIRE.has(it.type), grp = isW ? wireChain(it) : [it];
    let toggle = null;
    if (e.shiftKey) { const on = grp.every(i => sel.has(i.uid)); for (const i of grp) on ? sel.delete(i.uid) : sel.add(i.uid); }
    else if (!sel.has(it.uid)) sel = new Set(grp.map(i => i.uid));
    else if (isW) toggle = it;
    drag = { kind: 'move', lx: x, ly: y, x0: x, y0: y, moved: false, plan: null, toggle };
  } else { if (!e.shiftKey) sel = new Set(); drag = { kind: 'band', x0: rx, y0: ry, add: e.shiftKey }; }
  render();
});
window.addEventListener('mousemove', e => {
  if (mode === 'real') return rMove(e);
  if (mode === 'pcb') return pMove(e);
  if (mode === 'dist') return dMove(e);
  const [rx, ry] = toWorld(e); mouse.rx = rx; mouse.ry = ry; mouse.x = snap(rx); mouse.y = snap(ry); mouse.in = e.target === cv;
  if (drag) {
    if (drag.kind === 'pan') { view.ox += e.clientX - drag.cx; view.oy += e.clientY - drag.cy; drag.cx = e.clientX; drag.cy = e.clientY; }
    else if (drag.kind === 'move') {
      const dx = mouse.x - drag.lx, dy = mouse.y - drag.ly;
      if (dx || dy) {
        if (!drag.moved) { pushUndo(); drag.moved = true; drag.plan = wireDragPlan(); if (!drag.plan) drag.cplan = compMovePlan(); }
        if (drag.plan) wireDragApply(drag.plan, mouse.x - drag.x0, mouse.y - drag.y0); else moveItems(dx, dy);
        drag.lx = mouse.x; drag.ly = mouse.y;
      }
    }
  }
  if (tool.kind === 'wire') tool.flip = e.shiftKey;
  if (!sim && autoOn(tool)) { const c = pickPoint(rx, ry); if ((c && c.p + '') !== (cand && cand.p + '')) cand = c; if (!drag) render(); }
  if (!sim && !drag && tool.kind === 'select' && e.target === cv) {
    const pass = pcache.pts.find(([x, y]) => Math.hypot(x - rx, y - ry) < Math.max(2, 8 / view.s));
    if (pass) { if (!passHover) { passHover = true; hover = null; hint('Vodič přes tuto svorku jen prochází – NENÍ s ní spojený. Vodič spojuje vždy jen své dva konce; pro spojení ukončete vodič na svorce.'); } }
    else { const h = hit(rx, ry); if (h !== hover || passHover) { passHover = false; hover = h; hint((h && linkHint(h)) || HINTS.select); } }
  }
  if (!sim || drag) render();
  if (sim && !drag) { hover = hit(rx, ry); const pt = simTarget(rx, ry); cv.style.cursor = pt && pressable(ES.getDef(pt.type)) ? 'pointer' : 'default'; }
});
window.addEventListener('mouseup', e => {
  if (mode === 'real') return rUp(e);
  if (mode === 'pcb') return pUp(e);
  if (mode === 'dist') return dUp(e);
  { const [rx, ry] = toWorld(e); mouse.rx = rx; mouse.ry = ry; mouse.x = snap(rx); mouse.y = snap(ry); }
  if (pressed && sim) { ES.simPress(sim, pressed, false, e.shiftKey); pressed = null; }
  if (!drag) return;
  const d = drag; drag = null;
  if (d.kind === 'pan') cv.style.cursor = tool.kind === 'select' ? 'default' : 'crosshair';
  if (d.kind === 'conn') { const [rx, ry] = toWorld(e); cand = pickPoint(rx, ry); connectPick(cand); return; }
  if (d.kind === 'move' && d.moved) { if (d.plan) wireDragEnd(d.plan); if (d.cplan) compMoveEnd(d.cplan); touch(); }
  if (d.kind === 'move' && !d.moved && d.toggle) { // klik na označený vodič: celý vodič ⇄ jen úsek
    const grp = wireChain(d.toggle);
    if (grp.length > 1 && sel.size > 1) { sel = new Set([d.toggle.uid]); hint('Vybrán jen tento úsek vodiče – tažením ho posunete, napojené vodiče ho následují. Další klik = celý vodič.'); }
    else { sel = new Set(grp.map(i => i.uid)); hint('Vybrán celý vodič (' + grp.length + ' úseků) – ⌫ smaže celý vodič. Další klik = jen tento úsek.'); }
  }
  if (d.kind === 'band') {
    const x0 = Math.min(d.x0, mouse.rx), y0 = Math.min(d.y0, mouse.ry), x1 = Math.max(d.x0, mouse.rx), y1 = Math.max(d.y0, mouse.ry);
    if (x1 - x0 > 0.5 || y1 - y0 > 0.5) for (const it of doc.items) { if (bandHits(it, x0, y0, x1, y1)) { if (ES.WIRE.has(it.type)) for (const w of wireChain(it)) sel.add(w.uid); else sel.add(it.uid); } }
  }
  if (d.kind === 'gfx' && (d.x0 !== mouse.x || d.y0 !== mouse.y)) { pushUndo(); const g = ES.newItem(tool.type, d.x0, d.y0); g.n[10] = mouse.x; g.n[11] = mouse.y; doc.items.push(g); touch(); }
  render();
});
cv.addEventListener('dblclick', e => {
  if (sim) return;
  if (mode === 'real') return rDbl(e);
  if (mode === 'pcb') return pDbl(e);
  if (mode === 'dist') return dDbl(e);
  if (tool.kind === 'wire') { tool.start = null; if (autoOn(tool)) return; render(); return; }
  if (tool.kind !== 'select') return;
  const [rx, ry] = toWorld(e), it = hit(rx, ry); if (it) { sel = new Set([it.uid]); render(); editProps(it); }
});
cv.addEventListener('contextmenu', e => { e.preventDefault(); if (sim) return; if (mode === 'real') { rdraft = null; rSetTool({ kind: 'select' }); return; } if (mode === 'pcb') { pdraft = null; pSetTool('select'); return; } if (mode === 'dist') return; if (tool.kind === 'wire' && (tool.start || tool.a)) { tool.start = null; tool.a = null; render(); } else setTool({ kind: 'select' }); });
cv.addEventListener('mouseleave', () => { mouse.in = false; if (!sim) render(); });
cv.addEventListener('wheel', e => {
  e.preventDefault(); const r = cv.getBoundingClientRect();
  const V = curView();
  if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.012), e.clientX - r.left, e.clientY - r.top);
  else { V.ox -= e.deltaX; V.oy -= e.deltaY; render(); }
}, { passive: false });
cv.addEventListener('gesturestart', e => { e.preventDefault(); if (T.pinch) return; const V = curView(); V._gs = V.s; });
cv.addEventListener('gesturechange', e => { e.preventDefault(); if (T.pinch) return; const V = curView(), r = cv.getBoundingClientRect(); zoomAt((V._gs * e.scale) / V.s, e.clientX - r.left, e.clientY - r.top); });

// ------------------------------------------------------------ dotyk (iPad)
// Jeden prst = myš (klepnutí, tažení), dvojí klepnutí = vlastnosti, dlouhý stisk = zrušit nástroj,
// dva prsty = posun a přiblížení.
var T = { id: null, sent: false, x0: 0, y0: 0, x: 0, y: 0, timer: 0, lp: 0, pinch: null, lastTap: 0, lx: 0, ly: 0, cancel: false };
function synth(type, x, y, target) {
  (target || cv).dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'mouseup' ? 0 : 1, bubbles: true, cancelable: true, view: window }));
}
function tDown() { if (T.sent || T.id === null) return; T.sent = true; clearTimeout(T.timer); synth('mousedown', T.x0, T.y0); if (T.x !== T.x0 || T.y !== T.y0) synth('mousemove', T.x, T.y); }
function pinchInfo(tl) { const a = tl[0], b = tl[1]; return { cx: (a.clientX + b.clientX) / 2, cy: (a.clientY + b.clientY) / 2, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1 }; }
cv.addEventListener('touchstart', e => {
  e.preventDefault();
  if (e.touches.length >= 2) {
    clearTimeout(T.timer); clearTimeout(T.lp);
    if (T.sent) synth('mouseup', T.x, T.y, window);
    T.id = null; T.sent = false; T.cancel = true; T.pinch = pinchInfo(e.touches); return;
  }
  const t = e.changedTouches[0];
  Object.assign(T, { id: t.identifier, sent: false, cancel: false, x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY });
  synth('mousemove', t.clientX, t.clientY); render();
  T.timer = setTimeout(tDown, 90);
  T.lp = setTimeout(() => {
    if (T.id === null || Math.hypot(T.x - T.x0, T.y - T.y0) > 10) return;
    if (!sim && (mode === 'real' ? (rdraft || rtool.kind === 'wire') : mode === 'pcb' ? !!pdraft : autoOn(tool))) return; // při míření nerušit
    tDown(); synth('mouseup', T.x, T.y, window); T.id = null; T.cancel = true;
    cv.dispatchEvent(new MouseEvent('contextmenu', { clientX: T.x, clientY: T.y, bubbles: true, cancelable: true }));
  }, 600);
}, { passive: false });
cv.addEventListener('touchmove', e => {
  e.preventDefault();
  if (T.pinch && e.touches.length >= 2) {
    const n = pinchInfo(e.touches), V = curView(), r = cv.getBoundingClientRect();
    V.ox += n.cx - T.pinch.cx; V.oy += n.cy - T.pinch.cy; zoomAt(n.d / T.pinch.d, n.cx - r.left, n.cy - r.top); T.pinch = n; return;
  }
  const t = [...e.changedTouches].find(x => x.identifier === T.id); if (!t) return;
  T.x = t.clientX; T.y = t.clientY;
  if (Math.hypot(T.x - T.x0, T.y - T.y0) > 6) { clearTimeout(T.lp); tDown(); }
  if (T.sent) synth('mousemove', T.x, T.y, window);
  render();
}, { passive: false });
function tEnd(e) {
  e.preventDefault();
  if (T.pinch) { if (e.touches.length < 2) T.pinch = null; return; }
  const t = [...e.changedTouches].find(x => x.identifier === T.id); if (!t) return;
  clearTimeout(T.lp); T.x = t.clientX; T.y = t.clientY;
  if (T.cancel) { T.id = null; return; }
  tDown(); synth('mouseup', T.x, T.y, window); T.id = null; render();
  if (e.type === 'touchcancel') return;
  const now = Date.now(), tap = Math.hypot(T.x - T.x0, T.y - T.y0) < 10;
  if (tap) { if (now - T.lastTap < 380 && Math.hypot(T.x - T.lx, T.y - T.ly) < 24) { T.lastTap = 0; synth('dblclick', T.x, T.y); } else { T.lastTap = now; T.lx = T.x; T.ly = T.y; } }
  else T.lastTap = 0;
}
cv.addEventListener('touchend', tEnd, { passive: false });
cv.addEventListener('touchcancel', tEnd, { passive: false });


// ------------------------------------------------------------ klávesnice
window.addEventListener('keydown', e => {
  if (dlg.open) return;
  const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  // psaní do polí (kalkulačky): klávesy patří poli, editor reaguje jen na ⌘S/⌘O/⌘N/⌘R
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && !(mod && 'sonr'.includes(k))) return;
  if (mode === 'calc' && !(mod && 'sonr'.includes(k))) return;
  if (k === ' ') { spaceDown = true; e.preventDefault(); return; }
  if (mod && k === 'r') { e.preventDefault(); cmd('sim'); return; }
  if (mod && k === 's') { e.preventDefault(); cmd(e.shiftKey ? 'saveas' : 'save'); return; }
  if (mod && k === 'o') { e.preventDefault(); cmd('open'); return; }
  if (mod && k === 'n') { e.preventDefault(); cmd('new'); return; }
  if (mod && (k === '=' || k === '+')) { e.preventDefault(); cmd('zoomin'); return; }
  if (mod && k === '-') { e.preventDefault(); cmd('zoomout'); return; }
  if (mod && k === '0') { e.preventDefault(); cmd('fit'); return; }
  if (k === 'q' && !mod && !e.altKey) { e.preventDefault(); toggleLast(); return; }
  // společné zkratky všech záložek
  if ((k === '?' || k === 'f1' || (mod && k === '/')) && !e.altKey) { e.preventDefault(); showKeys(); return; }
  if (mod && '12345'.includes(k) && k.length === 1) { e.preventDefault(); setTab(['schema', 'real', 'pcb', 'dist', 'calc'][+k - 1]); return; }
  if (mod && k === 'e') { e.preventDefault(); cmd('png'); return; }
  if (mod && k === 'p') { e.preventDefault(); cmd('print'); return; }
  if (k === 'f5') { e.preventDefault(); if (mode !== 'pcb' && mode !== 'dist') cmd('sim'); return; }
  if (!mod && !e.altKey) {
    if (k === 'escape' && sim && mode !== 'pcb' && mode !== 'dist') { e.preventDefault(); simToggle(); return; }
    if (k === 'i') { cmd('info'); return; }
    if (k === 'u' && mode === 'schema') { cmd('flow'); return; }
    if (k === 'f') { cmd('fit'); return; }
    if (k === '+' || k === '=') { cmd('zoomin'); return; }
    if (k === '-') { cmd('zoomout'); return; }
    if (k === '/') { e.preventDefault(); const q = document.querySelector(mode === 'real' ? '#rpalette .palsearch' : '#palette .palsearch'); if (q && mode !== 'pcb' && mode !== 'dist') { q.focus(); q.select(); } return; }
  }
  if (mode === 'real' && !(mod && 'zy'.includes(k))) { rKey(e, k, mod); return; }
  if (mode === 'pcb' && !(mod && 'zy'.includes(k))) { pKey(e, k, mod); return; }
  if (mode === 'dist' && !(mod && 'zy'.includes(k))) { dKey(e, k, mod); return; }
  if (k === 'escape') { if (sim) return; if (tool.kind === 'wire' && (tool.start || tool.a)) { tool.start = null; tool.a = null; render(); } else { sel = new Set(); setTool({ kind: 'select' }); } return; }
  if (sim) return;
  if (mod && k === 'z') { e.preventDefault(); cmd(e.shiftKey ? 'redo' : 'undo'); }
  else if (mod && k === 'y') { e.preventDefault(); cmd('redo'); }
  else if (mod && k === 'c') { e.preventDefault(); cmd('copy'); }
  else if (mod && k === 'x') { e.preventDefault(); cmd('cut'); }
  else if (mod && k === 'v') { e.preventDefault(); cmd('paste'); }
  else if (mod && k === 'a') { e.preventDefault(); cmd('selectall'); }
  else if (k === 'delete' || k === 'backspace') { e.preventDefault(); del(); }
  else if (k === 'r' && !mod) rotateSel();
  else if (k === 'w' && !mod) setTool({ kind: 'wire', type: 4000 });
  else if (k === 'n' && !mod) setTool({ kind: 'wire', type: 4009 });
  else if (k === 'e' && !mod) setTool({ kind: 'wire', type: 4010 });
  else if (k === 'v' && !mod) { setTool({ kind: 'select' }); }
  else if (k === 't' && !mod) setTool({ kind: 'text', type: 8 });
  else if (k === 'a' && !mod) cmd('autoroute');
  else if (k === 'p' && !mod && e.shiftKey === false) cmd('reroute');
  else if (mod && k === 'd') { e.preventDefault(); if (sel.size) { copy(); paste(); } }
  else if (k === 'enter' && !mod) { const its = doc.items.filter(i => sel.has(i.uid)); if (its.length === 1) { e.preventDefault(); editProps(its[0]); } }
  else if (k.startsWith('arrow') && sel.size) { e.preventDefault(); pushUndo(); const cp = compMovePlan(); { const st = e.shiftKey ? 5 * G : G; moveItems(k === 'arrowleft' ? -st : k === 'arrowright' ? st : 0, k === 'arrowup' ? -st : k === 'arrowdown' ? st : 0); } if (cp) compMoveEnd(cp); touch(); render(); }
});
window.addEventListener('keyup', e => { if (e.key === ' ') spaceDown = false; });

// ------------------------------------------------------------ simulace
// levá / pravá kolébka dvojitého spínače podle místa kliknutí
function partOf(it, x, y) { const [lx, ly] = ES.rot(x - it.n[8], y - it.n[9], (4 - (it.n[17] & 3)) & 3); if (ES.getDef(it.type).sub === 'rf') return Math.max(0, Math.min(3, Math.floor((lx - 0.4) / 4.5))); if (ES.getDef(it.type).kind === 'el') return ly < 6 ? 0 : 1; return lx < 3 ? 0 : 1; }
// měření: napětí na prvku / potenciál vodiče pod kurzorem
function probe(hv) {
  if (mode === 'real' && hv === undefined) return rProbe();
  const hover = hv || hover_();
  if (!sim || !hover) return '';
  const c = sim.byUid.get(hover.uid), n = hover.n, V = v => Math.round(Math.hypot(v[0], v[1])) + ' V';
  if (ES.WIRE.has(hover.type)) {
    const net = sim.nets.ofKey.get(n[8] + ',' + n[9]); if (net === undefined) return '';
    if (sim.elec && !sim.netPot[net]) { const ev = ES.Elec.netV(sim, net); if (ev !== null && ev !== undefined) return 'Vodič: ' + ES.Elec.fmt(ev, 'V') + ' proti zemi (0 V)'; }
    const p = sim.netPot[net], names = ES.potNames(p), v = ES.netVoltage(sim, net);
    return 'Vodič: ' + (names.length ? names.join('+') + ', ' : '') + (v ? V(v) + ' proti zemi' + (names.length ? '' : ' (přes zátěž)') : 'bez napětí');
  }
  if (!c) return '';
  if (c.d.kind === 'el') return ES.Elec.probe(sim, hover);
  const nm = (hover.t[0] || c.d.name) + ': ';
  const M = sim.meas[hover.uid] || {}, A = x => (x || 0).toLocaleString('cs-CZ', { maximumFractionDigits: x < 1 ? 3 : 2 }) + ' A';
  if (c.d.kind === 'load' && c.d.sub === 'stair') return nm + 'schodišťový automat: ' + (M.left > 0 ? 'svítí ještě ' + Math.ceil(M.left) + ' s' : 'v klidu') + ' (nastaveno ' + ES.secondsOf(hover) + ' s)';
  if (c.d.kind === 'load' && c.d.sub === 'pulse') return nm + 'impulsní relé: ' + (sim.pulse[c.key] ? 'sepnuto' : 'rozepnuto') + ' (přepne při každém stisku tlačítka)';
  if (c.d.kind === 'load') return nm + Math.round(sim.volt[hover.uid] || 0) + ' V (jmenovité ' + M.Un + ' V), ' + A(M.I) + (sim.on[hover.uid] ? ' – pod napětím' : (sim.volt[hover.uid] > 5 ? ' – napětí nestačí' : ''));
  if (c.d.kind === 'meter') return nm + (c.d.sub === 'V' ? 'voltmetr ukazuje ' + V([M.V || 0, 0]) : 'ampérmetr ukazuje ' + A(M.I));
  if (c.d.kind === 'mstarter' || c.d.kind === 'thermal') return nm + 'proud ' + A(M.I) + (M.Ir ? ', nastavení Iᵣ ' + M.Ir + ' A, zahřátí spouště ' + Math.round(Math.min(1, M.heat) * 100) + ' %' : ' (bez nastavení – vybavuje se jen ručně)');
  if (c.d.kind === 'rcd') return nm + 'unikající proud ' + Math.round((M.res || 0) * 1000) + ' mA (vybaví nad 30 mA), proud ' + A(M.I) + '. Klik na zapnutý chránič = tlačítko TEST.';
  if (c.d.kind === 'socket') return nm + 'zásuvka: L–N ' + Math.round(M.U || 0) + ' V' + (M.U > 5 && !M.Lok ? ' (fáze na N dutince!)' : '') + ', ochranný kolík ' + (M.pe ? 'připojen ✓' : 'NEPŘIPOJEN ✗') + (sim.plug[hover.uid] ? ', spotřebič ' + M.P + ' W, ' + A(M.I) : ', volná (kliknutím zapojíte spotřebič)');
  if (c.d.kind === 'socket3' || c.d.kind === 'load3') return nm + (c.d.kind === 'socket3' ? 'zásuvka 400 V: ' : 'spotřebič 3f: ') + 'L1–L2 ' + Math.round(M.Ull ? M.Ull[0] : 0) + ' V, L2–L3 ' + Math.round(M.Ull ? M.Ull[1] : 0) + ' V, L3–L1 ' + Math.round(M.Ull ? M.Ull[2] : 0) + ' V, sled fází ' + (M.rot === 'R' ? 'pravotočivý ✓' : M.rot === 'L' ? 'LEVOTOČIVÝ ✗ (prohoďte dvě fáze)' : 'nelze určit') + ', N ' + (M.n ? '✓' : '✗') + ', PE ' + (M.pe ? '✓' : '✗') + (sim.plug[hover.uid] ? ', zapnuto ' + M.P + ' W, ' + A(M.I) + ' na fázi' : ', vypnuto (kliknutím zapnete)');
  if (c.d.kind === 'emeter3' && c.d.tariff) return nm + 'dvoutarifní elektroměr: ' + (M.nt ? 'NT – noční proud, relé HDO sepnuto' : 'VT – denní tarif, relé HDO rozepnuto') + ', ' + Math.round(M.P || 0) + ' W, VT ' + (M.WhVT || 0).toFixed(3).replace('.', ',') + ' Wh, NT ' + (M.WhNT || 0).toFixed(3).replace('.', ',') + ' Wh. Klik = signál HDO (přepnutí tarifu).';
  if (c.d.kind === 'emeter3') return nm + 'elektroměr 3f: ' + Math.round(M.P || 0) + ' W, L1 ' + A((M.I || [])[0]) + ', L2 ' + A((M.I || [])[1]) + ', L3 ' + A((M.I || [])[2]) + ', odečteno ' + (M.Wh || 0).toFixed(3).replace('.', ',') + ' Wh';
  if (c.d.kind === 'emeter') return nm + 'elektroměr: ' + Math.round(M.U || 0) + ' V, ' + A(M.I) + ', činný výkon ' + Math.round(M.P || 0) + ' W, odečteno ' + (M.Wh || 0).toFixed(3).replace('.', ',') + ' Wh';
  if (c.d.kind === 'hsw') return nm + c.d.name + ' – poloha ' + (sim.sw[hover.uid] | 0) + (c.d.bits === 2 ? ' (klik vlevo/vpravo = levá/pravá kolébka)' : '');
  if (c.d.kind === 'trafo') return nm + 'primár ' + Math.round(M.Up || 0) + ' V, sekundár ' + (M.Us || 0).toFixed(1).replace('.', ',') + ' V, ' + A(M.Is);
  const m = sim.motor[hover.uid];
  if (m) return nm + A(m.I) + ' (Iₙ ' + A(m.In) + '), ' + Math.round(m.U) + ' V na vinutí, ' + Math.round(Math.abs(m.rpm)) + ' ot/min' + (m.dir ? (m.dir > 0 ? ' vpravo' : ' vlevo') : '') + ', moment ' + Math.round(Math.abs(m.tau || 0) * 100) + ' %' + (m.fault ? ' – CHYBÍ FÁZE' : '') + ', celkem ' + Math.floor(m.revs) + ' otáček';
  return '';
}
function simTick(dt) {
  ES.simStep(sim, dt); const pr = probe(); hint(pr || (sim.warn && sim.warn.length ? '⚠ ' + sim.warn.join(' · ') : mode === 'real' ? RHINT.sim : HINTS.sim)); $('#simmsg').textContent = sim.msg || (sim.short ? 'Zkrat!' : ''); render();
}
// varování na sporná označení (ovládání je svázané jen jménem, ne drátem)
function nameWarnings() {
  const by = new Map();
  for (const it of doc.items) { const d = ES.getDef(it.type), k = ES.norm(it.t[0]); if (!k || d.noAuto || d.kind === 'supply') continue; if (!by.has(k)) by.set(k, []); by.get(k).push([it, d]); }
  const w = [];
  for (const [k, g] of by) {
    const coils = g.filter(([, d]) => d.kind === 'load' && ['coil', 'ton', 'toff', 'pulse', 'stair'].includes(d.sub)).length;
    const manual = g.filter(([, d]) => d.click === 'momentary' || d.click === 'toggle' || d.click === 'pir' || d.kind === 'key' || d.kind === 'hsw').length;
    const followers = g.filter(([, d]) => d.kind === 'contactor' || (d.kind === 'contact' && !d.click)).length;
    if (coils > 1) w.push(coils + ' cívky mají stejné označení ' + g[0][0].t[0]);
    if (manual > 1) w.push(manual + ' tlačítka/spínače mají stejné označení ' + g[0][0].t[0] + ' (spínají společně)');
    if (followers && !coils && !manual && !g.some(([, d]) => d.kind === 'thermal')) w.push('k ' + g[0][0].t[0] + ' chybí cívka se stejným označením');
  }
  return w;
}
function simToggle() {
  if (sim) { clearInterval(simTimer); sim = null; pressed = null; hover = null; rhover = null; }
  else {
    tool.start = null; sel = new Set(); rdraft = null; rsel = new Set(); rwsel = -1;
    sim = ES.simStart(doc, mode === 'real'); sim.real = mode === 'real'; sim.byUid = new Map(sim.comps.map(c => [c.it.uid, c]));
    sim.warn = nameWarnings(); sim.flowOn = flowOn;
    let last = performance.now();
    simTimer = setInterval(() => { const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; simTick(dt); }, 40);
  }
  document.body.classList.toggle('simulating', !!sim);
  $('#simbtn').textContent = sim ? '■ Zastavit' : '▶ Simulace'; $('#simbtn').classList.toggle('running', !!sim);
  $('#simmsg').textContent = ''; cv.style.cursor = 'default';
  hint(sim ? (mode === 'real' ? RHINT.sim : HINTS.sim) : mode === 'real' ? RHINT[rtool.kind] : HINTS[tool.kind]); render();
}

// ------------------------------------------------------------ soubory
function setDoc(d, name, path, handle) {
  if (sim) simToggle();
  fileHandle = handle || null;
  doc = d; if (!doc.real) doc.real = ES.emptyReal(); rsel = new Set(); rwsel = -1; rdraft = null; rcmp = null; rview.fitted = false; rrail = -1; dview.fitted = false; dsel = null; psel = new Set(); ptsel = -1; pdraft = null; pview.fitted = false; fileName = name; filePath = path || null; dirty = false; ver++; sel = new Set(); undoStack = []; redoStack = [];
  setTool({ kind: 'select' }); title(); if (mode === 'real') rFit(); else if (mode === 'pcb') { pScene(); pSyncBar(); pFit(); } else if (mode === 'dist') dFit(); else fit();
  const unk = new Set(doc.items.filter(i => ES.getDef(i.type).kind === 'unknown').map(i => i.type));
  if (unk.size) ask('<h2>Některé prvky nejsou podporované</h2><p>Schéma obsahuje typy prvků, které ElectroSchool zatím neumí (' + [...unk].join(', ') + '). Zobrazí se čárkovaným rámečkem, v simulaci se neuplatní a při uložení zůstanou zachované.</p>', [['ok', 'OK']]);
}
function loadBytes(name, u8, path, handle) {
  try { setDoc(ES.parseCad(decodeBytes(u8)), name, path, handle); }
  catch (err) { ask('<h2>Soubor nelze otevřít</h2><p>' + esc(err.message) + '</p>', [['ok', 'OK']]); }
}
function download(name, u8, mime) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8], { type: mime })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
// Web: File System Access API (Chrome, Edge) – uložení přímo do souboru, další ⌘S přepíše
// tentýž soubor; jinde (Safari, Firefox) se soubor stáhne.
let fileHandle = null;
const CAD_TYPES = [{ description: 'Schéma ElectroSchool / CADe_SIMU', accept: { 'application/octet-stream': ['.cad'] } }];
async function webSave(name, u8, mime, types, handle) {
  if (window.showSaveFilePicker) {
    try {
      const h = handle || await window.showSaveFilePicker({ suggestedName: name, types });
      const w = await h.createWritable(); await w.write(new Blob([u8], { type: mime })); await w.close(); return h;
    } catch (e) { if (e.name === 'AbortError') return null; }
  }
  download(name, u8, mime); return true;
}
async function save(as) {
  const u8 = encodeText(ES.serializeCad(doc));
  if (native) { native.postMessage({ cmd: 'save', name: fileName, path: as ? null : filePath, data: b64(u8) }); return; }
  const h = await webSave(fileName, u8, 'application/octet-stream', CAD_TYPES, as ? null : fileHandle);
  if (!h) return;
  if (h !== true) { fileHandle = h; fileName = h.name || fileName; }
  dirty = false; title(); hint('Uloženo: ' + fileName);
}
async function webOpen() {
  if (window.showOpenFilePicker) {
    try { const [h] = await window.showOpenFilePicker({ types: CAD_TYPES, multiple: false }); const f = await h.getFile(); loadBytes(f.name, new Uint8Array(await f.arrayBuffer()), null, h); }
    catch (e) { if (e.name !== 'AbortError') $('#file').click(); }
  } else $('#file').click();
}
function exportPNG() {
  const b = bounds(doc.items); if (!b) return;
  const m = 9, sc = 8, c = document.createElement('canvas'); c.width = (b[2] - b[0] + 2 * m) * sc; c.height = (b[3] - b[1] + 2 * m) * sc;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.scale(sc, sc); x.translate(m - b[0], m - b[1]);
  drawScene(x, { sim });
  const u8 = unb64(c.toDataURL('image/png').split(',')[1]), name = fileName.replace(/\.cad$/i, '') + '.png';
  if (native) native.postMessage({ cmd: 'export', name, data: b64(u8) }); else webSave(name, u8, 'image/png', [{ description: 'Obrázek PNG', accept: { 'image/png': ['.png'] } }]);
}
$('#file').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadBytes(f.name, new Uint8Array(await f.arrayBuffer())); });
$('#examples').addEventListener('change', async e => {
  const i = e.target.value; e.target.value = ''; if (i === '' || !(await confirmDiscard())) return;
  const ex = window.ES_EXAMPLES[+i]; loadBytes(ex.title + '.cad', unb64(ex.data));
});
stage.addEventListener('dragover', e => e.preventDefault());
stage.addEventListener('drop', async e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && await confirmDiscard()) loadBytes(f.name, new Uint8Array(await f.arrayBuffer())); });

async function cmd(c) {
  if (dlg.open) return;
  if (c === 'info') { setInfo(infoHidden); return; }
  if (c === 'flow') { setFlow(!flowOn); return; }
  if (c === 'dimp') { if (sim) simToggle(); dImport(); return; }
  if (c === 'theme') { setTheme(themePref === 'auto' ? (themeMQ && themeMQ.matches ? 'light' : 'dark') : themePref === 'dark' ? 'light' : 'dark'); return; }
  if (/^theme-(auto|light|dark)$/.test(c)) { setTheme(c.slice(6)); return; }
  if (c === 'keys') { showKeys(); return; }
  if (c === 'print') { if (mode !== 'calc') printView(); return; }
  if (mode === 'pcb') { if (['copy', 'paste', 'selectall', 'sim', 'autoroute', 'reroute'].includes(c)) return; if (['delete', 'cut', 'rotate', 'fit', 'png', 'pexport', 'pplace', 'proute', 'pjump', 'pclear'].includes(c)) return pcmd(c); }
  else if (/^p(export|place|route|jump|clear)$/.test(c)) return;
  if (mode === 'dist') { if (['copy', 'paste', 'cut', 'selectall', 'sim', 'autoroute', 'reroute', 'rotate'].includes(c)) return; if (['delete', 'fit', 'png'].includes(c) || /^d(add|grp|tpl|auto|bal|chk|sup|lab|gen)$/.test(c)) return dcmd(c); }
  else if (/^d(add|grp|tpl|auto|bal|chk|sup|lab|gen)$/.test(c)) return;
  if (mode === 'calc' && !['new', 'open', 'save', 'saveas', 'sim', 'png'].includes(c)) return;
  if (mode === 'calc' && ['new', 'open', 'sim', 'png'].includes(c)) setTab('schema');
  if (mode === 'real') switch (c) {
    case 'delete': case 'cut': rDelete(); return;
    case 'copy': case 'paste': case 'rotate': case 'selectall': return;
    case 'fit': rFit(); return;
    case 'png': rExportPNG(); return;
    case 'rfrom': rFromSchema(); return;
    case 'rto': rToSchema(); return;
    case 'rcmp': rCompare(); return;
    case 'rnorm': rRecolor(); return;
    case 'rchk': rColorCheck(); return;
    case 'rrail': rAddRail(12); return;
  }
  switch (c) {
    case 'new': if (await confirmDiscard()) setDoc({ items: [], trailer: ES.DEFAULT_TRAILER, real: ES.emptyReal() }, 'Bez názvu.cad'); view.s = 4; view.ox = 40; view.oy = 40; render(); break;
    case 'open': if (await confirmDiscard()) { if (native) native.postMessage({ cmd: 'open' }); else webOpen(); } break;
    case 'save': save(false); break;
    case 'saveas': save(true); break;
    case 'png': exportPNG(); break;
    case 'undo': if (!sim && undoStack.length) { redoStack.push(snap_()); const r = redoStack; restore(undoStack.pop()); redoStack = r; } break;
    case 'redo': if (!sim && redoStack.length) { undoStack.push(snap_()); const r = redoStack, j = r.pop(); restore(j); redoStack = r; } break;
    case 'copy': copy(); break;
    case 'cut': copy(); del(); break;
    case 'paste': paste(); break;
    case 'delete': del(); break;
    case 'rotate': rotateSel(); break;
    case 'selectall': if (!sim) { sel = new Set(doc.items.map(i => i.uid)); render(); } break;
    case 'autoroute': setAutoRoute(!autoRoute); break;
    case 'reroute': { if (sim) break; pushUndo(); const t0 = Date.now(), res = R.rerouteSchema(doc); touch(); render(); hint('Přetrasováno ' + res.wires + ' úseků za ' + (Date.now() - t0) + ' ms' + (res.failed ? ', ' + res.failed + '× nešlo vést bez překryvu.' : ', bez překryvů.')); break; }
    case 'zoomin': zoomAt(1.25, cv.clientWidth / 2, cv.clientHeight / 2); break;
    case 'zoomout': zoomAt(0.8, cv.clientWidth / 2, cv.clientHeight / 2); break;
    case 'fit': fit(); break;
    case 'sim': simToggle(); break;
  }
}
document.querySelectorAll('[data-cmd]').forEach(b => b.addEventListener('click', () => { cmd(b.dataset.cmd); b.blur(); }));

// ------------------------------------------------------------ paleta
// sada palety: průmysl / domovní instalace / elektrotechnika
let pset = (() => { try { return localStorage.getItem('es.set') || 'ind'; } catch (e) { return 'ind'; } })();
const SETS = [['ind', 'Průmysl'], ['home', 'Domovní instalace'], ['el', 'Elektrotechnika']];
function setPicker(pal) {
  const box = document.createElement('div'); box.className = 'setpick';
  for (const [k, n] of SETS) {
    const b = document.createElement('button'); b.textContent = n; b.className = k === pset ? 'active' : '';
    b.onclick = () => { pset = k; try { localStorage.setItem('es.set', k); } catch (e) {} buildPalette(); buildRealPalette(); setTool({ kind: 'select' }); rSetTool({ kind: 'select' }); };
    box.append(b);
  }
  pal.append(box);
}
// vyhledávání v paletě (společné pro schéma i realitu, hledá ve všech sadách)
let pq = '';
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function palHead(pal, rebuild) {
  const head = document.createElement('div'); head.className = 'palhead'; pal.append(head); setPicker(head);
  const q = document.createElement('input'); q.type = 'search'; q.className = 'palsearch'; q.placeholder = 'Hledat součástku…'; q.value = pq; q.setAttribute('autocomplete', 'off');
  q.oninput = () => { pq = q.value; document.querySelectorAll('.palsearch').forEach(o => { if (o !== q) o.value = pq; }); buildPalette(true); buildRealPalette(true); };
  q.onkeydown = e => { if (e.key === 'Escape') { q.value = ''; q.oninput(); q.blur(); } else if (e.key === 'Enter') { const f = pal.querySelector('.items .tool'); if (f) { f.click(); q.blur(); } } };
  head.append(q);
  const body = document.createElement('div'); body.className = 'palbody'; pal.append(body); return body;
}
const secHead = (name, norm) => { const h = document.createElement('h3'); h.textContent = name; if (norm) { const n = document.createElement('small'); n.textContent = norm; h.append(n); } return h; };
const palNote = t => { const p = document.createElement('p'); p.className = 'palnote'; p.textContent = t; return p; };
const wireIcon = (col, dash) => c => { c.strokeStyle = col; c.lineWidth = 6; c.lineCap = 'round'; if (dash) c.setLineDash([18, 8, 4, 8]); c.beginPath(); c.moveTo(14, 76); c.lineTo(14, 30); c.lineTo(82, 30); c.stroke(); c.setLineDash([]); c.fillStyle = col; c.beginPath(); c.arc(14, 76, 7, 0, 7); c.arc(82, 30, 7, 0, 7); c.fill(); };
const WCOLS = { 4000: '#1d1d1f', 4009: '#1e6fd9', 4010: '#2e9e3e', 10106: '#1d1d1f' };
// ikona nástroje / součástky do čtverce 96 × 96
function toolIcon(t) {
  if (t.kind === 'wire') return wireIcon(WCOLS[t.type] || '#1d1d1f', t.type === 4010);
  if (t.kind === 'select') return c => { c.fillStyle = '#1d1d1f'; c.font = '60px -apple-system, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('↖', 48, 50); };
  if (t.kind === 'text') return c => { c.fillStyle = '#1d1d1f'; c.font = 'bold 40px -apple-system, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Abc', 48, 50); };
  const code = t.type, d = ES.LIB[code];
  if (t.kind === 'gfx') return c => { c.scale(96 / 16, 96 / 16); const g = ES.newItem(code, 3, 4); g.n[10] = 13; g.n[11] = 12; ES.drawItem(c, g, {}); };
  return c => {
    const it = ES.newItem(code, 0, 0); it.t[0] = '';
    const xs = d.terms.map(p => p[0]), ys = d.terms.map(p => p[1]);
    let b = [Math.min(-7, ...xs) - 1, Math.min(0, ...ys) - 1, Math.max(3, ...xs) + 3, Math.max(12, ...ys) + 1];
    if (d.sym === 'supply') b = [-3, -9, Math.max(6, ...xs) + 3, 2]; if (d.sym === 'motor') b = [-4, -1, 20, 25];
    if (d.sym === 'stage') b = [-7, -1, 7, 13]; if (d.sym === 'trans') b = [-6, -3, 6, 9]; if (d.sym === 'action') { b = [-4, -9, 20, 9]; it.t[0] = 'A'; } if (d.sym === 'key') b = [-6, -6, 6, 6];
    if (d.sym === 'breaker' || d.sym === 'rcd') b[0] = -8; if (d.sym === 'meter') b = [-6, -1, 6, 13]; if (d.sym === 'trafo') b = [-3, -1, 9, 25]; if (d.deco === 'thermal') b[0] = -11;
    if (d.kind === 'el') { b = d.bbox.slice(); if (d.sub === 'board') b[0] -= 3; if (b[2] - b[0] < 12) { const m = (b[0] + b[2]) / 2; b[0] = m - 6; b[2] = m + 6; } }
    const s = 92 / Math.max(b[2] - b[0], b[3] - b[1]);
    c.translate(48 - (b[0] + b[2]) / 2 * s, 48 - (b[1] + b[3]) / 2 * s); c.scale(s, s); ES.drawItem(c, it, { noText: d.sym !== 'supply' && d.sym !== 'motor' && d.sym !== 'action' && d.sub !== 'vcc' });
  };
}
function buildPalette(bodyOnly) {
  const pal = $('#palette'); let body = pal.querySelector('.palbody');
  if (!bodyOnly || !body) { pal.innerHTML = ''; body = palHead(pal); } else body.innerHTML = '';
  const section = (name, norm) => { const h = secHead(name, norm); h.onclick = () => h.classList.toggle('closed'); const d = document.createElement('div'); d.className = 'items'; body.append(h, d); return d; };
  const add = (box, titleText, t) => {
    const b = document.createElement('button'); b.className = 'tool'; b.title = titleText; b._tool = t;
    const c = document.createElement('canvas'); c.width = c.height = 96; toolIcon(t)(ES.themeCtx(c.getContext('2d'))); b.append(c);
    b.onclick = () => setTool(Object.assign({}, t)); palHoverOn(b, t.kind === 'place' || t.kind === 'gfx' || t.kind === 'text' ? t.type : null); box.append(b);
  };
  const q = fold(pq.trim()); let found = 0;
  for (const cat of [...ES.CATS.filter(c => c.set !== 'both'), ...ES.CATS.filter(c => c.set === 'both')]) {
    if (!q && cat.set !== 'both' && cat.set !== pset) continue;
    let items = cat.items;
    if (q) { const cm = fold(cat.name).includes(q); items = items.filter(code => cm || fold(ES.LIB[code].name).includes(q) || fold(ES.LIB[code].pre).replace('-', '') === q); if (!items.length) continue; }
    const other = q && cat.set !== pset && cat.set !== 'both' ? ' · ' + SETS.find(x => x[0] === cat.set)[1] : '';
    const box = section(cat.name + other, q ? '' : cat.norm);
    for (const code of items) {
      const d = ES.LIB[code]; found++;
      if (d.kind === 'text') add(box, 'Text', { kind: 'text', type: 8 });
      else if (d.kind === 'gfx') add(box, d.name, { kind: 'gfx', type: code });
      else add(box, d.name, { kind: 'place', type: code });
    }
    if (cat.name === 'GRAFCET') add(box, 'Spojnice GRAFCET', { kind: 'wire', type: 10106 });
  }
  if (q && !found) body.append(palNote('Nic nenalezeno. Zkuste jiné slovo (např. „LED“, „relé“, „jistič“, „Arduino“).'));
  markTools();
}
function markTools() {
  document.querySelectorAll('#palette .tool, #tbs .tbt').forEach(b => b.classList.toggle('active', !!b._tool && b._tool.kind === tool.kind && b._tool.type === tool.type));
}
// ---- nástroje v horní liště a přepínání poslední součástka / kurzor (Q)
let lastTool = null, lastRTool = null, lastBtn = null, lastRBtn = null, rWireCanvas = null;
const tbCanvas = draw => { const c = document.createElement('canvas'); c.width = c.height = 48; const x = ES.themeCtx(c.getContext('2d')); x.scale(0.5, 0.5); draw(x); return c; };
function buildToolbar() {
  const mkb = (box, title, content, fn) => { const b = document.createElement('button'); b.className = 'tbt'; b.title = title; if (typeof content === 'string') b.textContent = content; else b.append(content); b.onclick = () => { fn(); b.blur(); }; box.append(b); return b; };
  const s = $('#tbs'); s.innerHTML = '';
  mkb(s, 'Výběr a přesun (V, Esc)', '↖︎', () => setTool({ kind: 'select' }))._tool = { kind: 'select' };
  for (const [type, title] of [[4000, 'Vodič (W)'], [4009, 'Nulový vodič N (N)'], [4010, 'Ochranný vodič PE (E)']]) mkb(s, title, tbCanvas(toolIcon({ kind: 'wire', type })), () => setTool({ kind: 'wire', type }))._tool = { kind: 'wire', type };
  lastBtn = mkb(s, 'Přepnout mezi poslední součástkou / vodičem a kurzorem (Q)', tbCanvas(() => {}), toggleLast); lastBtn.classList.add('last');
  const r = $('#tbr'); r.innerHTML = '';
  mkb(r, 'Výběr a přesun (V, Esc)', '↖︎', () => rSetTool({ kind: 'select' }))._rt = { kind: 'select' };
  rWireCanvas = tbCanvas(() => {}); mkb(r, 'Vodič (W) – barvu zvolíte v paletě nebo klávesou 0–9', rWireCanvas, () => rSetTool({ kind: 'wire', name: 'wire' }))._rt = { kind: 'wire', name: 'wire' };
  lastRBtn = mkb(r, 'Přepnout mezi posledním přístrojem / vodičem a kurzorem (Q)', tbCanvas(() => {}), toggleLast); lastRBtn.classList.add('last');
  drawLastBtns();
}
function drawLastBtns() {
  for (const [b, t, real] of [[lastBtn, lastTool, false], [lastRBtn, lastRTool, true]]) {
    if (!b) continue; const c = b.querySelector('canvas'), x = ES.themeCtx(c.getContext('2d')); x.themed = !real; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 48, 48); x.scale(0.5, 0.5);
    b.classList.toggle('empty', !t);
    if (!t) { x.fillStyle = '#8a8a90'; x.font = 'bold 44px -apple-system, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('⇄', 48, 50); continue; }
    if (real) realIcon(t)(x); else toolIcon(t)(x);
    b.title = (real ? 'Přepnout: ' : 'Přepnout: ') + (t.kind === 'wire' ? 'vodič' : t.name || (ES.LIB[t.type] || {}).name || '') + ' ⇄ kurzor (Q)';
  }
}
function toggleLast() {
  if (sim) return;
  if (mode === 'real') { if (rtool.kind === 'select' && lastRTool) rSetTool(Object.assign({}, lastRTool)); else rSetTool({ kind: 'select' }); }
  else if (mode === 'schema') { if (tool.kind === 'select' && lastTool) setTool(Object.assign({}, lastTool)); else setTool({ kind: 'select' }); }
}

// ------------------------------------------------------------ realita
// Skutečné přístroje se svorkami; stejné prvky jako ve schématu, spojují se barevnými vodiči.
const R = ES.Real;
const rview = { s: 2.4, ox: 40, oy: 40, fitted: false };
let rrail = -1; // vybraná lišta DIN v realitě
let mode = 'schema', rtool = { kind: 'select' }, rsel = new Set(), rwsel = -1, rdraft = null, rdrag = null, rhover = null, rcmp = null, rsc = null;
let wcol = 'auto', rbad = null;
let wnorm = (() => { try { return localStorage.getItem('es.wnorm') || '60445'; } catch (e) { return '60445'; } })();
const rmouse = { x: 0, y: 0, in: false };
const RHINT = {
  select: 'Realita: tažením ze svorky na svorku natáhnete vodič (klikáním do prázdna lomíte). Přístroj přesunete tažením, dvojklik = vlastnosti a barva, ⌫ = smazat. Barvu vodiče zvolíte v paletě.',
  place: 'Kliknutím vložíte přístroj (pomocný kontakt položte přímo na stykač, kontaktní blok na tlačítko). Esc = konec.',
  wire: 'Vodič: klik na svorku = začátek, kliky do prázdna = lomové body, klik na další svorku = konec (vodič spojí vždy jen dvě svorky). ⌫ = zrušit poslední lom, Esc = zrušit.',
  sim: 'SIMULACE PODLE REALITY: proud teče jen nataženými vodiči. Klikáním ovládáte jističe, tlačítka a přepínače (Shift = tlačítko zůstane stisknuté). Najetím na svorku změříte napětí.',
};
if (window.matchMedia && matchMedia('(pointer: coarse)').matches) {
  HINTS.select = 'Výběr: klepnutí = vybrat (na vodiči celý vodič, druhé klepnutí jen úsek), tažení = přesun, dvojí klepnutí = vlastnosti, dlouhý stisk = zrušit nástroj. Dva prsty = posun a přiblížení.';
  RHINT.select = 'Realita: tažením ze svorky na svorku natáhnete vodič (klepáním do prázdna lomíte). Přístroj přesunete tažením, dvojí klepnutí = vlastnosti a barva. Dva prsty = posun a přiblížení.';
}
function rToWorld(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - rview.ox) / rview.s, (e.clientY - r.top - rview.oy) / rview.s]; }
function rScene() { rsc = R.scene(doc); return rsc; }
function rHit(x, y, devFirst) {
  const sc = rsc || rScene(), tol = Math.max(1.6, 5 / rview.s);
  const dev = () => { for (let i = sc.devs.length - 1; i >= 0; i--) { const g = sc.devs[i]; if (x >= g.x && x <= g.x + g.w && y >= g.y && y <= g.y + g.h) return { dev: g }; } return null; };
  if (devFirst) { const d = dev(); if (d) return d; }
  let best = null;
  for (const t of sc.T.values()) { const dd = Math.hypot(t.x - x, t.y - y); if (dd < Math.max(3.4, 6 / rview.s) && (!best || dd < best[1])) best = [t, dd]; }
  if (best) return { term: best[0] };
  const ws = doc.real.wires;
  for (let i = ws.length - 1; i >= 0; i--) {
    const w = ws[i], A = sc.T.get(w.a[0] + ':' + w.a[1]), B = sc.T.get(w.b[0] + ':' + w.b[1]); if (!A || !B) continue;
    const pts = (R.routes(doc, sc)[i]) || R.wirePts(A, B, w.p);
    for (let k = 1; k < pts.length; k++) if (segDist(x, y, pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1]) < tol) return { wire: i };
  }
  const d = dev(); if (d) return d;
  const rl = (doc.real.rails || []).findIndex(q => x >= q.x && x <= q.x + q.w && Math.abs(y - q.y) <= R.RAIL_H / 2); if (rl >= 0) return { rail: rl };
  return null;
}
function renderReal() {
  const dpr = window.devicePixelRatio || 1, W = cv.width / dpr, H = cv.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const dk = ES.THEME.dark; ctx.fillStyle = dk ? '#34373c' : '#d3d6db'; ctx.fillRect(0, 0, W, H);
  const sc = rScene();
  ctx.translate(rview.ox, rview.oy); ctx.scale(rview.s, rview.s);
  if (rview.s > 1) { // montážní deska s rastrem
    const x0 = Math.floor(-rview.ox / rview.s / 10) * 10, y0 = Math.floor(-rview.oy / rview.s / 10) * 10, x1 = (W - rview.ox) / rview.s, y1 = (H - rview.oy) / rview.s, r = 0.5;
    ctx.fillStyle = dk ? '#4a4e55' : '#b9bdc4'; for (let x = x0; x <= x1; x += 10) for (let y = y0; y <= y1; y += 10) ctx.fillRect(x - r / 2, y - r / 2, r, r);
  }
  R.drawScene(ctx, doc, sc, { sim, sel: rsel, wsel: rwsel, wbad: rbad, fast: !!(rdrag && rdrag.kind === 'move' && rdrag.moved), railSel: rrail, railHot: rdrag && rdrag.kind === 'move' ? rdrag.rail : -1, marks: !!(rdrag && rdrag.kind === 'move' && rdrag.rail >= 0) });
  if (rcmp) for (const k of rcmp) { const t = sc.T.get(k); if (t) { ctx.strokeStyle = '#e53935'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.arc(t.x, t.y, 4.6, 0, 7); ctx.stroke(); } }
  const ht = rhover && rhover.term;
  if (!sim && (rdraft || rtool.kind === 'wire')) for (const t of sc.T.values()) { ctx.strokeStyle = 'rgba(10,102,232,.45)'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.arc(t.x, t.y, 3.9, 0, 7); ctx.stroke(); }
  if (ht) { ctx.strokeStyle = '#0a66e8'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.arc(ht.x, ht.y, 4.2, 0, 7); ctx.stroke(); }
  if (rdraft && !sim) {
    const from = sc.T.get(rdraft.from.key); if (from) { const B = ht && ht.key !== from.key ? ht : { x: rmouse.x, y: rmouse.y }; ctx.globalAlpha = 0.8; R.drawWire(ctx, R.wirePts(from, B, rdraft.p), wcol === 'auto' ? '#9a9a9a' : wcol, false); ctx.globalAlpha = 1; }
  }
  if (rtool.kind === 'place' && rmouse.in && !sim) {
    const g = R.presetDevice(rtool.types, ''); g.x = rmouse.x - g.w / 2; g.y = rmouse.y - g.h / 2; ctx.globalAlpha = 0.55; R.drawDevice(ctx, g, { icon: true }); ctx.globalAlpha = 1;
  }
  $('#pos').textContent = (sim ? 'čas ' + sim.t.toFixed(1) + ' s   ' : '') + 'realita   ' + Math.round(rview.s / 2.4 * 100) + ' %';
}
function rFit() {
  const sc = rScene(), r = stage.getBoundingClientRect();
  let b = null; for (const g of sc.devs) { const q = [g.x, g.y, g.x + g.w, g.y + g.h]; b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])] : q; }
  if (b) for (const pts of R.routes(doc, sc)) if (pts) for (const [x, y] of pts) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
  if (!b) b = [0, 0, 300, 200];
  const w = b[2] - b[0] + 40, h = b[3] - b[1] + 40;
  rview.s = Math.max(0.4, Math.min(5, Math.min(r.width / w, r.height / h))); rview.ox = (r.width - (b[0] + b[2]) * rview.s) / 2; rview.oy = (r.height - (b[1] + b[3]) * rview.s) / 2;
  rview.fitted = true; render();
}
function rSetTool(t) {
  rtool = t; rdraft = null;
  if (t.kind !== 'select') { lastRTool = Object.assign({}, t); drawLastBtns(); }
  document.querySelectorAll('#rpalette .tool, #tbr .tbt').forEach(b => b.classList.toggle('active', !!b._rt && b._rt.kind === t.kind && b._rt.name === t.name));
  if (mode === 'real') { cv.style.cursor = t.kind === 'select' ? 'default' : 'crosshair'; hint(RHINT[t.kind]); render(); }
}
// prvek, který se ovládá kliknutím na přístroj v simulaci
function pressTarget(g) { return g.items.find(i => { const d = ES.getDef(i.type); return d.click || d.tariff || ['breaker', 'mswitch', 'mstarter', 'rcd', 'fuse', 'thermal', 'hsw', 'socket', 'socket3', 'load3'].includes(d.kind); }); }
function rDown(e) {
  const [x, y] = rToWorld(e); rmouse.x = x; rmouse.y = y; rmouse.in = true;
  if (e.button === 1 || spaceDown) { rdrag = { kind: 'pan', cx: e.clientX, cy: e.clientY }; cv.style.cursor = 'grabbing'; return; }
  if (e.button !== 0) return;
  if (sim) {
    const h = rHit(x, y, true), g = h && (h.dev || (h.term && h.term.g)), it = g && pressTarget(g);
    if (it && ES.simPress(sim, it, true, e.shiftKey, x < g.x + g.w / 2 ? 0 : 1)) { pressed = it; simTick(0); } else rdrag = { kind: 'pan', cx: e.clientX, cy: e.clientY };
    return;
  }
  const h = rHit(x, y);
  if (rtool.kind === 'place') { rPlace(rtool.types, x, y, h && (h.dev || (h.term && h.term.g))); return; }
  if (rdraft) { if (h && h.term) rFinish(h.term, true); else rdraft.p.push([Math.round(x * 2) / 2, Math.round(y * 2) / 2]); render(); return; }
  if (h && h.term) { rdraft = { from: h.term, p: [], down: [e.clientX, e.clientY] }; rsel = new Set(); rwsel = -1; render(); return; }
  if (rtool.kind === 'wire') return;
  if (h && h.wire !== undefined) { rwsel = h.wire; rsel = new Set(); rrail = -1; render(); return; }
  if (h && h.dev) {
    const u = h.dev.uid; rwsel = -1;
    if (e.shiftKey) { rsel.has(u) ? rsel.delete(u) : rsel.add(u); } else if (!rsel.has(u)) rsel = new Set([u]);
    rrail = -1; rdrag = { kind: 'move', lx: x, ly: y, moved: false, anchor: u, rail: -1 }; render(); return;
  }
  if (h && h.rail !== undefined) { rsel = new Set(); rwsel = -1; rrail = h.rail; rdrag = { kind: 'rail', lx: x, ly: y, moved: false }; render(); return; }
  rsel = new Set(); rwsel = -1; rrail = -1; rdrag = { kind: 'pan', cx: e.clientX, cy: e.clientY }; render();
}
function rMove(e) {
  const [x, y] = rToWorld(e); rmouse.x = x; rmouse.y = y; rmouse.in = e.target === cv;
  if (rdrag && rdrag.kind === 'pan') { rview.ox += e.clientX - rdrag.cx; rview.oy += e.clientY - rdrag.cy; rdrag.cx = e.clientX; rdrag.cy = e.clientY; }
  else if (rdrag && rdrag.kind === 'move') {
    const dx = Math.round(x - rdrag.lx), dy = Math.round(y - rdrag.ly);
    if (dx || dy) {
      if (!rdrag.moved) { pushUndo(); rdrag.moved = true; rdrag.raw = {}; for (const u of rsel) { const p = doc.real.pos[u]; if (p) rdrag.raw[u] = p.slice(); } }
      for (const u in rdrag.raw) { rdrag.raw[u][0] += dx; rdrag.raw[u][1] += dy; }
      const a0 = (doc.real.pos[rdrag.anchor] || [0, 0]).slice();
      // magnetické přichycení na lištu DIN a zarovnání po modulech
      const sn = rSnapRail(rdrag);
      rdrag.rail = sn ? sn.rail : -1;
      for (const u in rdrag.raw) { const p = doc.real.pos[u]; if (!p) continue; const q = sn && sn.pos.get(+u); if (q) { p[0] = q[0]; p[1] = q[1]; } else { p[0] = rdrag.raw[u][0] + (sn ? sn.dx : 0); p[1] = rdrag.raw[u][1] + (sn ? sn.dy : 0); } }
      const a1 = doc.real.pos[rdrag.anchor] || a0, mx = a1[0] - a0[0], my = a1[1] - a0[1];
      // lomy vodičů mezi přesouvanými přístroji jdou s nimi
      const owner = new Map(); for (const g of rsc.devs) for (const it of g.items) owner.set(it.uid, g.uid);
      if (mx || my) for (const w of doc.real.wires) if (w.p && w.p.length && rsel.has(owner.get(w.a[0])) && rsel.has(owner.get(w.b[0]))) for (const q of w.p) { q[0] += mx; q[1] += my; }
      rdrag.lx += dx; rdrag.ly += dy; ver++;
    }
  }
  else if (rdrag && rdrag.kind === 'rail') { // lišta se posouvá i s přístroji, které na ní sedí
    const dx = Math.round(x - rdrag.lx), dy = Math.round(y - rdrag.ly), q = doc.real.rails[rrail];
    if (q && (dx || dy)) {
      if (!rdrag.moved) { pushUndo(); rdrag.moved = true; rdrag.on = rsc.devs.filter(g => R.onRail(g, doc.real.rails) === rrail).map(g => g.uid); }
      q.x += dx; q.y += dy; for (const u of rdrag.on) { const p = doc.real.pos[u]; if (p) { p[0] += dx; p[1] += dy; } }
      rdrag.lx += dx; rdrag.ly += dy; ver++;
    }
  }
  if (e.target === cv && !rdrag) {
    const h = rHit(x, y, !!sim); rhover = h;
    if (sim) { const g = h && (h.dev || (h.term && h.term.g)); cv.style.cursor = g && pressTarget(g) ? 'pointer' : 'default'; }
    else if (!rdraft && rtool.kind === 'select' && h && h.wire !== undefined) { const w = doc.real.wires[h.wire], [c, why] = R.normColor(doc, w, wnorm); hint('Vodič ' + (R.WNAME[w.c] || w.c) + ' – ' + why + (c === w.c ? ' ✓ odpovídá ' : ' ✗ podle ') + R.NORMS[wnorm].short + (c === w.c ? '' : ' má být ' + (R.WNAME[c] || c)) + '. Dvojklik = změnit barvu.'); }
    else if (!rdraft && rtool.kind === 'select') hint(h && h.term ? 'Svorka ' + R.termName(h.term) + ' – tažením natáhnete vodič.' : h && h.dev ? (h.dev.name ? h.dev.name + ' – ' : '') + ES.getDef(h.dev.main.type).name + (h.dev.items.length > 1 ? ' (' + h.dev.items.length + ' prvky schématu)' : '') + '. Dvojklik = vlastnosti.' : RHINT.select);
  }
  if (!sim || rdrag) render();
}
function rUp(e) {
  if (pressed && sim) { ES.simPress(sim, pressed, false, e.shiftKey); pressed = null; }
  if (rdraft && rdraft.down) {
    const moved = Math.hypot(e.clientX - rdraft.down[0], e.clientY - rdraft.down[1]) > 5; rdraft.down = null;
    if (moved) { const [x, y] = rToWorld(e), h = rHit(x, y); if (h && h.term && h.term.key !== rdraft.from.key) rFinish(h.term); else rdraft = null; render(); }
  }
  if (!rdrag) return;
  const d = rdrag; rdrag = null; cv.style.cursor = rtool.kind === 'select' ? 'default' : 'crosshair';
  if (d.kind === 'move' && d.moved && d.rail < 0) rEnsureRail(d.anchor);
  if ((d.kind === 'move' || d.kind === 'rail') && d.moved) touch();
  render();
}
// Přichycení přesouvaných modulárních přístrojů na nejbližší lištu DIN: střed přístroje na střed lišty,
// x po modulech 18 mm od začátku lišty, bez překrytí s přístroji, které už na liště sedí (najde nejbližší volné místo).
function rSnapRail(d) {
  const rails = doc.real.rails || []; if (!rails.length) return null;
  if (d.rails0) d.rails0.forEach((q, i) => { if (rails[i]) { rails[i].x = q.x; rails[i].w = q.w; } }); else d.rails0 = rails.map(q => ({ x: q.x, w: q.w }));
  const byU = new Map(rsc.devs.map(g => [g.uid, g])), A = byU.get(d.anchor); if (!A || !R.DIN.has(A.type) || !d.raw[d.anchor]) return null;
  const movers = [A, ...[...rsel].filter(u => u !== d.anchor).map(u => byU.get(u)).filter(g => g && R.DIN.has(g.type) && d.raw[g.uid])].map(g => ({ g, x: d.raw[g.uid][0], y: d.raw[g.uid][1] }));
  const sn = R.snapToRail(rsc.devs, rails, movers, rsel); if (!sn) return null;
  rails[sn.rail].x = sn.ext.x; rails[sn.rail].w = sn.ext.w;
  const pa = sn.pos.get(A.uid); return { rail: sn.rail, pos: sn.pos, dx: pa[0] - d.raw[A.uid][0], dy: pa[1] - d.raw[A.uid][1] };
}
// modulární přístroj mimo lištu dostane vlastní lištu (další přístroje se na ni pak přichytí)
function rEnsureRail(uid) {
  const g = rScene().devs.find(x => x.uid === uid); if (!g || !R.DIN.has(g.type) || R.onRail(g, doc.real.rails) >= 0) return;
  (doc.real.rails || (doc.real.rails = [])).push({ x: g.x - R.RAIL_M, y: g.y + g.h / 2, w: Math.max(12, Math.ceil(g.w / R.MODW - 0.01)) * R.MODW + 2 * R.RAIL_M });
}
function rAddRail(mods) {
  const rs = doc.real.rails || (doc.real.rails = []); pushUndo();
  const last = rs.length ? rs.reduce((a, b) => (b.y > a.y ? b : a)) : null;
  let x = last ? last.x : 0, y = last ? last.y + 130 : 44;
  if (!last) { const sc = rScene(); if (sc.devs.length) { y = Math.max(...sc.devs.map(g => g.y + g.h)) + 80; x = Math.min(...sc.devs.map(g => g.x)); } }
  rs.push({ x, y, w: (mods || 12) * R.MODW + 2 * R.RAIL_M }); rrail = rs.length - 1; touch(); render();
  hint('Přidána lišta DIN (' + (mods || 12) + ' modulů). Přístroje se na ni při přesunu přichytí; lištu přesunete tažením, dvojklik = délka, ⌫ = smazat.');
}
async function rEditRail(i) {
  const q = doc.real.rails[i]; if (!q) return; const n = Math.round((q.w - 2 * R.RAIL_M) / R.MODW);
  const r = await ask('<h2>Lišta DIN</h2><label>Délka (moduly 17,5 mm)<select name="m">' + [6, 8, 12, 13, 14, 18, 24].map(v => '<option value="' + v + '"' + (v === n ? ' selected' : '') + '>' + v + ' modulů</option>').join('') + '</select></label><p>Přístroje, které by se na kratší lištu nevešly, z ní spadnou (zůstanou na místě).</p>', [['del', 'Smazat lištu'], ['no', 'Zrušit'], ['ok', 'OK']]);
  if (r === 'del') { pushUndo(); doc.real.rails.splice(i, 1); rrail = -1; touch(); render(); return; }
  if (r !== 'ok') return; const v = Object.fromEntries(new FormData(form)); pushUndo(); q.w = (+v.m || 12) * R.MODW + 2 * R.RAIL_M; touch(); render();
}
function rFinish(t, cont) {
  const f = rdraft.from, p = rdraft.p; rdraft = null;
  if (t.key === f.key) return;
  pushUndo(); const w = { a: [f.it.uid, f.ti], b: [t.it.uid, t.ti], c: wcol, p }; doc.real.wires.push(w);
  if (wcol === 'auto') { const [c, why] = R.normColor(doc, w, wnorm); w.c = c; hint('Vodič: ' + why + ' → ' + (R.WNAME[c] || c) + ' (' + R.NORMS[wnorm].short + ')'); }
  rbad = null;
  rcmp = null; touch();
}
function rKey(e, k, mod) {
  if (sim || mod) return;
  if (k === 'escape') { if (rdraft) rdraft = null; else { rsel = new Set(); rwsel = -1; rSetTool({ kind: 'select' }); } render(); return; }
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); if (rdraft) { if (rdraft.p.length) rdraft.p.pop(); else rdraft = null; render(); } else rDelete(); return; }
  if (k === 'w') rSetTool({ kind: 'wire', name: 'wire' });
  if (k === 'v') rSetTool({ kind: 'select' });
  if (/^[0-9]$/.test(k)) { const sw = document.querySelectorAll('#rpalette .swatch'); if (sw[+k]) sw[+k].click(); return; }
  if (k === 'enter' && rsel.size === 1) { e.preventDefault(); const g = rScene().devs.find(d => rsel.has(d.uid)); if (g) rEditDevice(g); return; }
  if (k.startsWith('arrow') && rsel.size) { e.preventDefault(); pushUndo(); const dx = k === 'arrowleft' ? -1 : k === 'arrowright' ? 1 : 0, dy = k === 'arrowup' ? -1 : k === 'arrowdown' ? 1 : 0; for (const u of rsel) { const p = doc.real.pos[u]; if (p) { p[0] += dx; p[1] += dy; } } touch(); render(); }
}
function rDelete() {
  if (sim) return;
  if (rwsel >= 0) { pushUndo(); doc.real.wires.splice(rwsel, 1); rwsel = -1; touch(); render(); return; }
  if (rrail >= 0 && !rsel.size) { pushUndo(); doc.real.rails.splice(rrail, 1); rrail = -1; touch(); render(); return; }
  if (!rsel.size) return;
  pushUndo();
  const gone = new Set(), geo = []; for (const g of rScene().devs) if (rsel.has(g.uid)) { geo.push({ uid: g.uid, x: g.x, y: g.y, w: g.w, h: g.h }); for (const it of g.items) gone.add(it.uid); }
  doc.items = doc.items.filter(i => !gone.has(i.uid)); pruneNodes();
  doc.real.wires = doc.real.wires.filter(w => !gone.has(w.a[0]) && !gone.has(w.b[0]));
  for (const u of gone) { delete doc.real.pos[u]; delete doc.real.col[u]; }
  for (const g of geo.sort((a, b) => b.x - a.x)) R.railClose(doc, g); // sousedé na liště se přisunou
  rsel = new Set(); rcmp = null; touch(); render();
}
// vložení přístroje: prvky vzniknou i ve schématu (na volném místě)
function rPlace(types, x, y, onto) {
  pushUndo();
  const items = types.map(t => ES.newItem(t, 0, 0)), d0 = ES.getDef(types[0]);
  let name, adopt = false;
  if (types.length === 1 && onto && onto.fam && onto.fam === R.famOf(d0) && onto.name) { name = onto.name; adopt = true; }
  else if (types.length === 1) name = autoName(d0);
  else name = nextFree(d0.pre || '-X');
  for (const it of items) if (ES.getDef(it.type).pre !== undefined) it.t[0] = name;
  R.placeInSchema(doc, items);
  doc.items.push(...items);
  if (!adopt) {
    const g = R.devices({ items, real: doc.real })[0];
    if (g) { const L = R.layout(g); if (!doc.real.pos[g.uid] && !R.devices(doc).some(o => o.uid !== g.uid && o.items.includes(g.main))) doc.real.pos[g.uid] = [Math.round(x - L.w / 2), Math.round(y - L.h / 2)]; }
    // vložený modulární přístroj se přichytí na lištu DIN, je-li blízko
    if (g && doc.real.pos[g.uid] && (doc.real.rails || []).length) { ver++; rsc = rScene(); const keep = rsel; rsel = new Set([g.uid]); const sn = rSnapRail({ anchor: g.uid, raw: { [g.uid]: doc.real.pos[g.uid].slice() } }); rsel = keep; const q = sn && sn.pos.get(g.uid); if (q) doc.real.pos[g.uid] = q; else rEnsureRail(g.uid); }
  }
  rcmp = null; touch(); render();
  hint(adopt ? 'Kontakt přidán k přístroji ' + name + '.' : (name ? name + ' vložen – ve schématu je na volném místě.' : 'Přístroj vložen.'));
}
async function rEditDevice(g) {
  const col = doc.real.col[g.uid] || {}, it = g.main, d = g.d;
  const f = (label, name, val, attr) => '<label>' + label + '<input name="' + name + '" value="' + esc(val) + '" ' + (attr || '') + '></label>';
  const cpick = (label, name, val, def) => '<label>' + label + '<input type="color" name="' + name + '" value="' + (val || def) + '" style="width:56px;padding:1px"></label>';
  const names = g.items.map(i => { const e = ES.getDef(i.type); return e.name.toLowerCase() + (e.labels && e.labels.length ? ' ' + e.labels.slice(0, 2).join('–') : ''); });
  let h = '<h2>' + esc(g.name || d.name) + '</h2><p>Ve schématu: ' + esc(names.join(', ')) + '.</p>';
  if (d.pre !== undefined && g.type !== 'supply') h += f('Označení', 't0', g.name, 'autofocus');
  h += cpick('Barva těla', 'bc', col.b, '#f5f5f3');
  if (['button', 'breaker', 'rcd', 'mstarter', 'mswitch'].includes(g.type)) h += cpick(g.type === 'button' ? 'Barva hmatníku' : 'Barva ovládání', 'hc', col.h, '#2b2b2e');
  if (g.type === 'lamp' || g.type === 'blink') h += '<label>Barva světla<select name="t4">' + ES.LAMP_NAME.map((c, i) => '<option value="' + i + '"' + ((parseInt(it.t[4]) || 0) === i ? ' selected' : '') + '>' + c + '</option>').join('') + '</select></label>';
  if (g.type === 'timer') h += f('Čas (s)', 't5', it.t[5], 'type="number" min="0" step="0.1"');
  if (g.type === 'thermal' || g.type === 'mstarter') h += f('Nastavení Ir (A)', 't8', it.t[8], 'type="number" min="0" step="0.1"');
  if (/^motor/.test(g.type)) h += f('Výkon motoru (kW)', 't9', it.t[9], 'type="number" min="0.1" step="0.1"');
  h += powerFields(ES.getDef(it.type), it, f) + ratingFields(it);
  if (ES.getDef(it.type).click === 'pir' || d.sub === 'stair') h += f('Doba svitu (s)', 't5', it.t[5], 'type="number" min="0" step="0.1"');
  if (g.type === 'trafo') h += f('Primární napětí (V)', 't6', it.t[6] || '230', 'type="number" min="1"') + f('Sekundární napětí (V)', 't7', it.t[7] || '24', 'type="number" min="1"');
  const addOpts = g.fam === 'K' ? [[7000, 'pomocný NO'], [7001, 'pomocný NC']] : g.fam === 'T' ? (ES.getDef(it.type).sub === 'toff' ? [[7008, 'časový NO'], [7009, 'časový NC']] : [[7004, 'časový NO'], [7005, 'časový NC']])
    : g.fam === 'S' ? ({ push: [[8000, 'blok NO'], [8001, 'blok NC']], mushroom: [[8004, 'blok NO'], [8005, 'blok NC']], toggle: [[8008, 'blok NO'], [8009, 'blok NC']], limit: [[8012, 'NO'], [8013, 'NC']] }[ES.getDef(g.items[0].type).deco] || []) : [];
  if (addOpts.length) h += '<label>Přidat kontakt<select name="addc"><option value="">–</option>' + addOpts.map(o => '<option value="' + o[0] + '">' + o[1] + '</option>').join('') + '</select></label>';
  if ((await ask(h, [['no', 'Zrušit'], ['ok', 'OK']])) !== 'ok') return;
  const v = Object.fromEntries(new FormData(form)); pushUndo();
  let nm = g.name;
  if (v.t0 !== undefined && v.t0.replace(/[#*]/g, '') !== g.name) { nm = v.t0.replace(/[#*]/g, ''); for (const m of g.items) m.t[0] = nm; }
  const c = {}; if (v.bc && v.bc.toLowerCase() !== '#f5f5f3') c.b = v.bc; if (v.hc && v.hc.toLowerCase() !== '#2b2b2e') c.h = v.hc;
  if (c.b || c.h) doc.real.col[g.uid] = c; else delete doc.real.col[g.uid];
  if (v.t4 !== undefined) it.t[4] = v.t4; applyRating(it, v);
  if (v.t5 !== undefined) it.t[5] = String(Math.max(0, parseFloat(v.t5) || 0));
  for (const k of ['t6', 't7', 't8', 't9']) if (v[k] !== undefined) it.t[+k.slice(1)] = v[k] === '' ? '' : String(Math.max(0, parseFloat(String(v[k]).replace(',', '.')) || 0));
  if (v.addc) {
    if (!nm) { nm = nextFree(d.pre || '-K'); for (const m of g.items) m.t[0] = nm; }
    const n = ES.newItem(+v.addc, 0, 0); n.t[0] = nm; R.placeInSchema(doc, [n]); doc.items.push(n);
  }
  rcmp = null; touch(); render();
}
async function rEditWire(i) {
  const w = doc.real.wires[i]; rwsel = i; render();
  const [nc, nwhy] = R.normColor(doc, w, wnorm);
  let h = '<h2>Vodič</h2><p>' + esc(nwhy) + ' – podle ' + esc(R.NORMS[wnorm].short) + ' má být <b>' + esc(R.WNAME[nc] || nc) + '</b>.</p><label>Barva<select name="c">' + R.WCOL.map(o => '<option value="' + o[0] + '"' + (o[0] === w.c ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>';
  if (w.p && w.p.length) h += '<label>Lomové body<span><input type="checkbox" name="clr" style="width:auto"> zrušit (' + w.p.length + ')</span></label>';
  const r = await ask(h, [['del', 'Smazat vodič'], ['no', 'Zrušit'], ['ok', 'OK']]);
  if (r === 'del') { rwsel = i; rDelete(); return; }
  if (r !== 'ok') return;
  const v = Object.fromEntries(new FormData(form)); pushUndo(); w.c = v.c; wcol = v.c; if (v.clr) w.p = []; touch(); render();
}
function rDbl(e) {
  const [x, y] = rToWorld(e), h = rHit(x, y);
  if (rdraft) { rdraft = null; render(); return; }
  if (h && h.wire !== undefined) rEditWire(h.wire);
  else if (h && h.rail !== undefined) { rrail = h.rail; render(); rEditRail(h.rail); }
  else if (h && (h.dev || h.term)) { const g = h.dev || h.term.g; rsel = new Set([g.uid]); render(); rEditDevice(g); }
}
function rProbe() {
  if (!sim || !rhover) return '';
  const V = v => Math.round(Math.hypot(v[0], v[1])) + ' V';
  if (rhover.term) {
    const t = rhover.term, net = sim.nets.ofKey.get(t.key); if (net === undefined) return '';
    const names = ES.potNames(sim.netPot[net]), v = ES.netVoltage(sim, net);
    return 'Svorka ' + R.termName(t) + ': ' + (names.length ? names.join('+') + ', ' : '') + (v ? V(v) + ' proti zemi' : 'bez napětí');
  }
  if (rhover.dev) { const g = rhover.dev, it = g.items.find(i => sim.meas[i.uid] || sim.motor[i.uid]) || g.main; return probe(it) || ((g.name || g.d.name) + (g.type === 'contactor' || g.type === 'relay' ? (sim.coil[ES.keyOf(g.main)] ? ': přitažený' : ': odpadlý') : '')); }
  return '';
}
const wlabel = c => R.WNAME[c] || c;
async function rRecolor() {
  if (sim || !doc.real.wires.length) return;
  const bad = R.colorCheck(doc, wnorm);
  if (!bad.length) { hint('Všechny vodiče už mají barvu podle ' + R.NORMS[wnorm].short + '.'); return; }
  if ((await ask('<h2>Přebarvit podle normy</h2><p>Podle normy <b>' + esc(R.NORMS[wnorm].name) + '</b> se změní barva ' + bad.length + ' z ' + doc.real.wires.length + ' vodičů. Funkce každého vodiče (L1, L2, L3, N, PE, řídicí obvod…) se určí ze zapojení.</p>', [['no', 'Zrušit'], ['ok', 'Přebarvit']])) !== 'ok') return;
  pushUndo(); for (const b of bad) doc.real.wires[b.i].c = b.want; rbad = null; touch(); render();
  hint('Přebarveno ' + bad.length + ' vodičů podle ' + R.NORMS[wnorm].short + '.');
}
async function rColorCheck() {
  const bad = R.colorCheck(doc, wnorm), sc = rScene();
  rbad = bad.length ? new Set(bad.map(b => b.i)) : null; render();
  if (!bad.length) { await ask('<h2>Kontrola barev vodičů</h2><p>Všech ' + doc.real.wires.length + ' vodičů má barvu podle normy <b>' + esc(R.NORMS[wnorm].name) + '</b>. ✔︎</p>', [['ok', 'OK']]); return; }
  const tn = k => { const t = sc.T.get(k); return t ? R.termName(t) : '?'; };
  const r = await ask('<h2>Kontrola barev vodičů</h2><p>Podle <b>' + esc(R.NORMS[wnorm].name) + '</b> má špatnou barvu ' + bad.length + ' z ' + doc.real.wires.length + ' vodičů (v realitě označené červeně):</p><p style="color:var(--text);max-height:240px;overflow:auto;font-size:12px">' +
    bad.slice(0, 40).map(b => { const w = doc.real.wires[b.i]; return esc(tn(w.a.join(':')) + ' – ' + tn(w.b.join(':'))) + ': ' + esc(wlabel(w.c)) + ' → <b>' + esc(wlabel(b.want)) + '</b> (' + esc(b.why) + ')'; }).join('<br>') + '</p>', [['ok', 'Zavřít'], ['fix', 'Opravit barvy']]);
  if (r === 'fix') { pushUndo(); for (const b of bad) doc.real.wires[b.i].c = b.want; rbad = null; touch(); render(); }
}
async function rFromSchema() {
  if (sim) return;
  const n = doc.real.wires.length;
  const pick = '<label>Barvy vodičů<select name="nm">' + Object.entries(R.NORMS).map(([k, v]) => '<option value="' + k + '"' + (k === (wnorm === '60445' && !n ? 'obvody' : wnorm) ? ' selected' : '') + '>' + esc(v.name) + '</option>').join('') + '</select></label>';
  if ((await ask('<h2>Zapojit podle schématu</h2><p>' + (n ? 'V realitě je už natažených ' + n + ' vodičů – nahradí se zapojením ze schématu. ' : '') + 'Vodiče se natáhnou mezi svorky přístrojů podle schématu.</p>' + pick + '<p><b>Přehledně</b> = každý spoj má jinou barvu (sousední spoje se nikdy nepletou), PE zůstává zelenožlutý a N modrý. Podle normy jsou fáze hnědá / černá / šedá a ovládací obvody jednobarevné.</p>', [['no', 'Zrušit'], ['ok', n ? 'Nahradit' : 'Zapojit']])) !== 'ok') return;
  const v = Object.fromEntries(new FormData(form)); if (v.nm && R.NORMS[v.nm]) { wnorm = v.nm; try { localStorage.setItem('es.wnorm', wnorm); } catch (e) {} const ns = $('#wnorm'); if (ns) ns.value = wnorm; }
  pushUndo(); doc.real.wires = R.wiresFromSchema(doc); { const f = R.wireFunc(doc); for (const w of doc.real.wires) w.c = R.normColor(doc, w, wnorm, f)[0]; } rcmp = null; rbad = null; touch(); render();
  hint('Nataženo ' + doc.real.wires.length + ' vodičů podle schématu, barvy: ' + R.NORMS[wnorm].name + '. Jinou volbu barev použijete v seznamu norem a „Přebarvit“.');
}
async function rToSchema() {
  if (sim) return;
  if ((await ask('<h2>Překreslit schéma podle reality</h2><p>Všechny vodiče ve schématu se smažou a nakreslí znovu podle vodičů v realitě (značky zůstanou na svých místech). Barva vodiče určí jeho typ: zelenožlutá = PE, světle modrá = N.</p>', [['no', 'Zrušit'], ['ok', 'Překreslit']])) !== 'ok') return;
  pushUndo(); const res = R.schemaFromReal(doc); touch();
  const bad = res.missing.length + res.extra.length;
  const r = await ask('<h2>Schéma překresleno</h2><p>Nakresleno ' + res.wires + ' úseků vodičů.' + (res.failed ? ' ' + res.failed + ' spojů se nepodařilo vést volnou cestou (jsou nakresleny přímo, zkontrolujte je).' : '') +
    (res.conflicts ? ' Na ' + res.conflicts + ' místech se svorky různých přístrojů ve schématu překrývají – rozmístěte je.' : '') + (bad ? ' Schéma se od reality liší v ' + bad + ' spojích.' : ' Zapojení schématu odpovídá realitě.') + '</p>', [['stay', 'Zůstat v realitě'], ['go', 'Zobrazit schéma']]);
  if (r === 'go') { setTab('schema'); fit(); } else render();
}
async function rCompare() {
  const c = R.compare(doc), pairs = [...c.missing.map(p => ['chybí', p]), ...c.extra.map(p => ['navíc', p])];
  rcmp = new Set(); for (const [, p] of pairs) for (const t of p) rcmp.add(t.key);
  render();
  if (!pairs.length) { rcmp = null; await ask('<h2>Porovnání se schématem</h2><p>Zapojení v realitě přesně odpovídá schématu. ✔︎</p>', [['ok', 'OK']]); render(); return; }
  await ask('<h2>Porovnání se schématem</h2><p>Nalezeno ' + pairs.length + ' rozdílů (svorky jsou v realitě označené červeně):</p><p style="color:var(--text);max-height:220px;overflow:auto">' +
    pairs.slice(0, 40).map(([k, p]) => (k === 'chybí' ? '✗ chybí spoj ' : '＋ spoj navíc ') + esc(R.termName(p[0])) + ' – ' + esc(R.termName(p[1]))).join('<br>') + '</p>', [['ok', 'OK']]);
  render();
}
function rExportPNG() {
  const sc = rScene(); if (!sc.devs.length) return;
  let b = null; for (const g of sc.devs) { const q = [g.x, g.y, g.x + g.w, g.y + g.h]; b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])] : q; }
  const m = 25, k = 5, c = document.createElement('canvas'); c.width = (b[2] - b[0] + 2 * m) * k; c.height = (b[3] - b[1] + 2 * m) * k;
  const x = c.getContext('2d'); x.fillStyle = '#d3d6db'; x.fillRect(0, 0, c.width, c.height); x.scale(k, k); x.translate(m - b[0], m - b[1]);
  R.drawScene(x, doc, sc, { sim });
  const u8 = unb64(c.toDataURL('image/png').split(',')[1]), name = fileName.replace(/\.cad$/i, '') + ' - realita.png';
  if (native) native.postMessage({ cmd: 'export', name, data: b64(u8) }); else webSave(name, u8, 'image/png', [{ description: 'Obrázek PNG', accept: { 'image/png': ['.png'] } }]);
}
function realIcon(t) {
  if (t.kind === 'wire') return c => R.drawWire(c, R.wirePts({ x: 16, y: 76, dir: [0, -1] }, { x: 80, y: 20, dir: [0, 1] }), wcol === 'auto' ? '#7a4a22' : wcol, false);
  return c => { const g = R.presetDevice(t.types, ''), s = 88 / Math.max(g.w, g.h); c.translate(48 - g.w * s / 2, 48 - g.h * s / 2); c.scale(s, s); R.drawDevice(c, g, { icon: true }); };
}
function buildRealPalette(bodyOnly) {
  const pal = $('#rpalette'); let body = pal.querySelector('.palbody');
  if (!bodyOnly || !body) { pal.innerHTML = ''; body = palHead(pal); } else body.innerHTML = '';
  const section = (name, norm) => { const h = secHead(name, norm); h.onclick = () => h.classList.toggle('closed'); const d = document.createElement('div'); d.className = 'items'; body.append(h, d); return d; };
  const tb = (box, title, t, content) => { const b = document.createElement('button'); b.className = 'tool'; b.title = title; b._rt = t; if (typeof content === 'string') { b.classList.add('text'); b.textContent = content; } else b.append(content); b.onclick = () => rSetTool(Object.assign({}, t)); box.append(b); return b; };
  const drawW = () => { if (!rWireCanvas) return; const c = ES.themeCtx(rWireCanvas.getContext('2d')); c.themed = false; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 48, 48); c.scale(0.5, 0.5); realIcon({ kind: 'wire' })(c); drawLastBtns(); };
  drawW();
  const q = fold(pq.trim());
  const sw = q ? null : section('Barva vodiče', 'A = automaticky podle normy');
  if (sw) for (const [c, n] of [['auto', 'Auto – barva podle normy a zapojení'], ...R.WCOL]) {
    const b = document.createElement('button'); b.className = 'swatch' + (c === wcol ? ' active' : '') + (c === 'auto' ? ' auto' : ''); b.title = n;
    if (c === 'auto') b.textContent = 'A';
    b.style.background = c === 'auto' ? 'conic-gradient(#7a4a22 0 20%, #1b1b1b 0 40%, #8d8d8d 0 60%, #2f80ed 0 80%, #2f9e44 0)' : c === 'gnye' ? 'repeating-linear-gradient(45deg,#2f9e44 0 6px,#f3d21c 6px 12px)' : c;
    b.onclick = () => { wcol = c; pal.querySelectorAll('.swatch').forEach(x => x.classList.toggle('active', x === b)); drawW(); if (rwsel >= 0 && !sim) { pushUndo(); const w = doc.real.wires[rwsel]; w.c = c === 'auto' ? R.normColor(doc, w, wnorm)[0] : c; rbad = null; touch(); render(); } else if (rtool.kind !== 'wire') rSetTool({ kind: 'wire', name: 'wire' }); };
    sw.append(b);
  }
  let found = 0;
  for (const [cat, list, set, norm] of R.PRESETS) {
    if (!q && (set || 'ind') !== pset) continue;
    const cm = q && fold(cat).includes(q), items = q ? list.filter(([name]) => cm || fold(name).includes(q)) : list;
    if (!items.length) continue;
    const other = q && (set || 'ind') !== pset ? ' · ' + SETS.find(x => x[0] === (set || 'ind'))[1] : '';
    const box = section(cat + other, q ? '' : norm);
    for (const [name, types] of items) {
      const c = document.createElement('canvas'); c.width = c.height = 96; realIcon({ types })(c.getContext('2d'));
      palHoverOn(tb(box, name, { kind: 'place', name, types }, c), types[0]); found++;
    }
  }
  if (!q && pset === 'el') body.append(palNote('Elektrotechnika a desky Arduino jsou zatím jen ve schématu – přepněte na záložku Schéma. V realitě se elektronické součástky propojují podle schématu.'));
  if (q && !found) body.append(palNote('Nic nenalezeno.'));
  document.querySelectorAll('#rpalette .tool, #tbr .tbt').forEach(b => b.classList.toggle('active', !!b._rt && b._rt.kind === rtool.kind && b._rt.name === rtool.name));
}

// ------------------------------------------------------------ start
window.ESApp = {
  cmd, isDirty: () => dirty, setTab: t => setTab(t),
  loadFile: async (name, data, path) => { if (await confirmDiscard()) loadBytes(name, unb64(data), path); },
  saved: (name, path) => { fileName = name; filePath = path; dirty = false; title(); },
  _debug: () => ({ doc, sim, view, rview, mode, hit, simTarget, setTool, sel }),
};
$('#autort').classList.toggle('on', autoRoute);
(window.ES_EXAMPLES || []).forEach((ex, i) => { const o = document.createElement('option'); o.value = i; o.textContent = ex.title; $('#examples').append(o); });
// ------------------------------------------------------------ plošný spoj (DPS)
const P = ES.PCB, pview = { s: 6, ox: 40, oy: 40, fitted: false };
let preal = false, phoverFp = null, ptool = 'select', psel = new Set(), ptsel = -1, pdrag = null, pdraft = null, phover = null, pbottom = false, pbcache = { ver: -1 }, pmouse = { x: 0, y: 0 };
const PHINT = {
  select: 'DPS: táhnutím přesunete součástku (spoje se k ní dopočítají), R otočí, dvojklik = rozteč vývodů a vrták. Klik na spoj ho vybere, ⌫ smaže. Žluté čáry = spoje, které ještě nejsou vedené.',
  track: 'Ruční spoj: klepněte na plošku a pak na druhou plošku stejného spoje – cesta se najde sama po straně spojů. Esc = zpět na výběr.',
  jumper: 'Drátová propojka: klepněte na dvě plošky stejného spoje. Propojka se osadí ze strany součástek tam, kde po jedné vrstvě nejde spoj vést.',
};
function pScene() {
  if (pbcache.ver !== ver) {

    P.sync(doc); const n = P.validate(doc);
    if (doc.pcb._fresh) { delete doc.pcb._fresh; const r = P.autoplace(doc, { budget: 3500, fromSchema: false }); setTimeout(() => { pSyncBar(); hint('Deska ' + pSizeName() + ' – součástky rozmístěny a spoje natrasovány' + (r.failed ? ' (' + r.failed + ' spojů zbývá – posuňte součástky nebo klepněte na „Propojky“).' : '.') + ' Tažením součástky upravíte, spoje se dopočítají.'); }, 0); }
    const sc = P.scene(doc); pbcache = { ver, sc, rats: P.ratsnest(sc), bad: P.drc(sc) };
    if (n) hint('Schéma se změnilo – ' + n + ' spojů na desce už neodpovídalo zapojení a bylo odstraněno. Klepněte na „Trasovat“.');
  }
  return pbcache.sc;
}
function pToWorld(e) { const r = cv.getBoundingClientRect(); let x = (e.clientX - r.left - pview.ox) / pview.s; const y = (e.clientY - r.top - pview.oy) / pview.s; if (pbottom && doc.pcb) x = doc.pcb.W - x; return [x, y]; }
function pFit() {
  const r = stage.getBoundingClientRect(), sc = pScene(); let x0 = 0, y0 = 0, x1 = doc.pcb.W, y1 = doc.pcb.H;
  for (const f of sc.fps) { x0 = Math.min(x0, f.x - f.w); y0 = Math.min(y0, f.y - f.h); x1 = Math.max(x1, f.x + f.w); y1 = Math.max(y1, f.y + f.h); }
  pview.s = Math.max(1.5, Math.min(40, Math.min((r.width - 40) / (x1 - x0), (r.height - 40) / (y1 - y0))));
  pview.ox = (r.width - (x0 + x1) * pview.s) / 2; pview.oy = (r.height - (y0 + y1) * pview.s) / 2; pview.fitted = true; render();
}
function renderPCB() {
  const dpr = window.devicePixelRatio || 1, W = cv.width / dpr, H = cv.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#2b2d31'; ctx.fillRect(0, 0, W, H);
  const sc = pScene(); ctx.translate(pview.ox, pview.oy); ctx.scale(pview.s, pview.s);
  P.draw(ctx, sc, { sel: psel, tsel: ptsel, rats: pbcache.rats, bad: pbcache.bad, bottom: pbottom, real: preal, hoverPad: phover, hoverFp: phoverFp, pins: pview.s > 14 });
  if (pdraft) { ctx.save(); if (pbottom) { ctx.translate(doc.pcb.W, 0); ctx.scale(-1, 1); } ctx.strokeStyle = ptool === 'jumper' ? '#e0e0e0' : '#4c9bff'; ctx.lineWidth = 0.4; ctx.setLineDash([1, 0.7]); ctx.beginPath(); ctx.moveTo(pdraft.x, pdraft.y); ctx.lineTo(pmouse.x, pmouse.y); ctx.stroke(); ctx.restore(); }
  const out = sc.fps.filter(f => f.abs.some(q => q.x - q.r < 0 || q.y - q.r < 0 || q.x + q.r > doc.pcb.W || q.y + q.r > doc.pcb.H)).length;
  $('#pos').textContent = 'x ' + pmouse.x.toFixed(2).replace('.', ',') + '  y ' + pmouse.y.toFixed(2).replace('.', ',') + ' mm   ' + doc.pcb.W + '×' + doc.pcb.H + ' mm   nevedené: ' + pbcache.rats.length + (pbcache.bad.length ? '   ⚠ mezery: ' + pbcache.bad.length : '') + (out ? '   ⚠ mimo desku: ' + out : '') + (pbottom ? '   pohled zespodu' : '');
}
function pPadAt(x, y) { const sc = pScene(); let best = null, bd = Infinity; for (const q of sc.pads) { const d = Math.hypot(q.x - x, q.y - y); if (d <= q.r + 0.5 && d < bd) { bd = d; best = q; } } return best; }
function pFpAt(x, y) { const sc = pScene(); for (let i = sc.fps.length - 1; i >= 0; i--) { const f = sc.fps[i], [lx, ly] = P.rotP(x - f.x, y - f.y, (4 - f.r) & 3); const b = f.box, bw = b.type === 'circle' ? 2 * b.r : b.w || 0, bh = b.type === 'circle' ? 2 * b.r : b.h || 0; if (Math.abs(lx) <= Math.max(f.w, bw) / 2 + 0.4 && Math.abs(ly) <= Math.max(f.h, bh) / 2 + 0.4) return f; } return null; }
function pTrackAt(x, y) { const T = doc.pcb.tracks; for (let k = T.length - 1; k >= 0; k--) { const t = T[k]; if (t.j) { const a = t.pts[0], b = t.pts[t.pts.length - 1]; if (P.segPt(x, y, a[0], a[1], b[0], b[1]) < 0.6) return k; } else if (P.trackNear(t, x, y, (t.w || doc.pcb.tw) / 2 + 0.3)) return k; } return -1; }
function pSetTool(t) { ptool = t; pdraft = null; document.querySelectorAll('#tbp .tbt').forEach(b => b.classList.toggle('active', b.dataset.pt === t)); cv.style.cursor = t === 'select' ? 'default' : 'crosshair'; if (mode === 'pcb') { hint(PHINT[t]); render(); } }
// po přesunu / otočení součástek: odpojit jejich spoje a dopočítat je znovu
function pAfterMove(uids) {
  const had = doc.pcb.tracks.some(t => !t.j);
  P.detach(doc, uids); P.validate(doc);
  if (had) { const r = P.autoroute(doc, { budget: 900 }); hint(r.failed ? 'Spoje dopočítány, ' + r.failed + ' se nepodařilo vést – posuňte součástky nebo doplňte propojky.' : 'Spoje k přesunuté součástce dopočítány.'); }
  touch(); render();
}
function pDown(e) {
  const [x, y] = pToWorld(e); pmouse.x = x; pmouse.y = y;
  if (e.button === 1 || spaceDown) { pdrag = { kind: 'pan', cx: e.clientX, cy: e.clientY }; return; }
  if (e.button !== 0) return;
  if (ptool !== 'select') {
    const q = pPadAt(x, y); if (!q) { pdraft = null; render(); return; }
    if (!pdraft) { if (!q.net) { hint('Tato ploška není ve schématu zapojená.'); return; } pdraft = q; render(); return; }
    if (q === pdraft) { pdraft = null; render(); return; }
    if (q.net !== pdraft.net) { hint('Plošky patří k různým spojům – spojit lze jen to, co je spojené ve schématu (jinak by vznikl zkrat).'); return; }
    pushUndo();
    if (ptool === 'jumper') { doc.pcb.tracks.push({ j: true, pts: [[pdraft.x, pdraft.y], [q.x, q.y]] }); hint('Propojka přidána (strana součástek).'); }
    else if (!P.routePair(doc, pdraft, q)) { undoStack.pop(); hint('Cestu po jedné vrstvě se nepodařilo najít – zkuste posunout součástky, smazat překážející spoj, nebo použijte propojku.'); pdraft = null; render(); return; }
    else hint('Spoj veden.');
    pdraft = null; touch(); render(); return;
  }
  const q = pPadAt(x, y), body = q ? null : pFpAt(x, y), small = body && body.w * body.h < 200, f = q ? q.fp : small ? body : null, k = f ? -1 : pTrackAt(x, y), g = f || (k < 0 ? body : null);
  if (g) {
    ptsel = -1;
    if (e.shiftKey) { psel.has(g.it.uid) ? psel.delete(g.it.uid) : psel.add(g.it.uid); } else if (!psel.has(g.it.uid)) psel = new Set([g.it.uid]);
    pdrag = { kind: 'move', x0: x, y0: y, dx: 0, dy: 0, moved: false, start: new Map([...psel].map(u => [u, doc.pcb.pos[u].slice()])) };
  } else if (k >= 0) { ptsel = k; psel = new Set(); hint('Vybraný spoj – ⌫ ho smaže. Klepnutím na „Trasovat“ se chybějící spoje vedou znovu.'); }
  else { psel = new Set(); ptsel = -1; pdrag = { kind: 'pan', cx: e.clientX, cy: e.clientY }; }
  render();
}
function pMove(e) {
  const [x, y] = pToWorld(e); pmouse.x = x; pmouse.y = y;
  if (pdrag && pdrag.kind === 'pan') { pview.ox += e.clientX - pdrag.cx; pview.oy += e.clientY - pdrag.cy; pdrag.cx = e.clientX; pdrag.cy = e.clientY; render(); return; }
  if (pdrag && pdrag.kind === 'move') {
    const dx = Math.round((x - pdrag.x0) / P.G) * P.G, dy = Math.round((y - pdrag.y0) / P.G) * P.G;
    if (dx !== pdrag.dx || dy !== pdrag.dy) {
      if (!pdrag.moved) { pushUndo(); pdrag.moved = true; }
      pdrag.dx = dx; pdrag.dy = dy;
      for (const [u, p0] of pdrag.start) doc.pcb.pos[u] = [Math.round((p0[0] + dx) * 1000) / 1000, Math.round((p0[1] + dy) * 1000) / 1000, p0[2]];
      ver++; render();
    }
    return;
  }
  if (e.target !== cv) return;
  const hf = pFpAt(x, y); if (hf !== phoverFp) { phoverFp = hf; render(); }
  const q = pPadAt(x, y); if (q !== phover) { phover = q; if (q && ptool === 'select') hint((q.fp.name) + ' · vývod ' + (q.lab || '') + (q.net ? ' · spoj ' + q.net.replace(/^N/, '#') : ' · nezapojený') + ' · vrták ⌀ ' + String(q.d).replace('.', ',') + ' mm'); }
  if (pdraft || q !== undefined) render();
}
function pUp() {
  const d = pdrag; pdrag = null; if (!d) return;
  if (d.kind === 'move' && d.moved) pAfterMove(new Set(d.start.keys()));
}
function pDbl(e) {
  const [x, y] = pToWorld(e), q = pPadAt(x, y), f = q ? q.fp : pFpAt(x, y); if (!f) return;
  const b = f.base, o = doc.pcb.fp[f.it.uid] || {}, num = v => String(v).replace('.', ',');
  let h = '<h2>' + esc(f.name) + ' – pouzdro na desce</h2><p>' + esc(ES.getDef(f.it.type).name) + ' · ' + esc(f.pkg) + '</p>';
  if (b.lay !== 'board') h += '<label>Rozteč vývodů (mm)<input name="p" type="number" step="0.01" min="0.5" max="80" value="' + (o.p || '') + '" placeholder="' + b.p + '" autofocus></label>';
  if (b.rs) h += '<label>Rozteč řad (mm)<input name="rs" type="number" step="0.01" min="1" max="80" value="' + (o.rs || '') + '" placeholder="' + b.rs + '"></label>';
  h += '<label>Vrták (mm)<input name="d" type="number" step="0.1" min="0.5" max="3.5" value="' + (o.d || '') + '" placeholder="' + b.d + '"></label>';
  h += '<p>Rozteč změřte posuvkou mezi středy vývodů skutečné součástky. Prázdné pole = výchozí hodnota (' + num(b.p) + ' mm' + (b.rs ? ', řady ' + num(b.rs) + ' mm' : '') + ', vrták ' + num(b.d) + ' mm). Běžné rozteče: 2,54 · 5,08 · 7,62 · 10,16 mm.</p>';
  ask(h, [['def', 'Výchozí'], ['no', 'Zrušit'], ['ok', 'Uložit']]).then(r => {
    if (r === 'no' || !r) return;
    const v = Object.fromEntries(new FormData(form)); pushUndo();
    const n = {}; if (r === 'ok') for (const k of ['p', 'rs', 'd']) { const z = parseFloat(String(v[k] || '').replace(',', '.')); if (z > 0) n[k] = z; }
    if (Object.keys(n).length) doc.pcb.fp[f.it.uid] = n; else delete doc.pcb.fp[f.it.uid];
    ver++; pAfterMove(new Set([f.it.uid]));
  });
}
function pRotate() {
  if (!psel.size) return; pushUndo();
  for (const u of psel) { const p = doc.pcb.pos[u]; if (p) p[2] = ((p[2] || 0) + 1) & 3; }
  ver++; pAfterMove(new Set(psel));
}
function pDelete() {
  if (ptsel >= 0) { pushUndo(); doc.pcb.tracks.splice(ptsel, 1); ptsel = -1; touch(); render(); hint('Spoj smazán.'); return; }
  if (psel.size) hint('Součástky na desce odpovídají schématu – smažete je ve schématu. Na desce je můžete přesouvat a otáčet.');
}
function pKey(e, k, mod) {
  if (k === 'escape') { if (pdraft) pdraft = null; else { psel = new Set(); ptsel = -1; pSetTool('select'); } render(); return; }
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); pDelete(); return; }
  if (k === 'r' && !mod) { pRotate(); return; }
  if (k === 't' && !mod) { pSetTool('track'); return; }
  if (k === 'j' && !mod) { pSetTool('jumper'); return; }
  if (k === 'v' && !mod) { pSetTool('select'); return; }
  if (k === 'a' && !mod) { pcmd('proute'); return; }
  if (k === 'p' && !mod) { pcmd('pjump'); return; }
  if (k === 'l' && !mod) { pcmd('pplace'); return; }
  if (k === 'b' && !mod) { pbottom = !pbottom; $('#pcbview').value = pbottom ? 'bottom' : preal ? 'real' : 'top'; render(); hint(pbottom ? 'Pohled zespodu (strana mědi).' : 'Pohled shora (strana součástek).'); return; }
  if (k === 'x' && !mod) { pcmd('pexport'); return; }
  if (k === 'enter' && psel.size === 1) { e.preventDefault(); const f = pScene().fps.find(f => psel.has(f.it.uid)); if (f) { const r = cv.getBoundingClientRect(), x = pbottom ? doc.pcb.W - f.x : f.x; pDbl({ clientX: r.left + pview.ox + x * pview.s, clientY: r.top + pview.oy + f.y * pview.s }); } return; }
  if (k.startsWith('arrow') && psel.size) { e.preventDefault(); pushUndo(); const st = e.shiftKey ? 2 * P.IN : P.G, dx = k === 'arrowleft' ? -st : k === 'arrowright' ? st : 0, dy = k === 'arrowup' ? -st : k === 'arrowdown' ? st : 0;
    for (const u of psel) { const p = doc.pcb.pos[u]; p[0] = Math.round((p[0] + (pbottom ? -dx : dx)) * 1000) / 1000; p[1] = Math.round((p[1] + dy) * 1000) / 1000; } ver++; pAfterMove(new Set(psel)); }
}
async function pcmd(c) {
  pScene();
  switch (c) {
    case 'delete': case 'cut': pDelete(); return;
    case 'rotate': pRotate(); return;
    case 'fit': pFit(); return;
    case 'png': case 'pexport': pExport(); return;
    case 'pplace': {
      pushUndo(); hint('Rovnám součástky do řad a hledám rozmístění s co nejméně nevedenými spoji…'); await new Promise(r => setTimeout(r, 20));
      const r = P.autoplace(doc, { budget: 8000, seed: (Math.random() * 1e9) | 0, fromSchema: false }); touch(); pFit();
      hint('Součástky srovnány do řad a spoje natrasovány (' + r.tries + ' variant, ' + (r.ms / 1000).toFixed(1).replace('.', ',') + ' s)' + (r.failed ? ' – ' + r.failed + ' spojů zbývá (žluté čáry): klepněte znovu na „Rozmístit“ (jiná varianta), zvětšete desku, nebo „Propojky“.' : ' – všechny spoje vedené po jedné vrstvě.'));
      return;
    }
    case 'proute': {
      pushUndo(); hint('Trasuji…'); await new Promise(r => setTimeout(r, 20));
      const r = P.autoroute(doc, { budget: 3000 }); touch(); render();
      hint(r.failed ? 'Vedeno ' + (pbcache.sc ? '' : '') + 'všechno kromě ' + r.failed + ' spojů (žluté čáry). Posuňte součástky, zvětšete desku, nebo klepněte na „Propojky“.' : 'Hotovo – všechny spoje vedené po jedné vrstvě (' + r.ms + ' ms). Motiv k vyleptání: „Export k leptání…“.');
      return;
    }
    case 'pjump': { pushUndo(); const n = P.addJumpers(doc); touch(); render(); hint(n ? 'Doplněno ' + n + ' drátových propojek (čárkovaně, osadí se ze strany součástek).' : 'Všechny spoje jsou vedené, propojky nejsou potřeba.'); return; }
    case 'pclear': pushUndo(); doc.pcb.tracks = []; ptsel = -1; touch(); render(); hint('Všechny spoje smazány.'); return;
  }
}
async function pExport() {
  const sc = pScene();
  if (!sc.fps.length) { hint('Na desce nejsou žádné součástky – DPS se kreslí ze součástek kategorie Elektrotechnika.'); return; }
  const warn = (pbcache.rats.length ? '<p style="color:#d92b2b">⚠ Nevedené spoje: ' + pbcache.rats.length + ' – doplňte je, nebo použijte propojky.</p>' : '') + (pbcache.bad.length ? '<p style="color:#d92b2b">⚠ Příliš malé izolační mezery: ' + pbcache.bad.length + ' (červené kroužky).</p>' : '');
  const sh = P.shortedPins(sc), warn3 = sh.length ? '<p style="color:#d92b2b">⚠ Spojené vývody už ve schématu: ' + sh.map(x => '<b>' + esc(x.name) + '</b> ' + esc(x.pins.join(' + '))).join(', ') + '. Na desce jsou proto propojené mědí – opravte zapojení ve schématu (vodič vedený přes svorku, překřížené vývody).</p>' : '';
  const nbad = P.drc(sc).length, gm0 = P.growMap(sc, 0).minGap;
  if (nbad || gm0 < 0.3) {
    const r = await ask('<h2>Export k leptání</h2><p style="color:#d92b2b">⚠ Na desce je ' + Math.max(1, nbad) + ' míst s příliš malou izolační mezerou (červené kroužky) – spoj vede příliš blízko cizí plošky nebo cizího spoje. Po vyleptání by se tam kontakty spojily.</p>' + warn3 + '<p><b>Opravit</b> smaže takové spoje a znovu je natrasuje s předepsanou mezerou; co nepůjde vést, zůstane jako nevedený spoj (žlutá čára) – doplníte propojkou.</p>', [['no', 'Zrušit'], ['go', 'Exportovat i tak'], ['fix', 'Opravit']]);
    if (r === 'fix') { pushUndo(); const f = P.fixClearance(doc, 4000); touch(); render(); hint('Opraveno: ' + f.removed + ' spojů přetrasováno' + (f.failed ? ', ' + f.failed + ' nevedených (doplňte propojkou)' : '') + (f.bad ? ', ⚠ zbývá ' + f.bad + ' míst' : ', mezery v pořádku') + '.'); return; }
    if (r !== 'go') return;
  }
  const gm = gm0, warn2 = gm < 0.4 ? '<p style="color:#d92b2b">⚠ Nejmenší mezera mezi mědí různých spojů je jen ' + String(Math.round(gm * 100) / 100).replace('.', ',') + ' mm – při nažehlení se může slít. Odsuňte spoj nebo zvolte užší spoje.</p>' : '';
  ask('<h2>Export k leptání</h2>' + warn + warn2 + warn3 +
    '<label>Výstup<select name="k"><option value="cu">Měď – motiv k leptání</option><option value="silk">Osazovací plán</option><option value="drill">Vrtací plán</option><option value="all">Vše (měď, osazovací a vrtací plán, kusovník)</option><option value="bom">Kusovník (text)</option></select></label>' +
    '<label>Zrcadlit<input type="checkbox" name="m" style="width:auto"></label>' +
    '<label>Rezerva na podleptání<select name="g"><option value="0">bez přídavku</option><option value="0.1" selected>+0,1 mm (doporučeno)</option><option value="0.2">+0,2 mm (slabší toner)</option></select></label>' +
    '<p><b>Tonerový přenos:</b> tiskněte laserovou tiskárnou na lesklý (křídový) papír, v nastavení tiskárny zapněte <b>nejvyšší sytost / tmavost</b>, vypněte úsporu toneru a tiskněte černobíle. Motiv mědi je čistě černý bez šedých okrajů; přídavek rozšíří spoje a plošky, aby je kyselina na okrajích nepodleptala – jen tam, kde k sousední mědi zůstane aspoň 0,5 mm (plošky ani spoje se nikdy neslijí).' + (Math.min(...doc.pcb.tracks.filter(t => !t.j).map(t => t.w || doc.pcb.tw), doc.pcb.tw) < 0.8 ? ' Spoje 0,6 mm jsou na hraně – pro nažehlení raději šířku spojů 0,8 mm a víc.' : '') + '</p>' +
    '<p><b>Tisknout…</b> vytiskne vybranou část přímo z aplikace (u „Vše“ každou na vlastní stránku). Soubor SVG i tisk jsou v měřítku 1 : 1 – v tiskovém dialogu nechte měřítko 100 % (bez „přizpůsobit stránce“) a ověřte pravítkem rozměr desky ' + doc.pcb.W + ' × ' + doc.pcb.H + ' mm. Motiv je kreslený z pohledu ze strany součástek: pro nažehlení toneru i fotocestu s fólií položenou potiskem na desku tiskněte <b>bez zrcadlení</b>. Zrcadlení zapněte, jen když fólii pokládáte potiskem nahoru. Bílé tečky uprostřed plošek označují středy děr pro vrtání.</p>',
    [['no', 'Zrušit'], ['print', 'Tisknout…'], ['ok', 'Uložit']]).then(r => {
    if (r !== 'ok' && r !== 'print') return;
    const v = Object.fromEntries(new FormData(form)), base = fileName.replace(/\.cad$/i, '');
    if (r === 'print' || v.k === 'all') {
      const pages = v.k === 'all' ? ['cu', 'silk', 'drill', 'bom'] : [v.k], html = pcbPrintHTML(pages, !!v.m, base, +v.g || 0);
      if (r === 'print') { printHTML(html, base + ' – DPS'); return; }
      return saveOut(base + ' - DPS k tisku.html', encodeText(html), 'text/html', 'Stránka HTML', '.html');
    }
    if (v.k === 'bom') {
      const t = 'Kusovník – ' + base + '\nDeska ' + doc.pcb.W + ' × ' + doc.pcb.H + ' mm, jednostranná\n\n' + P.bom(doc).map(b => b.refs.length + '×  ' + b.name + (b.val ? ' ' + b.val : '') + '  (' + b.pkg + ')  ' + b.refs.join(', ')).join('\n') + '\n';
      return saveOut(base + ' - kusovnik.txt', encodeText(t), 'text/plain', 'Text', '.txt');
    }
    const s = P.svg(doc, v.k, !!v.m, +v.g || 0), nm = base + ' - DPS ' + { cu: 'med' + (v.m ? ' zrcadlene' : ''), silk: 'osazovaci plan', drill: 'vrtani' }[v.k] + '.svg';
    saveOut(nm, encodeText(s), 'image/svg+xml', 'Obrázek SVG', '.svg');
  });
}
// tisk přímo z aplikace (bez dalšího programu): DPS v měřítku 1 : 1, každá část na vlastní stránce
function bomHTML(base) {
  return '<h1>Kusovník – ' + esc(base) + '</h1><p>Deska ' + doc.pcb.W + ' × ' + doc.pcb.H + ' mm, jednostranná</p><table><tr><th>Ks</th><th>Součástka</th><th>Hodnota</th><th>Pouzdro</th><th>Označení</th></tr>' +
    P.bom(doc).map(b => '<tr><td>' + b.refs.length + '</td><td>' + esc(b.name) + '</td><td>' + esc(b.val) + '</td><td>' + esc(b.pkg) + '</td><td>' + esc(b.refs.join(', ')) + '</td></tr>').join('') + '</table>';
}
function pcbPrintHTML(pages, mirror, base, grow) {
  const body = pages.map(k => '<section>' + (k === 'bom' ? bomHTML(base) : P.svg(doc, k, mirror && k === 'cu', grow).replace(/^<\?xml[^>]*>\s*/, '')) + '</section>').join('');
  return '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(base) + ' – DPS</title><style>@page { margin: 10mm; } html, body { margin: 0; background: #fff; color: #000; font: 11pt -apple-system, Helvetica, Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; } svg { shape-rendering: geometricPrecision; }' +
    ' section { page-break-after: always; break-after: page; } section:last-child { page-break-after: auto; break-after: auto; } svg { display: block; }' +
    ' table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #999; padding: 3px 6px; text-align: left; font-size: 10pt; } h1 { font-size: 15pt; margin: 0 0 4px; }</style></head><body>' + body + '</body></html>';
}
function printHTML(html, title) {
  if (native) { native.postMessage({ cmd: 'print', html, name: title || 'ElectroSchool' }); return; }
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  f.onload = () => { setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { hint('Tisk se nepodařilo spustit: ' + e.message); } setTimeout(() => f.remove(), 60000); }, 150); };
  f.srcdoc = html; document.body.append(f);
}
// tisk schématu nebo reality (obrázek přes celou šířku stránky)
function printView() {
  if (mode === 'pcb') { pExport(); return; }
  const th = Object.assign({}, ES.THEME); ES.THEME.dark = false; ES.THEME.print = mode !== 'real'; // tisk: maximální kontrast (realita zůstává barevná jako fotka)
  try { printView2(); } finally { Object.assign(ES.THEME, th); }
}
function printView2() {
  let c;
  if (mode === 'dist') { c = dExportCanvas(6, true); if (!c) return; }
  else   if (mode === 'real') { const sc = rScene(); if (!sc.devs.length) return; let b = null; for (const g of sc.devs) { const q = [g.x, g.y, g.x + g.w, g.y + g.h]; b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])] : q; }
    const m = 25, k = 5; c = document.createElement('canvas'); c.width = (b[2] - b[0] + 2 * m) * k; c.height = (b[3] - b[1] + 2 * m) * k; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.scale(k, k); x.translate(m - b[0], m - b[1]); R.drawScene(x, doc, sc, { sim }); }
  else { const b = bounds(doc.items); if (!b) return; const m = 9, sc = 12; c = document.createElement('canvas'); c.width = (b[2] - b[0] + 2 * m) * sc; c.height = (b[3] - b[1] + 2 * m) * sc; const x = ES.themeCtx(c.getContext('2d')); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.scale(sc, sc); x.translate(m - b[0], m - b[1]); drawScene(x, { sim }); }
  const land = c.width > c.height, base = fileName.replace(/\.cad$/i, '');
  printHTML('<!doctype html><html><head><meta charset="utf-8"><title>' + esc(base) + '</title><style>@page { size: A4 ' + (land ? 'landscape' : 'portrait') + '; margin: 10mm; } html, body { margin: 0; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; } h1 { font: 600 12pt -apple-system, Helvetica, Arial, sans-serif; margin: 0 0 4mm; } img { width: 100%; max-height: ' + (land ? 170 : 255) + 'mm; object-fit: contain; display: block; }</style></head><body><h1>' + esc(base) + (mode === 'real' ? ' – realita' : '') + '</h1><img src="' + c.toDataURL('image/png') + '"></body></html>', base);
}
function saveOut(name, u8, mime, desc, ext) { if (native) native.postMessage({ cmd: 'export', name, data: b64(u8) }); else webSave(name, u8, mime, [{ description: desc, accept: { [mime]: [ext] } }]); }
function buildPcbBar() {
  const b = $('#tbp'); if (!b) return; b.innerHTML = '';
  [['select', '↖', 'Výběr a přesun součástek (V)'], ['track', '⌇', 'Ruční spoj mezi dvěma ploškami (T)'], ['jumper', '⌒', 'Drátová propojka (J)']].forEach(([k, i, t]) => {
    const e = document.createElement('button'); e.className = 'tbt'; e.dataset.pt = k; e.textContent = i; e.title = t; e.onclick = () => { pSetTool(k); e.blur(); }; b.append(e);
  });
  const sz = $('#pcbsize'); sz.innerHTML = Object.entries(P.SIZES).map(([k, v]) => '<option value="' + k + '">' + v.name + '</option>').join('') + '<option value="c">Vlastní rozměr…</option>';
  sz.onchange = () => {
    pScene(); const v = sz.value; sz.blur();
    if (v === 'c' || v === 'edit') { pCustomSize(); return; }
    pushUndo(); const s = P.SIZES[v]; Object.assign(doc.pcb, { size: v, W: s.W, H: s.H }); P.placeAll(doc); doc.pcb.tracks = []; touch(); pFit(); pSyncBar(); hint('Deska ' + s.name + ' – součástky rozmístěny znovu. Klepněte na „Trasovat“.');
  };
  const tw = $('#pcbw'); tw.innerHTML = P.WIDTHS.map(([w, n]) => '<option value="' + w + '">' + n + '</option>').join('');
  tw.onchange = () => { pScene(); doc.pcb.tw = +tw.value; touch(); hint('Šířka nových spojů ' + String(tw.value).replace('.', ',') + ' mm. Pro přetrasování smažte spoje a klepněte na „Trasovat“.'); tw.blur(); };
  const vw = $('#pcbview'); vw.onchange = () => { pbottom = vw.value === 'bottom'; preal = vw.value === 'real'; render(); vw.blur(); };
}
function pSizeName() { const p = doc.pcb; return p.size in P.SIZES && P.SIZES[p.size].W === p.W && P.SIZES[p.size].H === p.H ? P.SIZES[p.size].name : String(p.W).replace('.', ',') + ' × ' + String(p.H).replace('.', ',') + ' mm'; }
function pSyncBar() {
  if (!doc.pcb) return; const sz = $('#pcbsize'), o = sz.querySelector('option[value="c"]'), p = doc.pcb, preset = p.size in P.SIZES && P.SIZES[p.size].W === p.W && P.SIZES[p.size].H === p.H;
  o.textContent = preset ? 'Vlastní rozměr…' : 'Vlastní ' + pSizeName();
  let e = sz.querySelector('option[value="edit"]'); if (!preset && !e) { e = document.createElement('option'); e.value = 'edit'; e.textContent = 'Změnit vlastní rozměr…'; sz.append(e); } else if (preset && e) e.remove();
  sz.value = preset ? p.size : 'c'; $('#pcbw').value = String(p.tw || 0.8);
}
// vlastní rozměr desky: součástky zůstanou na místě, jen ty mimo desku se přesunou dovnitř
function pCustomSize() {
  const p = doc.pcb, num = v => String(v).replace('.', ',');
  ask('<h2>Vlastní rozměr desky</h2><label>Šířka (mm)<input name="w" type="number" step="0.5" min="15" max="300" value="' + p.W + '" autofocus></label><label>Výška (mm)<input name="h" type="number" step="0.5" min="15" max="300" value="' + p.H + '"></label>' +
    '<label>Rozmístit znovu<input type="checkbox" name="re" style="width:auto"></label><p>Rozměr 15–300 mm. Součástky zůstanou na svých místech, jen ty, které by byly mimo desku, se přesunou dovnitř. Běžné cuprextity: 50 × 50, 75 × 100, 100 × 160 mm.</p>',
    [['no', 'Zrušit'], ['ok', 'Použít']]).then(r => {
    if (r !== 'ok') { pSyncBar(); return; }
    const v = Object.fromEntries(new FormData(form)), f = x => Math.round(Math.max(15, Math.min(300, parseFloat(String(x).replace(',', '.')) || 0)) * 2) / 2;
    const W = f(v.w), H = f(v.h); if (!W || !H) { pSyncBar(); return; }
    pushUndo(); Object.assign(p, { size: 'c', W, H });
    let moved = 0;
    if (v.re) { P.placeAll(doc); p.tracks = []; }
    else {
      const sc = P.scene(doc), out = sc.fps.filter(fp => fp.abs.some(q => q.x - q.r < 1 || q.y - q.r < 1 || q.x + q.r > W - 1 || q.y + q.r > H - 1));
      if (out.length) { for (const fp of out) delete p.pos[fp.it.uid]; P.placeAll(doc, out); moved = out.length; P.detach(doc, new Set(out.map(fp => fp.it.uid))); }
      P.validate(doc);
      if (p.tracks.some(t => !t.j)) P.autoroute(doc, { budget: 1200 });
    }
    touch(); pFit(); pSyncBar();
    const left = v.re ? 0 : P.ratsnest(P.scene(doc)).length;
    hint('Deska ' + num(W) + ' × ' + num(H) + ' mm' + (v.re ? ' – součástky rozmístěny znovu, klepněte na „Trasovat“.' : (moved ? ' – ' + moved + ' součástek přesunuto dovnitř desky.' : '.') + (left ? ' ' + left + ' spojů zbývá vést – upravte polohy, klepněte na „Rozmístit“ nebo „Propojky“.' : '')));
  });
}


// ------------------------------------------------------------ přehled klávesových zkratek (? / F1 / ⌘/)
const KEYS = [
  ['Všude', [['?  ·  F1  ·  ⌘/', 'tento přehled zkratek'], ['⌘1 – ⌘5', 'Schéma / Realita / DPS / Rozvaděč / Kalkulačky'], ['⌘N · ⌘O · ⌘S · ⇧⌘S', 'nový · otevřít · uložit · uložit jako'], ['⌘Z · ⇧⌘Z (⌘Y)', 'zpět · znovu'], ['⌘E', 'export obrázku PNG'], ['⌘P', 'tisk (schéma, realita; v DPS motiv k leptání 1 : 1)'],
    ['⌘R  ·  F5', 'spustit / zastavit simulaci'], ['Esc', 'zrušit akci, zpět na výběr (v simulaci ji zastaví)'], ['F  ·  ⌘0', 'zobrazit vše'], ['+ / −  (⌘+ / ⌘−)', 'přiblížit / oddálit'], ['mezerník + tažení', 'posun pohledu'],
    ['/', 'hledat v paletě'], ['Q', 'přepnout poslední součástku / vodič ⇄ kurzor'], ['I', 'zapnout / vypnout informace o součástce'], ['U', 'animace proudu ve vodičích (Elektrotechnika, při simulaci)'], ['◐ (tlačítko)', 'světlý / tmavý motiv; pravé tlačítko nebo dlouhý stisk = automaticky podle systému']]],
  ['Schéma', [['V', 'výběr'], ['W · N · E', 'vodič fázový / nulový (N) / ochranný (PE)'], ['A', 'automatické vodiče zap / vyp'], ['P', 'přetrasovat všechny vodiče'], ['T', 'text'], ['R', 'otočit výběr (při vkládání otočí vkládanou součástku)'],
    ['Enter', 'vlastnosti vybrané součástky'], ['⌫ · Delete', 'smazat výběr'], ['⌘C · ⌘X · ⌘V · ⌘D', 'kopírovat · vyjmout · vložit · duplikovat'], ['⌘A', 'vybrat vše'], ['šipky · ⇧ + šipky', 'posun výběru o 1 / 5 kroků rastru'], ['⇧ + klik', 'přidat / odebrat z výběru']]],
  ['Realita', [['V · W', 'výběr · vodič'], ['0 – 9', 'barva vodiče (0 = automaticky podle normy)'], ['Enter', 'vlastnosti vybraného přístroje'], ['⌫', 'smazat (při kreslení vodiče poslední zlom)'], ['šipky', 'posun přístroje']]],
  ['Rozvaděč', [['klik · dvojklik · Enter', 'vybrat · upravit obvod / chránič / přívod'], ['⌫', 'smazat obvod (prázdnou skupinu)'], ['← →', 'přesunout obvod, i do sousední skupiny'], ['O', 'přidat obvod'], ['tažení', 'posun pohledu']]],
  ['DPS', [['V · T · J', 'výběr · ruční spoj · drátová propojka'], ['A', 'trasovat'], ['P', 'doplnit propojky'], ['L', 'rozmístit součástky'], ['R', 'otočit součástku'], ['B', 'pohled shora / zespodu'], ['X', 'export k leptání'], ['Enter', 'rozteč a vrták vybrané součástky'], ['⌫', 'smazat vybraný spoj'], ['šipky · ⇧ + šipky', 'posun o 1,27 / 5,08 mm']]],
];
function showKeys() {
  if (dlg.open) return;
  const mac = /Mac|iPad|iPhone/.test(navigator.platform) || native, fix = s => mac ? s : s.replace(/⌘/g, 'Ctrl+').replace(/⇧/g, 'Shift+');
  ask('<h2>Klávesové zkratky</h2><div class="keys">' + KEYS.map(([t, rows]) => '<h4>' + t + '</h4><table>' + rows.map(([k, d]) => '<tr><td><kbd>' + esc(fix(k)) + '</kbd></td><td>' + esc(d) + '</td></tr>').join('') + '</table>').join('') + '</div>', [['ok', 'Zavřít']]);
}
// ------------------------------------------------------------ informace o součástce
let infoHidden = (() => { try { return localStorage.getItem('es.info') === '0'; } catch (e) { return false; } })(), infoType = null;
function infoTarget() {
  if (sim) return null;
  if (mode === 'schema') { if (sel.size !== 1) return null; const it = doc.items.find(i => sel.has(i.uid)); return it && !ES.WIRE.has(it.type) && it.type !== ES.NODE ? it.type : null; }
  if (mode === 'real') { if (rsel.size !== 1) return null; const u = [...rsel][0], g = rsc && rsc.devs.find(d => d.uid === u); return g && g.items[0] ? g.items[0].type : null; }
  if (mode === 'pcb') { if (psel.size !== 1) return null; const u = [...psel][0], it = doc.items.find(i => i.uid === u); return it ? it.type : null; }
  return null;
}
let palHover = null; // součástka pod myší v paletě (informace ještě před umístěním)
const canHover = window.matchMedia && matchMedia('(hover: hover)').matches;
function palTarget() {
  if (palHover != null) return palHover;
  if (mode === 'schema' && tool.kind === 'place') return tool.type;
  if (mode === 'real' && rtool.kind === 'place' && rtool.types) return rtool.types[0];
  return infoTarget();
}
function infoHTML(e, close) {
  return (close ? '<button class="x" title="Skrýt informace (zapnete tlačítkem ⓘ)">×</button>' : '') + '<h3>' + esc(e.name) + '</h3>' +
    '<h4>K čemu slouží</h4><p>' + esc(e.what) + '</p><h4>Proč se používá</h4><p>' + esc(e.why) + '</p>' +
    (e.more.length ? '<p>' + e.more.map(esc).join(' ') + '</p>' : '') + '<h4>Příklady použití</h4><ul>' + e.ex.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' +
    (e.norm ? '<p class="norm">' + esc(e.norm) + '</p>' : '');
}
function updateInfo() {
  const btn = $('#infobtn'); if (btn) btn.classList.toggle('on', !infoHidden); syncFlowBtn();
  const I = window.ES_INFO;
  // DPS nemá paletu – plovoucí panel nad deskou
  const box = $('#info');
  if (box) {
    const t = mode === 'pcb' ? infoTarget() : null, e = t != null && I ? I.get(t) : null;
    if (!e || infoHidden) { box.hidden = true; infoType = null; }
    else if (infoType !== t || box.hidden) { infoType = t; box.hidden = false; box.innerHTML = infoHTML(e, true); box.querySelector('.x').onclick = () => setInfo(false); }
  }
  // levý panel (paleta schématu / reality)
  for (const id of ['#palette', '#rpalette']) {
    const pal = $(id); if (!pal) continue;
    let pb = pal.querySelector('.palinfo');
    if (!pb) { pb = document.createElement('div'); pb.className = 'palinfo'; pal.append(pb); pb._k = null; }
    const active = (id === '#palette' && mode === 'schema') || (id === '#rpalette' && mode === 'real');
    if (!active) continue;
    if (infoHidden) { pb.hidden = true; pb._k = null; continue; }
    pb.hidden = false;
    const t = palTarget(), e = t != null && I ? I.get(t) : null, k = e ? 't' + t : 'none';
    if (pb._k === k) continue;
    pb._k = k;
    pb.innerHTML = e ? infoHTML(e, true) : '<button class="x" title="Skrýt informace (zapnete tlačítkem ⓘ)">×</button><p class="empty">ⓘ Najeďte myší na součástku v paletě nebo ji vyberte – tady se zobrazí, k čemu slouží, proč se používá a příklady použití.</p>';
    pb.querySelector('.x').onclick = () => setInfo(false);
  }
}
function palHoverOn(b, type) { if (!canHover || type == null) return; b.addEventListener('mouseenter', () => { palHover = type; updateInfo(); }); b.addEventListener('mouseleave', () => { if (palHover === type) { palHover = null; updateInfo(); } }); }
function setInfo(on) { infoHidden = !on; try { localStorage.setItem('es.info', on ? '1' : '0'); } catch (e) {} infoType = null; updateInfo(); if (on) hint('Informace o součástce jsou v levém panelu: najeďte na součástku v paletě nebo ji vyberte (v DPS klepněte na součástku na desce).'); }
// záložky Schéma / Kalkulačky
function setTab(t) {
  if (t === mode) return;
  if (sim && t !== 'calc') simToggle(); // simulace běží buď podle schématu, nebo podle reality
  mode = t;
  document.body.classList.toggle('calc', t === 'calc'); document.body.classList.toggle('real', t === 'real'); document.body.classList.toggle('pcb', t === 'pcb'); document.body.classList.toggle('dist', t === 'dist');
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  if (t === 'calc') { window.ESCalc.build($('#calcview')); updateInfo(); return; }
  if (t === 'dist') { dPull(); buildDistPanel(true); hint(DHINT); cv.style.cursor = 'default'; if (!dview.fitted) dFit(); else render(); return; }
  if (t === 'pcb') { pScene(); pSyncBar(); pSetTool(ptool); const n = pbcache.sc.fps.length; hint(n ? PHINT.select : 'DPS (plošný spoj) se kreslí ze součástek kategorie Elektrotechnika – nakreslete schéma a vraťte se sem.'); if (!pview.fitted) pFit(); else render(); return; }
  hint(sim ? (t === 'real' ? RHINT.sim : HINTS.sim) : t === 'real' ? RHINT[rtool.kind] : HINTS[tool.kind]);
  if (t === 'real' && !rview.fitted) rFit(); else render();
}
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => { setTab(b.dataset.tab); b.blur(); }));
// ------------------------------------------------------------ rozvaděč – jednopólové schéma
const D = ES.Dist;
const dview = { s: 2, ox: 30, oy: 20, fitted: false };
let dsel = null, dcache = { ver: -1, d: null }, ddrag = null, dpanelKey = '';
const DHINT = 'Rozvaděč: klik = vybrat obvod / chránič / přívod, dvojklik nebo Enter = upravit, ⌫ = smazat, ← → = přesunout obvod. Tažení = posun, ⌘ + kolečko = zoom. Schéma se kreslí samo z popisu rozvaděče.';
// každá úprava rozvaděče se promítne do přístrojů v realitě a ve schématu (propojený rozvaděč: i přidání / odebrání přístrojů)
function dTouch() { if (doc.dist) { if (doc.dist.linked) ES.Dist.syncDevices(doc); else ES.Dist.syncToDoc(doc); } touch(); }
// při vstupu do záložky Rozvaděč: převzít změny z reality / schématu (přidané, odebrané, přesunuté přístroje)
function dPull() {
  const has = doc.items.some(it => ['breaker', 'rcd', 'fuse'].includes(ES.getDef(it.type).kind));
  if (!(doc.dist ? doc.dist.linked : has)) return;
  if (!has && doc.dist && !D.allCircs(doc.dist).length) return;
  const before = doc.dist ? JSON.stringify(doc.dist) : '', r = D.fromDoc(doc, doc.dist);
  if (JSON.stringify(r.dist) !== before) { doc.dist = r.dist; dview.fitted = false; touch(); }
}
function dEnsure() { if (!doc.dist) doc.dist = D.empty(); return doc.dist; }
function dData() { const d = doc.dist; if (!d) return null; if (dcache.ver !== ver || dcache.d !== d) dcache = { ver, d, L: D.layout(d), res: D.calc(d) }; return dcache; }
function dToWorld(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - dview.ox) / dview.s, (e.clientY - r.top - dview.oy) / dview.s]; }
function dFit() {
  const r = stage.getBoundingClientRect(), dd = dData(), W = dd ? dd.L.W : 400, H = dd ? dd.L.H : 300;
  dview.s = Math.max(0.5, Math.min(6, Math.min(r.width / (W + 40), r.height / (H + 40))));
  dview.ox = (r.width - W * dview.s) / 2; dview.oy = Math.max(16, (r.height - H * dview.s) / 2); dview.fitted = true; render();
}
function dFind(id) { const d = doc.dist; if (!d) return {}; for (const g of d.groups) { if (g.id === id) return { g }; const c = g.circs.find(c => c.id === id); if (c) return { g, c }; } return {}; }
function renderDist() {
  const dpr = window.devicePixelRatio || 1, W = cv.width / dpr, H = cv.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  const dd = dData();
  if (!dd) {
    ctx.fillStyle = '#6e6e73'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '600 16px -apple-system, Arial'; ctx.fillText('Rozvaděč zatím není nakreslený', W / 2, H / 2 - 14);
    ctx.font = '13px -apple-system, Arial'; ctx.fillText('Zvolte „Šablona…“ (byt, dům, dílna, chata), nebo „+ Obvod“.', W / 2, H / 2 + 10);
  } else {
    ctx.translate(dview.ox, dview.oy); ctx.scale(dview.s, dview.s);
    D.draw(ctx, doc.dist, dd.L, { res: dd.res, sel: dsel, shadow: true });
  }
  $('#pos').textContent = Math.round(dview.s * 50) + ' %';
  buildDistPanel();
}
// ---- levý panel: přehled rozvaděče, bilance fází, výsledky kontroly
function buildDistPanel(force) {
  const p = $('#dpanel'); if (!p) return;
  const key = ver + '|' + (doc.dist ? 1 : 0) + '|' + JSON.stringify(dsel);
  if (!force && key === dpanelKey) return; dpanelKey = key;
  const d = doc.dist, dd = dData(), F = D.fmt, top = p.scrollTop;
  let h = '<div class="palhead"><b class="dtitle">Jednopólové schéma</b></div>';
  if (!d) {
    h += '<p class="palnote">Schéma se kreslí samo z popisu rozvaděče: přívod → hlavní vypínač → proudové chrániče → obvody. Ke každému obvodu se spočítá proud, dovolené zatížení kabelu a úbytek napětí a zkontroluje se podle norem ČSN 33 2000.</p>';
    h += '<div class="dbtns"><button data-dc="dtpl" class="primary2">Šablona…</button><button data-dc="dadd">+ Obvod</button></div>';
  } else {
    const S = d.sup, ph3 = S.ph === 3, res = dd.res, on = (k, id) => dsel && dsel.kind === k && (!id || dsel.id === id) ? ' sel' : '';
    h += '<div class="drow dsupr' + on('sup') + '" data-k="sup"><span class="dno">⏚</span><span>Přívod ' + (ph3 ? '3×' : '1×') + S.mainCh + S.mainIn + ' A</span><small>' + esc((S.cabType || 'CYKY-J') + ' ' + (ph3 ? 5 : 3) + '×' + F(S.cs, 1)) + ' · ' + esc(S.net) + (S.spd ? ' · SPD ' + esc(S.spd) : '') + ' · vypínač ' + (d.mainSw || S.mainIn) + ' A</small></div>';
    let no = 0;
    d.groups.forEach(g => {
      const r = g.rcd;
      h += '<div class="dgrp' + on('group', g.id) + '" data-k="group" data-id="' + g.id + '"><span>' + (r ? (g.ref || '-FI' + D.rcdNo(d, g)) + ' · ' + r.In + ' A / ' + r.idn + ' mA · ' + r.poles + 'P ' + r.typ : 'Bez chrániče') + '</span><span>' + g.circs.length + '</span></div>';
      if (!g.circs.length) h += '<p class="palnote">Prázdná skupina – přidejte obvod.</p>';
      for (const c of g.circs) {
        no++; const cr = res.circ[c.id] || {}, k = D.KINDS[c.kind] || D.KINDS.other;
        h += '<div class="drow ' + (cr.lvl || '') + on('circ', c.id) + '" data-k="circ" data-id="' + c.id + '"><span class="dno">' + no + '</span><span>' + esc(c.name) + '</span><small>' + c.ch + c.In + ' · ' + esc(D.cores(c) + '×' + F(c.cs, 1)) + ' · ' + (c.ph === '3f' ? '3f' : ph3 ? c.ph : 'L') + ' · ' + F((+c.P || 0) / 1000, 2) + ' kW · ΔU ' + F(cr.dUt || 0, 1) + ' %</small></div>';
      }
    });
    h += '<div class="dbtns"><button data-dc="dadd">+ Obvod</button><button data-dc="dgrp">+ Chránič</button></div>';
    // bilance
    h += '<div class="dsum"><h4>Bilance</h4><p>Pi = ' + F(res.Pi / 1000, 1) + ' kW · β = ' + F(res.beta, 2) + ' · Pp = ' + F(res.Pp / 1000, 1) + ' kW<br>Ip = ' + F(res.Ip, 1) + ' A z ' + S.mainIn + ' A</p>';
    if (ph3) { const mx = Math.max(1, ...['L1', 'L2', 'L3'].map(x => res.kw[x])); for (const x of ['L1', 'L2', 'L3']) h += '<div class="dbar"><span>' + x + '</span><i style="width:' + Math.round(res.kw[x] / mx * 100) + '%"></i><span>' + F(res.kw[x] / 1000, 1) + ' kW</span></div>'; }
    h += '<h4>Kontrola ' + (res.nErr ? '– chyby ' + res.nErr : '') + (res.nWarn ? (res.nErr ? ', ' : '– ') + 'upozornění ' + res.nWarn : '') + '</h4>';
    if (!res.issues.length) h += '<p class="dok">✔ Bez chyb a upozornění.</p>';
    else h += '<ul class="diss">' + res.issues.map(i => '<li class="' + i.lvl + '"' + (i.id ? ' data-id="' + i.id + '"' : '') + '>' + esc(i.msg) + (i.norm ? '<small>' + esc(i.norm) + '</small>' : '') + '</li>').join('') + '</ul>';
    h += '<p class="dnote">Výuková pomůcka – hodnoty Iz jsou orientační (Cu, PVC, 30 °C), nenahrazuje projekt ani revizi.</p></div>';
  }
  p.innerHTML = h; p.scrollTop = top;
  p.querySelectorAll('[data-dc]').forEach(b => b.onclick = () => cmd(b.dataset.dc));
  p.querySelectorAll('[data-k]').forEach(el => el.onclick = () => { const k = el.dataset.k; dsel = k === 'sup' ? { kind: 'sup' } : { kind: k, id: el.dataset.id }; render(); dEdit(); });
  p.querySelectorAll('.diss li[data-id]').forEach(el => el.onclick = () => { dsel = { kind: 'circ', id: el.dataset.id }; render(); dScrollTo(el.dataset.id); });
}
function dScrollTo(id) { // posunout pohled na sloupec obvodu
  const dd = dData(); if (!dd) return; const col = dd.L.cols.find(c => c.c && c.c.id === id); if (!col) return;
  const r = stage.getBoundingClientRect(), sx = dview.ox + col.cx * dview.s; if (sx < 40 || sx > r.width - 40) { dview.ox = r.width / 2 - col.cx * dview.s; render(); }
}
// ---- myš
function dDown(e) {
  const [x, y] = dToWorld(e), dd = dData();
  const h = dd && e.button === 0 && !spaceDown ? D.hitTest(doc.dist, dd.L, x, y) : null;
  if (e.button === 0 && !spaceDown && JSON.stringify(h) !== JSON.stringify(dsel)) { dsel = h; render(); }
  ddrag = { cx: e.clientX, cy: e.clientY }; // tažení posouvá pohled (i když začne na obvodu)
}
function dMove(e) { if (!ddrag) return; cv.style.cursor = 'grabbing'; dview.ox += e.clientX - ddrag.cx; dview.oy += e.clientY - ddrag.cy; ddrag.cx = e.clientX; ddrag.cy = e.clientY; render(); }
function dUp() { ddrag = null; cv.style.cursor = 'default'; }
function dDbl(e) { const [x, y] = dToWorld(e), dd = dData(); const h = dd && D.hitTest(doc.dist, dd.L, x, y); if (h) { dsel = h; render(); dEdit(); } }
function dKey(e, k, mod) {
  if (mod) return;
  if (k === 'escape') { dsel = null; render(); return; }
  if (k === 'enter') { e.preventDefault(); dEdit(); return; }
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); dcmd('delete'); return; }
  if (k === 'arrowleft' || k === 'arrowright') { e.preventDefault(); dShift(k === 'arrowleft' ? -1 : 1); return; }
  if (k === 'o') { dcmd('dadd'); return; }
}
function dShift(dir) { // přesun obvodu doleva / doprava, i do sousední skupiny
  if (!dsel || dsel.kind !== 'circ') return; const d = doc.dist, { g, c } = dFind(dsel.id); if (!c) return;
  const gi = d.groups.indexOf(g), i = g.circs.indexOf(c); pushUndo();
  if (dir < 0 && i > 0) { g.circs.splice(i, 1); g.circs.splice(i - 1, 0, c); }
  else if (dir > 0 && i < g.circs.length - 1) { g.circs.splice(i, 1); g.circs.splice(i + 1, 0, c); }
  else if (dir < 0 && gi > 0) { g.circs.splice(i, 1); d.groups[gi - 1].circs.push(c); }
  else if (dir > 0 && gi < d.groups.length - 1) { g.circs.splice(i, 1); d.groups[gi + 1].circs.unshift(c); }
  else { undoStack.pop(); return; }
  D.moveDevice(doc, c.ref); dTouch(); render();
}
// ---- dialogy
const dOpt = (list, cur) => list.map(([v, t]) => '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
const dNum = (v, def) => { const z = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(z) ? z : def; };
function dEdit() {
  if (!dsel) return;
  if (dsel.kind === 'sup') return dEditSup();
  const { g, c } = dFind(dsel.id);
  if (c) return dEditCirc(c, g); if (g) return dEditGroup(g);
}
function dEditCirc(c, g) {
  const d = doc.dist, ph3 = d.sup.ph === 3, dd = dData(), r = dd.res.circ[c.id] || {}, F = D.fmt;
  const groups = d.groups.map((x, i) => [i, x.rcd ? 'za chráničem ' + (x.ref || '-FI' + D.rcdNo(d, x)) + ' (' + x.rcd.In + ' A / ' + x.rcd.idn + ' mA)' : 'bez chrániče (skupina ' + (i + 1) + ')']);
  const iss = dd.res.issues.filter(i => i.id === c.id);
  let h = '<h2>Obvod ' + r.no + ' – ' + esc(c.name) + '</h2>';
  h += '<label>Název<input name="name" value="' + esc(c.name) + '" autofocus></label>';
  h += '<label>Označení jističe<input name="ref" value="' + esc(c.ref || '') + '" placeholder="-FA' + r.no + ' (automaticky)"></label>';
  h += '<label>Druh<select name="kind">' + dOpt(D.KIND_ORDER.map(k => [k, D.KINDS[k].n]), c.kind) + '</select></label>';
  h += '<label>Příkon (W)<input name="P" type="number" min="0" step="50" value="' + (+c.P || 0) + '"></label>';
  h += '<label>Fáze<select name="ph">' + dOpt((ph3 ? [['L1', 'L1'], ['L2', 'L2'], ['L3', 'L3'], ['3f', 'třífázový (L1, L2, L3)']] : [['L1', 'L (jednofázový)']]), c.ph) + '</select></label>';
  h += '<label>Jistič<select name="In">' + dOpt(D.IN.filter(v => v <= 63).map(v => [v, v + ' A']), c.In) + '</select></label>';
  h += '<label>Charakteristika<select name="ch">' + dOpt([['B', 'B – běžné obvody'], ['C', 'C – motory, rozběhové proudy'], ['D', 'D – velké záběrné proudy'], ['gG', 'gG – pojistka']], c.ch) + '</select></label>';
  h += '<label>Kabel<input name="cabType" value="' + esc(c.cabType || 'CYKY-J') + '"></label>';
  h += '<label>Průřez<select name="cs">' + dOpt(D.CS.map(v => [v, F(v, 1) + ' mm²']), c.cs) + '</select></label>';
  h += '<label>Délka (m)<input name="len" type="number" min="0" step="1" value="' + (+c.len || 0) + '"></label>';
  h += '<label>Uložení<select name="method">' + dOpt(D.METHODS, c.method) + '</select></label>';
  h += '<label>Účiník cos φ<input name="cos" type="number" min="0.5" max="1" step="0.01" value="' + (+c.cos || 1) + '"></label>';
  h += '<label>Skupina<select name="grp">' + dOpt(groups, d.groups.indexOf(g)) + '</select></label>';
  h += '<p>Ib = ' + F(r.ib || 0, 1) + ' A · In = ' + c.In + ' A · Iz ≈ ' + F(r.iz || 0, 1) + ' A · ΔU = ' + F(r.dUt || 0, 2) + ' % (limit ' + (r.lim || 5) + ' %)</p>';
  if (iss.length) h += '<p class="dlgiss">' + iss.map(i => (i.lvl === 'err' ? '✖ ' : '⚠ ') + esc(i.msg.replace(/^Obvod \d+ \([^)]*\): /, '')) + (i.norm ? ' <i>(' + esc(i.norm) + ')</i>' : '')).join('<br>') + '</p>';
  ask(h, [['del', 'Smazat'], ['auto', 'Navrhnout jištění'], ['no', 'Zrušit'], ['ok', 'Uložit']]).then(res => {
    if (!res || res === 'no') return;
    pushUndo();
    if (res === 'del') { g.circs.splice(g.circs.indexOf(c), 1); dsel = null; dTouch(); render(); return; }
    const v = Object.fromEntries(new FormData(form)), oldKind = c.kind;
    c.name = String(v.name || '').trim() || D.KINDS[v.kind].n; c.ref = String(v.ref || '').replace(/[#*]/g, '').trim(); c.kind = v.kind; c.P = Math.max(0, dNum(v.P, c.P));
    c.ph = v.ph; c.In = dNum(v.In, c.In); c.ch = v.ch; c.cabType = String(v.cabType || 'CYKY-J').trim(); c.cs = dNum(v.cs, c.cs); c.len = Math.max(0, dNum(v.len, c.len)); c.method = v.method; c.cos = Math.min(1, Math.max(0.5, dNum(v.cos, 1)));
    if (c.kind !== oldKind && D.KINDS[c.kind].ph3 && ph3) c.ph = '3f';
    const ng = d.groups[+v.grp]; if (ng && ng !== g) { g.circs.splice(g.circs.indexOf(c), 1); ng.circs.push(c); }
    if (res === 'auto') D.design(d, c);
    dTouch(); render();
    if (res === 'auto') hint('Obvod ' + c.name + ': navrženo ' + c.ch + c.In + ', ' + D.cableTxt(c) + '.');
  });
}
function dEditGroup(g) {
  const d = doc.dist, r = g.rcd || D.newRcd(d);
  let h = '<h2>' + (g.rcd ? 'Proudový chránič ' + (g.ref || '-FI' + D.rcdNo(d, g)) : 'Skupina bez chrániče') + '</h2>';
  h += '<label>Chránič<select name="poles">' + dOpt([['0', 'bez chrániče'], ['2', '2P (1+N)'], ['4', '4P (3+N)']], g.rcd ? r.poles : 0) + '</select></label>';
  h += '<label>Jmenovitý proud<select name="In">' + dOpt([25, 40, 63, 80, 100].map(v => [v, v + ' A']), r.In) + '</select></label>';
  h += '<label>Reziduální proud IΔn<select name="idn">' + dOpt([[10, '10 mA'], [30, '30 mA – ochrana osob'], [100, '100 mA'], [300, '300 mA – ochrana před požárem']], r.idn) + '</select></label>';
  h += '<label>Typ<select name="typ">' + dOpt([['AC', 'AC – jen střídavý'], ['A', 'A – i pulzující (běžný)'], ['F', 'F – měniče, pračky'], ['B', 'B – i hladký DC (wallbox, FVE)']], r.typ) + '</select></label>';
  h += '<p>Zásuvkové obvody do 32 A musí být za chráničem 30 mA (ČSN 33 2000-4-41). Obvody rozdělte mezi více chráničů, aby porucha nevypnula vše.</p>';
  ask(h, [['del', 'Smazat skupinu'], ['add', '+ Obvod sem'], ['no', 'Zrušit'], ['ok', 'Uložit']]).then(res => {
    if (!res || res === 'no') return;
    pushUndo();
    if (res === 'del') {
      const i = d.groups.indexOf(g), other = d.groups[i - 1] || d.groups[i + 1];
      if (g.circs.length && other) other.circs.push(...g.circs);
      d.groups.splice(i, 1); dsel = null; dTouch(); render();
      if (g.circs.length) hint(other ? 'Skupina smazána, její obvody se přesunuly do sousední skupiny.' : 'Skupina i její obvody smazány.');
      return;
    }
    const v = Object.fromEntries(new FormData(form));
    g.rcd = v.poles === '0' ? null : { poles: +v.poles, In: +v.In, idn: +v.idn, typ: v.typ };
    dTouch();
    if (res === 'add') { dcmd('dadd', g); return; }
    render();
  });
}
function dEditSup() {
  const d = dEnsure(), S = d.sup, F = D.fmt;
  let h = '<h2>Přívod a hlavní vypínač</h2>';
  h += '<label>Označení<input name="name" value="' + esc(d.name || '') + '"></label>';
  h += '<label>Název rozvaděče<input name="title" value="' + esc(d.title || '') + '"></label>';
  h += '<label>Soustava<select name="ph">' + dOpt([[3, '3/N/PE AC 400/230 V (třífázová)'], [1, '1/N/PE AC 230 V (jednofázová)']], S.ph) + '</select></label>';
  h += '<label>Síť<select name="net">' + dOpt([['TN-C-S', 'TN-C-S (běžná přípojka)'], ['TN-S', 'TN-S'], ['TT', 'TT (vlastní uzemnění)']], S.net) + '</select></label>';
  h += '<label>Hlavní jistič<select name="mainIn">' + dOpt([10, 13, 16, 20, 25, 32, 40, 50, 63, 80, 100].map(v => [v, v + ' A']), S.mainIn) + '</select></label>';
  h += '<label>Charakteristika<select name="mainCh">' + dOpt([['B', 'B'], ['C', 'C']], S.mainCh) + '</select></label>';
  h += '<label>Elektroměr<select name="meter">' + dOpt([['1', 'ano'], ['0', 'ne (podružný rozvaděč)']], S.meter ? 1 : 0) + '</select></label>';
  h += '<label>Přívodní kabel<input name="cabType" value="' + esc(S.cabType || 'CYKY-J') + '"></label>';
  h += '<label>Průřez<select name="cs">' + dOpt(D.CS.map(v => [v, F(v, 1) + ' mm²']), S.cs) + '</select></label>';
  h += '<label>Délka (m)<input name="len" type="number" min="0" step="1" value="' + (+S.len || 0) + '"></label>';
  h += '<label>Uložení<select name="method">' + dOpt(D.METHODS, S.method) + '</select></label>';
  h += '<label>Hlavní vypínač<select name="mainSw">' + dOpt([25, 32, 40, 63, 80, 100, 125].map(v => [v, v + ' A']), d.mainSw || 40) + '</select></label>';
  h += '<label>Přepěťová ochrana<select name="spd">' + dOpt([['', 'žádná'], ['T2', 'typ 2'], ['T1+T2', 'typ 1+2 (budova s hromosvodem)']], S.spd || '') + '</select></label>';
  h += '<label>Soudobost β<input name="beta" type="number" min="0.1" max="1" step="0.05" value="' + (+S.beta || 0.6) + '"></label>';
  h += '<p>Soudobost β = podíl příkonu, který běží současně (byt obvykle 0,5–0,7, rodinný dům 0,4–0,6). Soudobý proud musí být menší než hlavní jistič.</p>';
  ask(h, [['no', 'Zrušit'], ['ok', 'Uložit']]).then(res => {
    if (res !== 'ok') return; pushUndo();
    const v = Object.fromEntries(new FormData(form)), oldPh = S.ph;
    d.name = String(v.name || '').trim(); d.title = String(v.title || '').trim(); S.ph = +v.ph; S.net = v.net; S.mainIn = +v.mainIn; S.mainCh = v.mainCh; S.meter = v.meter === '1';
    S.cabType = String(v.cabType || 'CYKY-J').trim(); S.cs = dNum(v.cs, S.cs); S.len = Math.max(0, dNum(v.len, S.len)); S.method = v.method; d.mainSw = +v.mainSw; S.spd = v.spd; S.beta = Math.min(1, Math.max(0.1, dNum(v.beta, 0.6)));
    if (S.ph !== oldPh) { for (const g of d.groups) if (g.rcd) g.rcd.poles = S.ph === 3 ? 4 : 2; D.balance(d); }
    dTouch(); render();
  });
}
async function dTemplate() {
  let h = '<h2>Rozvaděč ze šablony</h2><label>Šablona<select name="t">' + dOpt(D.TEMPLATES, 'byt') + '</select></label>';
  h += '<p>Šablona vytvoří přívod, chrániče a obvody, rozdělí je na fáze a navrhne jističe a průřezy. Pak upravte názvy, příkony a délky podle skutečnosti.' + (doc.dist && D.hasData(doc.dist) ? ' <b>Současný rozvaděč se nahradí</b> (lze vrátit ⌘Z).' : '') + '</p>';
  const r = await ask(h, [['no', 'Zrušit'], ['ok', 'Vytvořit']]); if (r !== 'ok') return;
  const v = Object.fromEntries(new FormData(form)); pushUndo(); doc.dist = D.template(v.t); dsel = null; dTouch(); dFit();
  const res = D.calc(doc.dist); hint('Vytvořeno: ' + D.allCircs(doc.dist).length + ' obvodů, kontrola: ' + (res.nErr ? res.nErr + ' chyb' : 'bez chyb') + (res.nWarn ? ', ' + res.nWarn + ' upozornění' : '') + '.');
}
function dIssues() {
  const dd = dData(); if (!dd) return;
  const res = dd.res;
  ask('<h2>Kontrola rozvaděče</h2><p>' + (res.nErr ? res.nErr + ' chyb' : 'Bez chyb') + (res.nWarn ? ', ' + res.nWarn + ' upozornění' : '') + '. Pravidla: Ib ≤ In ≤ Iz (ČSN 33 2000-4-43), úbytek napětí (ČSN 33 2000-5-52), chrániče 30 mA (ČSN 33 2000-4-41, -7-701), selektivita, rozdělení fází.</p>' +
    (res.issues.length ? '<ul class="diss dlg">' + res.issues.map(i => '<li class="' + i.lvl + '">' + esc(i.msg) + (i.norm ? '<small>' + esc(i.norm) + '</small>' : '') + '</li>').join('') + '</ul>' : '<p class="dok">✔ Vše v pořádku.</p>'), [['ok', 'Zavřít']]);
}
function dExportCanvas(k, contrast) {
  const dd = dData(); if (!dd) return null; k = k || 5;
  const c = document.createElement('canvas'); c.width = Math.ceil((dd.L.W + 30) * k); c.height = Math.ceil((dd.L.H + 30) * k);
  const x = contrast ? ES.themeCtx(c.getContext('2d')) : c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.scale(k, k); x.translate(15, 15); D.draw(x, doc.dist, dd.L, { res: dd.res }); return c;
}
async function dcmd(c, target) {
  const d = doc.dist;
  switch (c) {
    case 'fit': dFit(); return;
    case 'dtpl': dTemplate(); return;
    case 'dsup': dsel = { kind: 'sup' }; render(); dEditSup(); return;
    case 'dchk': dIssues(); return;
    case 'dimp': dImport(); return;
    case 'dgen': dGenerate(); return;
    case 'dlab': dLabels(); return;
    case 'png': { const cv2 = dExportCanvas(6); if (!cv2) return; const u8 = unb64(cv2.toDataURL('image/png').split(',')[1]); saveOut(fileName.replace(/\.cad$/i, '') + ' - jednopólové schéma.png', u8, 'image/png', 'Obrázek PNG', '.png'); return; }
    case 'delete': {
      if (!d || !dsel) return; const { g, c: cc } = dFind(dsel.id || ''); pushUndo();
      if (cc) { g.circs.splice(g.circs.indexOf(cc), 1); hint('Obvod „' + cc.name + '“ smazán.'); }
      else if (g && !g.circs.length) d.groups.splice(d.groups.indexOf(g), 1);
      else if (g) { undoStack.pop(); dEditGroup(g); return; } else { undoStack.pop(); return; }
      dsel = null; dTouch(); render(); return;
    }
    case 'dgrp': { const dd0 = dEnsure(); pushUndo(); const g = D.newGroup(dd0); g.ref = D.nextName(doc, '-FI'); dd0.groups.push(g); dsel = { kind: 'group', id: g.id }; dTouch(); dFit(); dEditGroup(g); return; }
    case 'dadd': {
      const dd0 = dEnsure(), fresh = !dd0.groups.length; pushUndo();
      if (fresh) dd0.groups.push(D.newGroup(dd0));
      let g = target || null;
      if (!g && dsel) { const f = dFind(dsel.id || ''); g = f.g || null; }
      if (!g) g = [...dd0.groups].reverse().find(x => x.rcd) || dd0.groups[dd0.groups.length - 1];
      const nc = D.newCirc('socket', 'Nový obvod'); nc.ref = D.nextName(doc, '-FA'); if (dd0.sup.ph === 3) { const r = D.calc(dd0); nc.ph = ['L1', 'L2', 'L3'].reduce((a, b) => r.kw[b] < r.kw[a] ? b : a); }
      const f = dsel && dFind(dsel.id || ''); if (f && f.c && f.g === g) g.circs.splice(g.circs.indexOf(f.c) + 1, 0, nc); else g.circs.push(nc);
      D.design(dd0, nc); dsel = { kind: 'circ', id: nc.id }; dTouch(); if (fresh || !dview.fitted) dFit(); else { render(); dScrollTo(nc.id); }
      dEditCirc(nc, g); return;
    }
    case 'dauto': { if (!d) return; pushUndo(); D.design(d); dTouch(); render(); const r = D.calc(d); hint('Navrženy jističe a průřezy kabelů podle zátěže, délky a uložení. Kontrola: ' + (r.nErr ? r.nErr + ' chyb' : 'bez chyb') + (r.nWarn ? ', ' + r.nWarn + ' upozornění' : '') + '.'); return; }
    case 'dbal': { if (!d) return; pushUndo(); D.balance(d); dTouch(); render(); const r = D.calc(d); hint(d.sup.ph === 3 ? 'Fáze vyváženy: L1 ' + D.fmt(r.kw.L1 / 1000, 1) + ' kW, L2 ' + D.fmt(r.kw.L2 / 1000, 1) + ' kW, L3 ' + D.fmt(r.kw.L3 / 1000, 1) + ' kW (světla jsou rozdělená na různé fáze).' : 'Jednofázová instalace – vše na L.'); return; }
  }
}
function dImport() {
  const r = D.fromDoc(doc, doc.dist);
  if (!r.circs) { ask('<h2>Nic k převzetí</h2><p>Ve schématu ani v realitě nejsou jističe. Postavte rozvaděč v záložce Realita nebo Schéma (sada <b>Domovní instalace</b>: přívod, elektroměr, hlavní vypínač, chrániče, jističe, zásuvky, svítidla, spotřebiče), propojte ho a zkuste to znovu.</p>', [['ok', 'OK']]); return; }
  pushUndo(); doc.dist = r.dist; dsel = null; dTouch(); dview.fitted = false;
  if (mode !== 'dist') setTab('dist'); else dFit();
  hint('Převzato ' + (r.real ? 'z reality' : 'ze schématu') + ': ' + r.circs + ' obvodů, ' + r.groups + ' skupin. Názvy, jištění a chrániče se při úpravách zapisují zpět k přístrojům.' + (r.notes.length ? ' ⚠ ' + r.notes.slice(0, 3).join(' ') : ''));
}
async function dGenerate() {
  const d = doc.dist; if (!d || !D.allCircs(d).length) { ask('<h2>Rozvaděč je prázdný</h2><p>Nejdřív vytvořte rozvaděč (Šablona… nebo + Obvod).</p>', [['ok', 'OK']]); return; }
  if (d.linked && doc.items.some(it => ['breaker', 'rcd'].includes(ES.getDef(it.type).kind))) { pushUndo(); const n = D.syncDevices(doc); touch(); setTab('real'); rFit(); hint(n ? 'Doplněno / odebráno ' + n + ' přístrojů na lištách.' : 'Rozvaděč a přístroje na lištách už souhlasí – změny se přenášejí průběžně.'); return; }
  const has = doc.items.some(it => ES.getDef(it.type).kind !== 'text');
  let m = 'replace';
  if (has) {
    m = await ask('<h2>Přístroje na lišty DIN</h2><p>Hlavní vypínač, chrániče a jističe rozvaděče se rozmístí na lišty DIN v Realitě (řada 12 modulů, skupina chrániče pohromadě) – s označením, jmenovitými hodnotami a popisy obvodů, <b>bez vodičů a spotřebičů</b>. Zapojení si uděláte sami.</p><p><b>Nahradit</b> = smaže současné schéma i realitu. <b>Přidat vedle</b> = přidá k nim. Obojí lze vrátit ⌘Z.</p>',
      [['no', 'Zrušit'], ['add', 'Přidat vedle'], ['replace', 'Nahradit']]);
    if (m !== 'replace' && m !== 'add') return;
  }
  pushUndo();
  let st; try { st = D.toDoc(doc, d, m); } catch (e) { undoStack.pop(); ask('<h2>Nepodařilo se</h2><p>' + esc(e.message) + '</p>', [['ok', 'OK']]); return; }
  sel = new Set(); rsel = new Set(); rwsel = -1; rcmp = null; rview.fitted = false; dTouch();
  fit(); setTab('real'); rFit();
  hint(st.items + ' přístrojů rozmístěno na lišty DIN. Zapojte je vodiči; tlačítkem ⇢ Rozvaděč pak z hotového zapojení vznikne jednopólové schéma.');
}
function dLabels() {
  const d = doc.dist; if (!d) return;
  const L = D.labels(d), ROW = 12, rows = [[]]; let m = 0;
  for (const x of L) { if (m + x.m > ROW && rows[rows.length - 1].length) { rows.push([]); m = 0; } rows[rows.length - 1].push(x); m += x.m; }
  const cell = x => '<div class="c' + (x.rcd ? ' r' : '') + '" style="width:' + (x.m * 17.5) + 'mm"><b>' + esc(x.a) + '</b><i>' + esc(x.b) + '</i><span>' + esc(x.c) + '</span></div>';
  const base = fileName.replace(/\.cad$/i, '');
  printHTML('<!doctype html><html><head><meta charset="utf-8"><title>' + esc(base) + ' – štítky rozvaděče</title><style>@page { size: A4 landscape; margin: 10mm; } html, body { margin: 0; font: 8pt -apple-system, Helvetica, Arial, sans-serif; color: #000; background: #fff; }' +
    ' h1 { font-size: 11pt; margin: 0 0 2mm; } p { margin: 0 0 4mm; color: #444; } .row { display: flex; margin: 0 0 5mm; } .c { box-sizing: border-box; height: 15mm; border: 0.25mm solid #000; margin-right: -0.25mm; padding: 0.8mm 1mm; overflow: hidden; display: flex; flex-direction: column; text-align: center; }' +
    ' .c b { font-size: 7.5pt; } .c i { font-style: normal; font-size: 6.5pt; } .c span { font-size: 6pt; line-height: 1.1; } .c.r { background: #f1f1f1; }</style></head><body><h1>' + esc((d.name ? d.name + ' – ' : '') + (d.title || 'Rozvaděč')) + ' – štítky</h1><p>Měřítko 1 : 1, modul 17,5 mm, řada ' + ROW + ' modulů. Tiskněte bez zmenšení (100 %).</p>' +
    rows.map(r => '<div class="row">' + r.map(cell).join('') + '</div>').join('') + '</body></html>', base + ' – štítky');
}
// ------------------------------------------------------------ motiv: automaticky podle systému / světlý / tmavý
let themePref = (() => { try { const v = localStorage.getItem('es.theme'); return v === 'light' || v === 'dark' ? v : 'auto'; } catch (e) { return 'auto'; } })();
const themeMQ = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
function applyTheme(rebuild) {
  const dark = themePref === 'dark' || (themePref === 'auto' && !!(themeMQ && themeMQ.matches)), root = document.documentElement;
  if (themePref === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', themePref);
  const changed = ES.THEME.dark !== dark; ES.THEME.dark = dark;
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', dark ? '#1e1e20' : '#f3f3f5');
  const b = $('#themebtn'); if (b) { b.textContent = themePref === 'auto' ? '◐' : dark ? '☾' : '☀︎'; b.title = 'Motiv: ' + (themePref === 'auto' ? 'automaticky podle systému (teď ' + (dark ? 'tmavý' : 'světlý') + ')' : dark ? 'tmavý' : 'světlý') + ' – klepnutím přepnete, dlouhým stiskem / pravým tlačítkem zpět na automatický'; }
  if (native) native.postMessage({ cmd: 'theme', pref: themePref, dark });
  if (rebuild && changed) { buildToolbar(); buildPalette(true); buildRealPalette(true); markTools(); render(); }
}
function setTheme(p) {
  themePref = p; try { localStorage.setItem('es.theme', p); } catch (e) {}
  applyTheme(true); hint('Motiv: ' + (p === 'auto' ? 'automaticky podle systému' : p === 'dark' ? 'tmavý' : 'světlý') + '.');
}
if (themeMQ) { const f = () => { if (themePref === 'auto') applyTheme(true); }; if (themeMQ.addEventListener) themeMQ.addEventListener('change', f); else if (themeMQ.addListener) themeMQ.addListener(f); }
{ const b = $('#themebtn'); if (b) { b.addEventListener('contextmenu', e => { e.preventDefault(); setTheme('auto'); }); let lt = null; b.addEventListener('touchstart', () => { lt = setTimeout(() => { lt = 'done'; setTheme('auto'); }, 600); }, { passive: true }); b.addEventListener('touchend', e => { if (lt === 'done') e.preventDefault(); else clearTimeout(lt); lt = null; }); } }
applyTheme(false);
buildToolbar(); buildPcbBar(); buildPalette(); buildRealPalette(); setTool({ kind: 'select' }); title();
{ const ns = $('#wnorm'); if (ns) { ns.innerHTML = Object.entries(R.NORMS).map(([k, v]) => '<option value="' + k + '"' + (k === wnorm ? ' selected' : '') + '>' + esc(v.name) + '</option>').join(''); ns.onchange = () => { wnorm = ns.value; try { localStorage.setItem('es.wnorm', wnorm); } catch (e) {} rbad = null; render(); hint('Barvy vodičů: ' + R.NORMS[wnorm].name + '. Nové vodiče s barvou „A“ se obarví podle ní; stávající přebarvíte tlačítkem.'); ns.blur(); }; } }
new ResizeObserver(render).observe(stage);
window.addEventListener('beforeunload', e => { if (dirty && !native) { e.preventDefault(); e.returnValue = ''; } });
if (native) native.postMessage({ cmd: 'ready' });
})();
