// ElectroSchool – rozvaděč a jednopólové schéma (ČSN EN 60617, ČSN 33 2000).
// Jeden datový model rozvaděče: přívod → hlavní vypínač → skupiny (chránič) → obvody.
// Z modelu se kreslí jednopólové schéma, počítá zatížení, úbytky napětí a kontroluje jištění.
// Bez závislosti na DOM (draw dostane jen kontext plátna).
(function (root) {
'use strict';
const ES = root.ES = root.ES || {};

// ------------------------------------------------------------ katalog
const IN = [2, 4, 6, 10, 13, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125];
const CS = [1.5, 2.5, 4, 6, 10, 16, 25, 35];
// dovolené proudy Iz [A] – Cu, izolace PVC 70 °C, okolí 30 °C (ČSN 33 2000-5-52, příloha B, orientačně)
const IZ = {
  A1: { 2: [14.5, 19.5, 26, 34, 46, 61, 80, 99], 3: [13.5, 18, 24, 31, 42, 56, 73, 89] },
  B2: { 2: [16.5, 23, 30, 38, 52, 69, 90, 111], 3: [15, 20, 27, 34, 46, 62, 80, 99] },
  C: { 2: [19.5, 27, 36, 46, 63, 85, 112, 138], 3: [17.5, 24, 32, 41, 57, 76, 96, 119] },
  E: { 2: [22, 30, 40, 51, 70, 94, 119, 148], 3: [18.5, 25, 34, 43, 60, 80, 101, 126] },
};
const METHODS = [['A1', 'A1 – v tepelně izolační stěně'], ['B2', 'B2 – v trubce nebo liště na stěně'], ['C', 'C – přímo na stěně / pod omítkou'], ['E', 'E – na roštu, ve vzduchu']];
const GAMMA = 56; // vodivost mědi [m/(Ω·mm²)]
// druhy obvodů: výchozí hodnoty a pravidla
const KINDS = {
  light: { n: 'Světla', P: 400, In: 10, cs: 1.5, cos: 1, dU: 3, sym: 'light', minCs: 1.5, rcd: 'light' },
  socket: { n: 'Zásuvky 230 V', P: 2000, In: 16, cs: 2.5, cos: 1, dU: 5, sym: 'socket', minCs: 2.5, rcd: 'must' },
  bath: { n: 'Koupelna (zásuvky)', P: 2000, In: 16, cs: 2.5, cos: 1, dU: 5, sym: 'socket', minCs: 2.5, rcd: 'must' },
  outdoor: { n: 'Venkovní zásuvky', P: 2000, In: 16, cs: 2.5, cos: 1, dU: 5, sym: 'socket', minCs: 2.5, rcd: 'must' },
  wash: { n: 'Pračka / myčka / sušička', P: 2200, In: 16, cs: 2.5, cos: 1, dU: 5, sym: 'socket', minCs: 2.5, rcd: 'must' },
  cee: { n: 'Zásuvka 400 V (CEE)', P: 7000, In: 16, cs: 2.5, cos: 0.9, dU: 5, sym: 'cee', ph3: true, minCs: 2.5, rcd: 'must', ch: 'C' },
  stove: { n: 'Sporák / varná deska', P: 7500, In: 16, cs: 2.5, cos: 1, dU: 5, sym: 'stove', ph3: true, minCs: 2.5 },
  boiler: { n: 'Bojler', P: 2000, In: 16, cs: 2.5, cos: 1, dU: 5, sym: 'boiler', minCs: 1.5 },
  heat: { n: 'Topení / tepelné čerpadlo', P: 3000, In: 16, cs: 2.5, cos: 0.95, dU: 5, sym: 'heat', minCs: 1.5, ch: 'C' },
  motor: { n: 'Motor 400 V', P: 4000, In: 16, cs: 2.5, cos: 0.85, dU: 5, sym: 'motor', ph3: true, cores3: 4, minCs: 1.5, ch: 'C' },
  other: { n: 'Jiný spotřebič', P: 1000, In: 10, cs: 1.5, cos: 1, dU: 5, sym: 'other', minCs: 1.5 },
};
const KIND_ORDER = ['light', 'socket', 'bath', 'outdoor', 'wash', 'cee', 'stove', 'boiler', 'heat', 'motor', 'other'];
const PHASES = ['L1', 'L2', 'L3'];

let NID = 1;
const nid = () => 'd' + (NID++) + Math.random().toString(36).slice(2, 6);
function empty() {
  return { name: 'RE1', title: 'Rozvaděč', sup: { ph: 3, net: 'TN-C-S', mainIn: 25, mainCh: 'B', meter: true, spd: 'T1+T2', cabType: 'CYKY-J', cs: 10, len: 20, method: 'C', beta: 0.6 }, mainSw: 40, groups: [] };
}
function newRcd(d) { return { In: 40, idn: 30, poles: d && d.sup.ph === 1 ? 2 : 4, typ: 'A' }; }
function newGroup(d, rcd) { return { id: nid(), rcd: rcd === false ? null : (rcd || newRcd(d)), circs: [] }; }
function newCirc(kind, name, P, extra) {
  const k = KINDS[kind] || KINDS.other;
  return Object.assign({ id: nid(), kind, name: name || k.n, P: P === undefined ? k.P : P, ph: k.ph3 ? '3f' : 'L1', In: k.In, ch: k.ch || 'B', cabType: 'CYKY-J', cs: k.cs, len: 15, method: 'C', cos: k.cos }, extra || {});
}
const allCircs = d => d.groups.flatMap(g => g.circs);
const fmt = (v, n) => (Math.round(v * Math.pow(10, n || 0)) / Math.pow(10, n || 0)).toString().replace('.', ',');
const csTxt = cs => fmt(cs, 1);
function cores(c) { const k = KINDS[c.kind] || KINDS.other; return c.ph === '3f' ? (k.cores3 || 5) : 3; }
function cableTxt(c) { return (c.cabType || 'CYKY-J') + ' ' + cores(c) + '×' + csTxt(c.cs); }
function izOf(method, loaded, cs) { const t = (IZ[method] || IZ.C)[loaded >= 3 ? 3 : 2], i = CS.indexOf(+cs); return i >= 0 ? t[i] : 0; }
function ibOf(c) { const P = Math.max(0, +c.P || 0), cos = +c.cos || 1; return c.ph === '3f' ? P / (Math.sqrt(3) * 400 * cos) : P / (230 * cos); }
function dUof(I, len, cs, cos, ph3) { // úbytek napětí v %
  if (!cs || !len) return 0;
  return ph3 ? Math.sqrt(3) * len * I * cos / (GAMMA * cs) / 400 * 100 : 2 * len * I * cos / (GAMMA * cs) / 230 * 100;
}

// ------------------------------------------------------------ výpočet a kontrola
function calc(d) {
  const S = d.sup, ph3sup = S.ph === 3, res = { circ: {}, issues: [], phase: { L1: 0, L2: 0, L3: 0 }, kw: { L1: 0, L2: 0, L3: 0 }, Pi: 0 };
  const add = (lvl, msg, norm, id) => res.issues.push({ lvl, msg, norm: norm || '', id: id || null });
  const circs = allCircs(d);
  // zatížení fází
  for (const c of circs) {
    const ib = ibOf(c), P = Math.max(0, +c.P || 0); res.Pi += P;
    if (c.ph === '3f') for (const p of PHASES) { res.phase[p] += ib; res.kw[p] += P / 3; }
    else { const p = ph3sup ? c.ph : 'L1'; res.phase[p] += ib; res.kw[p] += P; }
  }
  const beta = Math.min(1, Math.max(0.1, +S.beta || 1));
  res.beta = beta; res.Pp = res.Pi * beta;
  res.Ip = Math.max(...PHASES.map(p => res.phase[p])) * beta;
  res.izSup = izOf(S.method, ph3sup ? 3 : 2, S.cs);
  res.dUsup = dUof(res.Ip, +S.len || 0, +S.cs, 0.95, ph3sup);
  // přívod
  if (S.mainIn > res.izSup) add('err', 'Přívod: hlavní jistič ' + S.mainCh + S.mainIn + ' nechrání přívodní kabel ' + csTxt(S.cs) + ' mm² (Iz ≈ ' + res.izSup + ' A).', 'ČSN 33 2000-4-43: In ≤ Iz');
  if (res.Ip > S.mainIn) add('err', 'Soudobý proud ' + fmt(res.Ip, 1) + ' A (β = ' + fmt(beta, 2) + ') je větší než hlavní jistič ' + S.mainIn + ' A – zvyšte rezervovaný příkon nebo snižte zátěž.', 'Ip = β · ΣIb ≤ In hlavního jističe');
  if (d.mainSw && d.mainSw < S.mainIn) add('warn', 'Hlavní vypínač ' + d.mainSw + ' A má menší jmenovitý proud než předřazený jistič ' + S.mainIn + ' A.', 'ČSN 33 2000-5-53: vypínač dimenzovat na předřazené jištění');
  if (!S.spd) add('warn', 'Chybí přepěťová ochrana (SPD). V budovách pro bydlení se požaduje alespoň typ 2, s hromosvodem T1+T2.', 'ČSN 33 2000-4-443, ČSN 33 2000-5-534');
  if (S.net === 'TT' && d.groups.some(g => g.circs.length && !g.rcd)) add('warn', 'V síti TT musí být všechny obvody chráněny proudovým chráničem.', 'ČSN 33 2000-4-41 čl. 411.5');
  // fáze
  if (ph3sup) {
    const kws = PHASES.map(p => res.kw[p]), mx = Math.max(...kws), mn = Math.min(...kws);
    if (mx > 1500 && (mx - mn) / mx > 0.35) add('warn', 'Fáze jsou nerovnoměrně zatížené (L1 ' + fmt(kws[0] / 1000, 1) + ' kW, L2 ' + fmt(kws[1] / 1000, 1) + ' kW, L3 ' + fmt(kws[2] / 1000, 1) + ' kW) – použijte „Vyvážit fáze“.', 'doporučení: rovnoměrné rozdělení zátěže');
  }
  // skupiny / chrániče
  const rcdGroups = d.groups.filter(g => g.rcd && g.circs.length);
  if (rcdGroups.length === 1 && circs.length > 4) add('warn', 'Všechny obvody jsou za jedním chráničem – při poruše vypne celý byt. Rozdělte obvody alespoň mezi dva chrániče (a světla mezi oba).', 'ČSN 33 2000-3 čl. 314: rozdělení instalace');
  d.groups.forEach((g, gi) => {
    if (!g.rcd || !g.circs.length) return;
    const r = g.rcd, nm = 'Chránič ' + (g.ref || '-FI' + rcdNo(d, g));
    if (g.circs.some(c => c.ph === '3f') && r.poles < 4) add('err', nm + ' je dvoupólový, ale chrání třífázový obvod.', 'chránič musí odpojit všechny živé vodiče');
    if (!ph3sup && r.poles === 4) add('warn', nm + ': čtyřpólový chránič v jednofázové instalaci – stačí 2P.', '');
    let ph = { L1: 0, L2: 0, L3: 0 }; for (const c of g.circs) { const ib = ibOf(c); if (c.ph === '3f') PHASES.forEach(p => ph[p] += ib); else ph[ph3sup ? c.ph : 'L1'] += ib; }
    const ig = Math.max(...PHASES.map(p => ph[p])) * beta;
    if (ig > r.In) add('err', nm + ': soudobý proud skupiny ' + fmt(ig, 1) + ' A překračuje jmenovitý proud chrániče ' + r.In + ' A.', 'ČSN EN 61008');
    else if (r.In < S.mainIn && g.circs.reduce((s, c) => s + (+c.In || 0), 0) > r.In) add('warn', nm + ' (' + r.In + ' A) není chráněn proti přetížení – předřazený jistič je ' + S.mainIn + ' A a součet jističů za chráničem je větší. Zvolte chránič ≥ ' + S.mainIn + ' A.', 'ČSN EN 61008-1: chránič nemá nadproudovou ochranu');
    if (r.idn <= 30 && g.circs.length > 6) add('warn', nm + ' má ' + g.circs.length + ' obvodů – součet unikajících proudů může způsobovat nežádoucí vybavování. Doporučeno nejvýše 4–6 obvodů na chránič 30 mA.', 'ČSN 33 2000-5-53 čl. 531.3.2: unikající proud ≤ 0,3 IΔn');
    if (r.typ === 'AC' && g.circs.some(c => ['wash', 'heat', 'motor', 'cee'].includes(c.kind))) add('warn', nm + ' typu AC: pro spotřebiče s elektronikou (pračka, tepelné čerpadlo, měnič) je vhodný typ A nebo F.', 'ČSN 33 2000-5-53 čl. 531.3.3');
  });
  // obvody
  const maxIn = Math.max(0, ...circs.map(c => +c.In || 0));
  circs.forEach((c, i) => {
    const k = KINDS[c.kind] || KINDS.other, no = i + 1, nm = 'Obvod ' + no + ' (' + c.name + ')', g = d.groups.find(g => g.circs.includes(c));
    const ph3 = c.ph === '3f', ib = ibOf(c), iz = izOf(c.method, ph3 ? 3 : 2, c.cs), dU = dUof(ib, +c.len || 0, +c.cs, +c.cos || 1, ph3), dUt = dU + res.dUsup;
    const r = { no, ib, iz, dU, dUt, lim: k.dU, lvl: 'ok' }; res.circ[c.id] = r;
    const A = (lvl, msg, norm) => { add(lvl, nm + ': ' + msg, norm, c.id); if (lvl === 'err' || (lvl === 'warn' && r.lvl === 'ok')) r.lvl = lvl; };
    if (ph3 && !ph3sup) A('err', 'třífázový obvod v jednofázové instalaci.', '');
    if (ib > c.In + 1e-9) A('err', 'proud zátěže Ib = ' + fmt(ib, 1) + ' A je větší než jistič ' + c.In + ' A.', 'ČSN 33 2000-4-43: Ib ≤ In ≤ Iz');
    if (c.In > iz) A('err', 'jistič ' + c.ch + c.In + ' nechrání kabel ' + csTxt(c.cs) + ' mm² (Iz ≈ ' + iz + ' A při uložení ' + c.method + ').', 'ČSN 33 2000-4-43: In ≤ Iz');
    if (['socket', 'bath', 'outdoor', 'wash'].includes(c.kind) && c.ph !== '3f' && c.In > 16) A('err', 'zásuvky 230 V / 16 A smí být jištěny nejvýše jističem 16 A.', 'ČSN 33 2130');
    if (dUt > k.dU) A('warn', 'úbytek napětí ' + fmt(dUt, 1) + ' % (včetně přívodu) překračuje ' + k.dU + ' % – zvětšete průřez nebo zkraťte vedení.', 'ČSN 33 2000-5-52 příl. G: světla 3 %, ostatní 5 %');
    if (+c.cs < k.minCs) A('warn', 'průřez ' + csTxt(c.cs) + ' mm² je pro ' + k.n.toLowerCase() + ' malý, obvykle min. ' + csTxt(k.minCs) + ' mm².', 'ČSN 33 2130');
    const rc = g && g.rcd;
    if (k.rcd === 'must' && !(rc && rc.idn <= 30)) A('err', 'zásuvkový obvod musí být chráněn proudovým chráničem s IΔn ≤ 30 mA.', c.kind === 'bath' ? 'ČSN 33 2000-7-701' : 'ČSN 33 2000-4-41 čl. 411.3.3');
    if (k.rcd === 'light' && !(rc && rc.idn <= 30)) A('warn', 'obvody svítidel v bytech mají být chráněny chráničem 30 mA.', 'ČSN 33 2000-4-41 čl. 411.3.4');
    if (c.kind === 'motor' && c.ch === 'B') A('warn', 'motor s rozběhovým proudem – vhodnější je charakteristika C (nebo motorový spouštěč).', 'ČSN EN 60898-1');
    if (+c.In * 1.5 > S.mainIn && c.In >= maxIn) A('warn', 'jistič ' + c.In + ' A je blízko hlavnímu jističi ' + S.mainIn + ' A – při přetížení nebo zkratu může vypnout i hlavní jistič (chybí selektivita, doporučený poměr alespoň 1,5–1,6).', 'selektivita jištění');
  });
  res.nErr = res.issues.filter(x => x.lvl === 'err').length; res.nWarn = res.issues.filter(x => x.lvl === 'warn').length;
  return res;
}
function rcdNo(d, g) { let k = 0; for (const x of d.groups) { if (x.rcd) k++; if (x === g) return k; } return 0; }

// ------------------------------------------------------------ návrh jištění a kabelů, vyvážení fází
function design(d, only) {
  const S = d.sup, res0 = calc(d);
  for (const c of only ? [only] : allCircs(d)) {
    const k = KINDS[c.kind] || KINDS.other, ph3 = c.ph === '3f' && S.ph === 3;
    if (c.ph === '3f' && S.ph !== 3) c.ph = 'L1';
    const ib = ibOf(c);
    c.In = IN.find(v => v >= Math.max(ib, k.In)) || IN[IN.length - 1]; // obvyklé jištění daného druhu, nejméně Ib
    c.ch = k.ch || 'B';
    pickCable(d, c, res0);
  }
  if (only) return;
  // přívod: kabel podle hlavního jističe
  const ph3 = S.ph === 3;
  S.cs = CS.find(v => v >= 6 && izOf(S.method, ph3 ? 3 : 2, v) >= S.mainIn && dUof(res0.Ip, +S.len || 0, v, 0.95, ph3) <= 1.5) || S.cs;
  if (!d.mainSw || d.mainSw < S.mainIn) d.mainSw = IN.find(v => v >= S.mainIn && v >= 32) || 63;
  for (const g of d.groups) if (g.rcd && g.rcd.In < S.mainIn) g.rcd.In = IN.find(v => v >= S.mainIn && v >= 25) || 63;
}
// nejmenší průřez s Iz ≥ In a vyhovujícím úbytkem napětí
function pickCable(d, c, res0) {
  res0 = res0 || calc(d); const k = KINDS[c.kind] || KINDS.other, ph3 = c.ph === '3f' && d.sup.ph === 3, ib = ibOf(c);
  const cs = CS.find(v => v >= k.cs && izOf(c.method, ph3 ? 3 : 2, v) >= c.In && dUof(ib, +c.len || 0, v, +c.cos || 1, ph3) + res0.dUsup <= k.dU);
  c.cs = cs || CS.find(v => izOf(c.method, ph3 ? 3 : 2, v) >= c.In) || CS[CS.length - 1];
}
function balance(d) {
  if (d.sup.ph !== 3) { allCircs(d).forEach(c => { c.ph = 'L1'; }); return; }
  const load = { L1: 0, L2: 0, L3: 0 };
  for (const c of allCircs(d)) if (c.ph === '3f') PHASES.forEach(p => load[p] += (+c.P || 0) / 3);
  // světla nejdřív rozdělit na různé fáze (při výpadku jedné fáze nezhasne vše), pak ostatní od největšího výkonu
  const one = allCircs(d).filter(c => c.ph !== '3f');
  const order = [...one.filter(c => c.kind === 'light'), ...one.filter(c => c.kind !== 'light').sort((a, b) => (+b.P || 0) - (+a.P || 0))];
  let li = 0;
  for (const c of order) {
    let p;
    if (c.kind === 'light') p = PHASES[li++ % 3];
    else p = PHASES.reduce((a, b) => load[b] < load[a] ? b : a);
    c.ph = p; load[p] += +c.P || 0;
  }
}

// ------------------------------------------------------------ šablony
const TEMPLATES = [
  ['byt', 'Byt 3+kk (3×25 A)'],
  ['rd', 'Rodinný dům (3×25 A, hromosvod)'],
  ['dilna', 'Dílna / garáž (3×32 A)'],
  ['chata', 'Chata (1×25 A)'],
];
function template(key) {
  const d = empty(), G = (rcd, list) => { const g = newGroup(d, rcd); g.circs = list.map(a => newCirc(a[0], a[1], a[2], { len: a[3] || 15 })); d.groups.push(g); return g; };
  if (key === 'byt') {
    d.title = 'Rozvaděč bytu'; d.sup.spd = 'T2'; d.sup.len = 25;
    G(null, [['light', 'Světla – obývák, kuchyň, chodba', 400, 18], ['socket', 'Zásuvky – kuchyňská linka', 2500, 10], ['socket', 'Zásuvky – obývací pokoj', 1500, 15], ['wash', 'Myčka nádobí', 2000, 9]]);
    G(null, [['light', 'Světla – pokoje, koupelna', 400, 20], ['socket', 'Zásuvky – ložnice', 1000, 16], ['socket', 'Zásuvky – dětský pokoj', 1000, 18], ['bath', 'Zásuvky – koupelna', 2000, 12], ['wash', 'Pračka', 2200, 12]]);
    G(false, [['stove', 'Sporák / varná deska', 7500, 10], ['boiler', 'Bojler 80 l', 2000, 12]]);
  } else if (key === 'rd') {
    d.title = 'Rozvaděč rodinného domu'; d.sup.len = 30; d.sup.beta = 0.4;
    G(null, [['light', 'Světla – přízemí', 600, 25], ['socket', 'Zásuvky – kuchyňská linka', 2500, 12], ['socket', 'Zásuvky – obývací pokoj', 1500, 18], ['wash', 'Myčka nádobí', 2000, 11]]);
    G(null, [['light', 'Světla – patro', 500, 28], ['socket', 'Zásuvky – ložnice', 1000, 22], ['socket', 'Zásuvky – pokoje', 1500, 26], ['bath', 'Zásuvky – koupelna', 2000, 20], ['wash', 'Pračka a sušička', 2200, 18]]);
    G(null, [['outdoor', 'Venkovní zásuvky – zahrada', 2000, 35], ['cee', 'Garáž – zásuvka 400 V 16 A', 7000, 20], ['light', 'Garáž a venkovní světla', 300, 30]]);
    G(false, [['stove', 'Sporák / varná deska', 7500, 12], ['heat', 'Tepelné čerpadlo', 6000, 15], ['boiler', 'Bojler 120 l', 2000, 10]]);
    d.groups[3].circs[1].ph = '3f';
  } else if (key === 'dilna') {
    d.title = 'Rozvaděč dílny'; d.sup.mainIn = 32; d.sup.len = 40; d.sup.spd = 'T2'; d.sup.beta = 0.5;
    G(null, [['light', 'Světla – dílna', 1200, 20], ['socket', 'Zásuvky 230 V – ponk', 3000, 12], ['socket', 'Zásuvky 230 V – stěna', 2000, 18]]);
    G(null, [['cee', 'Zásuvka 400 V 16 A', 7000, 15], ['cee', 'Zásuvka 400 V 32 A (svářečka)', 11000, 10]]);
    G(false, [['motor', 'Kompresor 4 kW', 4000, 12], ['heat', 'Přímotop', 2000, 15]]);
  } else if (key === 'chata') {
    d.title = 'Rozvaděč chaty'; d.sup.ph = 1; d.sup.mainIn = 25; d.sup.spd = 'T2'; d.sup.len = 35; d.sup.beta = 0.7; d.mainSw = 40;
    G(null, [['light', 'Světla', 300, 20], ['socket', 'Zásuvky – kuchyň', 2500, 10]]);
    G(null, [['socket', 'Zásuvky – pokoje', 1500, 16], ['outdoor', 'Venkovní zásuvka', 1500, 15]]);
    G(false, [['boiler', 'Bojler 50 l', 2000, 8]]);
  }
  for (const g of d.groups) if (g.rcd) g.rcd.poles = d.sup.ph === 3 ? 4 : 2;
  balance(d); design(d);
  return d;
}

// ------------------------------------------------------------ přístroje ve schématu / realitě
// Jmenovité hodnoty a popis obvodu jsou uložené přímo u prvku (sdílí schéma, realita i rozvaděč) v poli t[1],
// které CADe_SIMU nepoužívá: „r=B16;p=Zásuvky kuchyň“ (jistič), „In=40;idn=30;typ=A“ (chránič), „In=40“ (vypínač, pojistka).
const RATED = new Set(['breaker', 'rcd', 'fuse', 'mswitch']);
function props(it) { const o = {}; String(it.t[1] || '').split(';').forEach(kv => { const i = kv.indexOf('='); if (i > 0) o[kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); }); return o; }
function setProps(it, o) { it.t[1] = Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => k + '=' + String(v).replace(/[;#*$=]/g, ',').trim()).join(';'); }
function devInfo(it) {
  const d = ES.getDef(it.type), P = props(it), n = d.n || 1, o = { kind: d.kind, poles: n, popis: P.p || '', set: false };
  if (d.kind === 'breaker') { const m = /^\s*([BCDKZ])?\s*(\d+(?:[.,]\d+)?)/i.exec(P.r || ''); o.ch = m && m[1] ? m[1].toUpperCase() : 'B'; o.In = m ? parseFloat(m[2].replace(',', '.')) : 16; o.set = !!m; }
  else if (d.kind === 'rcd') { o.In = parseFloat(P.In) || 40; o.idn = parseFloat(P.idn) || 30; o.typ = String(P.typ || '').toUpperCase() || 'A'; o.set = !!(P.In || P.idn); }
  else if (d.kind === 'mswitch' || d.kind === 'fuse') { o.In = parseFloat(P.In) || (d.kind === 'fuse' ? 16 : 40); o.set = !!P.In; }
  else if (d.kind === 'mstarter') { o.In = parseFloat(it.t[8]) || 10; o.ch = 'M'; }
  return o;
}
function ratingText(it) {
  const d = ES.getDef(it.type), o = devInfo(it);
  if (d.kind === 'breaker') return o.ch + o.In;
  if (d.kind === 'rcd') return o.In + ' A / ' + o.idn + ' mA';
  if (d.kind === 'mswitch' || d.kind === 'fuse') return o.In + ' A';
  return '';
}
// barevné označení pojistkových vložek D / D0 podle jmenovitého proudu (ČSN EN 60269-3); jističe barevně označené nejsou
const FUSE_COL = { 2: '#f4a7c0', 4: '#8b5a2b', 6: '#2e9e3e', 10: '#d62828', 13: '#1b1b1b', 16: '#8d8d8d', 20: '#2f80ed', 25: '#f3d21c', 32: '#8e44ad', 35: '#1b1b1b', 50: '#f4f4f4', 63: '#b87333' };

const LOADK = { socket: 'socket', socket3: 'cee', load3: 'stove', motor3: 'motor', motorYD: 'motor', motor1: 'motor' };
function loadKind(d) { if (LOADK[d.kind]) return LOADK[d.kind]; if (d.kind === 'load') return { light: 'light', heater: 'boiler', fan: 'other', bell: 'other' }[d.sub] || null; return null; }
function loadP(it) {
  const d = ES.getDef(it.type), v = parseFloat(String(it.t[9] || '').replace(',', '.'));
  if (/^motor/.test(d.kind)) return (v > 0 ? v : d.kind === 'motor1' ? 0.75 : d.kind === 'motorYD' ? 7.5 : 4) * 1000;
  return v > 0 ? v : +((d.defaults || {})[9] || 0);
}
// Ze schématu nebo z reality: najde přívod, hlavní jistič / vypínač, chrániče, jističe a spotřebiče za nimi.
function fromDoc(doc, prev) {
  const real = !!(doc.real && doc.real.wires && doc.real.wires.length);
  const nets = real ? ES.buildRealNets(doc) : ES.buildNets(doc);
  const tp = new Map(); // schéma: souřadnice svorek
  const netOf = (it, ti) => { if (real) return nets.ofKey.get(it.uid + ':' + ti); let t = tp.get(it.uid); if (!t) tp.set(it.uid, t = ES.termsOf(it)); const p = t[ti]; return p ? nets.ofKey.get(p[0] + ',' + p[1]) : undefined; };
  // spojovací svorky spojují všechny své vývody
  const par = new Map(), F = n => { if (n === undefined) return undefined; while (par.has(n) && par.get(n) !== n) n = par.get(n); return n; };
  for (const it of doc.items) { const d = ES.getDef(it.type); if (d.kind !== 'clamp') continue; const ns = d.terms.map((_, i) => F(netOf(it, i))).filter(n => n !== undefined); for (const n of ns.slice(1)) if (F(n) !== F(ns[0])) par.set(F(n), F(ns[0])); }
  const N = (it, ti) => F(netOf(it, ti));
  const PASS = new Set(['breaker', 'rcd', 'fuse', 'mswitch', 'mstarter', 'emeter', 'emeter3']);
  const devs = [], supPot = new Map(); let ph3 = false;
  for (const it of doc.items) {
    const d = ES.getDef(it.type);
    if (d.kind === 'supply') d.pots.forEach((p, i) => { const n = N(it, i); if (n !== undefined && !supPot.has(n)) supPot.set(n, p === 'P' ? 'L1' : p); if (p === 'L2' || p === 'L3') ph3 = true; });
    if (!PASS.has(d.kind)) continue;
    devs.push({ it, d, kind: d.kind, poles: (d.poles || []).filter(p => !p.hdo).map(p => ({ a: N(it, p.a), b: N(it, p.b) })), info: devInfo(it), kids: [] });
  }
  const byOut = new Map(); devs.forEach(D => D.poles.forEach((p, j) => { if (p.b === undefined) return; if (!byOut.has(p.b)) byOut.set(p.b, []); byOut.get(p.b).push([D, j]); }));
  const potOf = (net, seen) => {
    if (net === undefined) return null; if (supPot.has(net)) return supPot.get(net);
    seen = seen || new Set(); if (seen.has(net)) return null; seen.add(net);
    for (const [D, j] of byOut.get(net) || []) { const r = potOf(D.poles[j].a, seen); if (r) return r; } return null;
  };
  for (const D of devs) { D.parent = null; for (const p of D.poles) { for (const [P] of byOut.get(p.a) || []) if (P !== D) { D.parent = P; break; } if (D.parent) break; } }
  // cyklus (chybné zapojení) přerušit
  for (const D of devs) { let k = 0, x = D.parent; while (x && k++ < 50) { if (x === D) { D.parent = null; break; } x = x.parent; } }
  devs.forEach(D => { if (D.parent) D.parent.kids.push(D); });
  const anc = D => { const a = []; for (let x = D.parent; x; x = x.parent) a.push(x); return a; };
  const passNets = new Set(); devs.forEach(D => D.poles.forEach(p => { passNets.add(p.a); passNets.add(p.b); }));
  // prvky podle sítě (bez přístrojů v rozvaděči)
  const at = new Map();
  for (const it of doc.items) { const d = ES.getDef(it.type); if (PASS.has(d.kind) || d.kind === 'supply' || !d.terms || !d.terms.length || ES.WIRE.has(it.type)) continue; d.terms.forEach((_, ti) => { const n = N(it, ti); if (n === undefined) return; if (!at.has(n)) at.set(n, []); at.get(n).push([it, ti]); }); }
  const isNPE = n => { const p = potOf(n); return p === 'N' || p === 'PE'; };
  const termLab = (it, ti) => String(it.t[2 + ti] || (ES.getDef(it.type).labels || [])[ti] || '').trim().toUpperCase();
  const loadsFrom = starts => {
    const seen = new Set(), loads = new Set(), q = starts.filter(n => n !== undefined);
    q.forEach(n => seen.add(n));
    while (q.length) {
      const n = q.shift();
      for (const [it, ti] of at.get(n) || []) {
        const d = ES.getDef(it.type);
        if (loadKind(d)) { loads.add(it); continue; }
        (d.terms || []).forEach((_, tj) => { if (tj === ti) return; const lab = termLab(it, tj); if (/^(N|PE|N′|N')$/.test(lab)) return; const m = N(it, tj); if (m === undefined || seen.has(m) || passNets.has(m) || isNPE(m)) return; seen.add(m); q.push(m); });
      }
    }
    return [...loads];
  };
  const rp = it => doc.real && doc.real.pos ? doc.real.pos[it.uid] : null, useR = devs.some(D => rp(D.it));
  const pos = it => { const p = useR ? rp(it) : null; return p ? [p[0], p[1]] : [it.n[8], it.n[9]]; };
  const order = (a, b) => { const pa = pos(a.it), pb = pos(b.it), ra = Math.round(pa[1] / (useR ? 120 : 40)), rb = Math.round(pb[1] / (useR ? 120 : 40)); return ra - rb || pa[0] - pb[0]; };
  // nezapojený rozvaděč na lištách DIN: jistič patří k chrániči, který je na stejné liště nalevo od něj
  const railRcd = new Map();
  if (ES.Real && doc.real && doc.real.rails && doc.real.rails.length) {
    const sc = ES.Real.scene({ items: doc.items, real: { pos: Object.assign({}, doc.real.pos), col: {}, wires: [], rails: doc.real.rails } });
    doc.real.rails.forEach((q, i) => { let cur = null; for (const g of sc.devs.filter(g => ES.Real.onRail(g, doc.real.rails) === i).sort((a, b) => a.x - b.x)) { if (g.type === 'rcd') cur = g.uid; else if (cur && (g.type === 'breaker' || g.type === 'fuse')) railRcd.set(g.uid, cur); } });
  }
  if (!supPot.size) ph3 = prev ? prev.sup.ph === 3 : true;
  const d = empty(); d.sup.ph = ph3 ? 3 : 1; d.linked = true;
  if (prev) { d.name = prev.name; d.title = prev.title; Object.assign(d.sup, prev.sup, { ph: d.sup.ph }); d.mainSw = prev.mainSw; }
  const notes = [];
  // hlavní přístroje = mají za sebou další přístroje
  const mains = devs.filter(D => D.kids.length).sort((a, b) => anc(a).length - anc(b).length);
  const mainBr = mains.find(D => D.kind === 'breaker' || D.kind === 'fuse'); if (mainBr) { d.sup.mainIn = mainBr.info.In; if (mainBr.info.ch && mainBr.info.ch !== 'M') d.sup.mainCh = mainBr.info.ch; }
  const mainSw = mains.find(D => D.kind === 'mswitch') || devs.filter(D => D.kind === 'mswitch').sort(order)[0]; if (mainSw) d.mainSw = mainSw.info.In;
  d.sup.meter = devs.some(D => D.kind === 'emeter' || D.kind === 'emeter3');
  // obvody = koncové jističe / pojistky / motorové spouštěče
  const leaves = devs.filter(D => !D.kids.length && (D.kind === 'breaker' || D.kind === 'fuse' || D.kind === 'mstarter')).sort(order);
  const prevC = new Map(), prevG = new Map(); if (prev) for (const g of prev.groups) { if (g.ref) prevG.set(ES.norm(g.ref), g); for (const c of g.circs) if (c.ref) prevC.set(ES.norm(c.ref), c); }
  const groups = new Map(), noRcd = { id: nid(), rcd: null, circs: [] };
  const rcds = devs.filter(D => D.kind === 'rcd').sort(order);
  for (const R of rcds) { const o = R.info, pg = prevG.get(ES.norm(R.it.t[0])); groups.set(R, { id: pg ? pg.id : nid(), ref: R.it.t[0] || '', rcd: { In: o.In, idn: o.idn, poles: R.d.n >= 4 ? 4 : 2, typ: o.typ }, circs: [] }); }
  let fresh = [];
  const wired = leaves.some(B => B.poles.some(p => potOf(p.a)));
  for (const B of leaves) {
    const o = B.info, phasePoles = B.poles.map(p => ({ p, pot: potOf(p.a) })).filter(x => x.pot !== 'N' && x.pot !== 'PE');
    const loads = loadsFrom(phasePoles.map(x => x.p.b));
    const kinds = loads.map(it => loadKind(ES.getDef(it.type)));
    let kind = ['cee', 'stove', 'motor', 'boiler', 'socket', 'light'].find(k => kinds.includes(k)) || (loads.length ? 'other' : null);
    const popis = o.popis, low = popis.toLowerCase(), pc0 = prevC.get(ES.norm(B.it.t[0]));
    if (!kind && pc0) kind = pc0.kind; // nezapojený jistič: druh obvodu z rozvaděče
    if (kind === 'socket' || !kind) { if (/koupel/.test(low)) kind = 'bath'; else if (/venk|zahrad|teras/.test(low)) kind = 'outdoor'; else if (/prač|myčk|suš/.test(low)) kind = 'wash'; }
    const pc = prevC.get(ES.norm(B.it.t[0]));
    if (!kind) kind = pc ? pc.kind : 'other';
    const cnt = k => kinds.filter(x => x === k).length;
    const auto = loads.length ? (cnt('socket') ? 'Zásuvky (' + cnt('socket') + '×)' : cnt('light') ? 'Světla (' + cnt('light') + '×)' : loads.map(it => (it.t[0] || ES.getDef(it.type).name)).slice(0, 2).join(', ')) : (KINDS[kind] || KINDS.other).n;
    const P = loads.length ? loads.reduce((s, it) => s + loadP(it), 0) : pc ? pc.P : (KINDS[kind] || KINDS.other).P;
    const c = newCirc(kind, popis || (pc && pc.name) || auto, P);
    if (pc) { for (const k of ['id', 'cabType', 'cs', 'len', 'method', 'cos']) c[k] = pc[k]; } else fresh.push(c);
    c.ref = B.it.t[0] || ''; c.In = o.In; c.ch = o.ch === 'M' ? 'C' : (B.kind === 'fuse' ? 'gG' : o.ch || 'B');
    const pots = phasePoles.map(x => x.pot).filter(Boolean);
    c.ph = phasePoles.length >= 3 && ph3 ? '3f' : (pots[0] && /^L[123]$/.test(pots[0]) ? pots[0] : !ph3 ? 'L1' : pc && pc.ph !== '3f' ? pc.ph : null);
    if (!loads.length && wired) notes.push('Jistič ' + (c.ref || '?') + ' nemá připojený spotřebič.');
    if (!pots.length && wired) notes.push('Jistič ' + (c.ref || '?') + ' není připojený k přívodu.');
    let R = anc(B).find(x => x.kind === 'rcd');
    if (!R && !B.parent) { // nezapojený: podle lišty, jinak podle předchozího rozvaděče
      const ru = railRcd.get(B.it.uid), onR = doc.real && doc.real.pos && doc.real.pos[B.it.uid] && railRcd.size;
      if (ru) R = rcds.find(x => x.it.uid === ru);
      else if (!onR && pc && prev) { const pg = prev.groups.find(g => g.circs.includes(pc)); if (pg && pg.ref) R = rcds.find(x => ES.norm(x.it.t[0]) === ES.norm(pg.ref)); }
    }
    (R ? groups.get(R) : noRcd).circs.push(c);
  }
  d.groups = [...groups.values()].filter(g => g.circs.length || true);
  if (noRcd.circs.length) d.groups.push(noRcd);
  // fáze nezapojených obvodů: rovnoměrně
  const kw = { L1: 0, L2: 0, L3: 0 }; for (const c of allCircs(d)) { if (c.ph === '3f') PHASES.forEach(p => kw[p] += (+c.P || 0) / 3); else if (c.ph) kw[c.ph] += +c.P || 0; }
  for (const c of allCircs(d)) if (!c.ph) { c.ph = PHASES.reduce((a, b) => kw[b] < kw[a] ? b : a); kw[c.ph] += +c.P || 0; }
  for (const c of fresh) pickCable(d, c);
  d.devs = [...d.groups.filter(g => g.rcd && g.ref).map(g => ES.norm(g.ref)), ...allCircs(d).filter(c => c.ref).map(c => ES.norm(c.ref))];
  return { dist: d, real, circs: leaves.length, groups: d.groups.length, notes };
}
// volné označení přístroje (-FA7, -FI3…) – nesmí kolidovat s žádným prvkem ani obvodem rozvaděče
function nextName(doc, prefix, extra) {
  const used = new Set(doc.items.map(it => ES.norm(it.t[0])));
  if (doc.dist) for (const g of doc.dist.groups) { if (g.ref) used.add(ES.norm(g.ref)); for (const c of g.circs) if (c.ref) used.add(ES.norm(c.ref)); }
  for (const x of extra || []) used.add(ES.norm(x));
  for (let k = 1; ; k++) if (!used.has(ES.norm(prefix + k))) return prefix + k;
}
// doplní chybějící označení obvodů a chráničů (jedinečná, i vůči přístrojům ve schématu / realitě)
function ensureRefs(doc, d) {
  d = d || doc.dist; if (!d) return; const seen = new Set();
  const owned = new Set(d.devs || []), clash = o => doc.items.some(it => ES.norm(it.t[0]) === ES.norm(o.ref)) && !owned.has(ES.norm(o.ref));
  const fix = (o, pre) => { const k = ES.norm(o.ref); if (!o.ref || seen.has(k) || (!d.linked && clash(o))) o.ref = nextName(doc, pre, seen); seen.add(ES.norm(o.ref)); };
  for (const g of d.groups) { if (g.rcd) fix(g, '-FI'); for (const c of g.circs) fix(c, c.ch === 'gG' ? '-FU' : '-FA'); }
}
// rozvaděč → přístroje: chybějící jističe / chrániče přidá (na lištu DIN za předchozí přístroj, do schématu vedle),
// přístroje obvodů, které z rozvaděče zmizely, odebere. Platí jen pro propojený rozvaděč (d.linked).
const DEV_KINDS = new Set(['breaker', 'rcd', 'fuse']);
function schemaPlace(doc, it, near) {
  const box = i => { const b = ES.bboxOf(i); return b; }, others = doc.items.filter(i => i !== it && !ES.WIRE.has(i.type) && i.type !== ES.NODE);
  const fits = (x, y) => { it.n[8] = x; it.n[9] = y; const b = box(it); return others.every(o => { const q = box(o); return b[2] + 6 <= q[0] || b[0] >= q[2] + 6 || b[3] + 6 <= q[1] || b[1] >= q[3] + 6; }); };
  let x0 = near ? near.n[8] : 0, y0 = near ? near.n[9] : 0;
  if (!near && others.length) { y0 = Math.max(...others.map(o => box(o)[3])) + 30; }
  for (let k = 1; k < 400; k++) { const x = Math.round((x0 + k * 30) / 3) * 3; if (fits(x, y0)) return; }
  fits(x0, y0 + 60);
}
function syncDevices(doc) {
  const d = doc.dist, R = ES.Real; if (!d || !d.linked || !R) return 0;
  ensureRefs(doc);
  const byRef = new Map(); for (const it of doc.items) { const k = ES.getDef(it.type).kind; if (DEV_KINDS.has(k) || k === 'mswitch' || k === 'mstarter') { const nm = ES.norm(it.t[0]); if (nm && !byRef.has(nm)) byRef.set(nm, it); } }
  const want = new Set(); let changed = 0, prev = [...byRef.values()].find(it => ES.getDef(it.type).kind === 'mswitch') || null;
  const ph3 = d.sup.ph === 3;
  const make = (code, name, props) => { const it = ES.newItem(code, 0, 0); it.t[0] = name; setProps(it, props); doc.items.push(it); schemaPlace(doc, it, prev); R.railPlace(doc, it.uid, prev && prev.uid, !prev); changed++; return it; };
  for (const g of d.groups) {
    if (!g.rcd) prev = null; // obvody bez chrániče: vlastní lišta (jinak by patřily k chrániči nalevo)
    if (g.rcd) { const k = ES.norm(g.ref); want.add(k); let it = byRef.get(k); if (!it) { it = make(g.rcd.poles >= 4 && ph3 ? 20006 : 20005, g.ref, { In: g.rcd.In, idn: g.rcd.idn, typ: g.rcd.typ }); byRef.set(k, it); } prev = it; }
    for (const c of g.circs) {
      const k = ES.norm(c.ref); want.add(k); let it = byRef.get(k);
      if (!it) { const three = c.ph === '3f' && ph3, fuse = c.ch === 'gG'; it = make(fuse ? (three ? 5001 : 5008) : (three ? 6009 : 6010), c.ref, fuse ? { In: c.In, p: c.name } : { r: c.ch + c.In, p: c.name }); byRef.set(k, it); }
      prev = it;
    }
  }
  for (const k of d.devs || []) if (!want.has(k)) {
    const it = byRef.get(k); if (!it || !DEV_KINDS.has(ES.getDef(it.type).kind)) continue;
    const g = R.scene(doc).devs.find(x => x.items.includes(it)), geo = g && { uid: g.uid, x: g.x, y: g.y, w: g.w, h: g.h };
    doc.items = doc.items.filter(i => i !== it); doc.real.wires = doc.real.wires.filter(w => w.a[0] !== it.uid && w.b[0] !== it.uid); delete doc.real.pos[it.uid]; delete doc.real.col[it.uid];
    if (geo) R.railClose(doc, geo); changed++;
  }
  d.devs = [...want];
  syncToDoc(doc);
  return changed;
}
// po přesunu obvodu v rozvaděči: přístroj se přesune na liště za přístroj předchozího obvodu (nebo chrániče)
function moveDevice(doc, ref) {
  const d = doc.dist, R = ES.Real; if (!d || !d.linked || !R) return;
  const order = []; for (const g of d.groups) { if (g.rcd && g.ref) order.push(g.ref); for (const c of g.circs) if (c.ref) order.push(c.ref); }
  const i = order.findIndex(r => ES.norm(r) === ES.norm(ref)); if (i < 0) return;
  const find = r => doc.items.find(it => ES.norm(it.t[0]) === ES.norm(r) && DEV_KINDS.has(ES.getDef(it.type).kind));
  const it = find(ref); if (!it) return;
  let pr = null; for (let k = i - 1; k >= 0 && !pr; k--) pr = find(order[k]);
  if (!pr) pr = doc.items.find(x => ES.getDef(x.type).kind === 'mswitch') || null;
  const g = R.scene(doc).devs.find(x => x.items.includes(it)); if (!g) return;
  const geo = { uid: g.uid, x: g.x, y: g.y, w: g.w, h: g.h };
  delete doc.real.pos[it.uid]; R.railClose(doc, geo); R.railPlace(doc, it.uid, pr && pr.uid);
}
// popisy a jmenovité hodnoty z rozvaděče zpět k přístrojům ve schématu / realitě
function syncToDoc(doc) {
  const d = doc.dist; if (!d) return 0; let n = 0;
  const byName = new Map(); for (const it of doc.items) { const k = ES.getDef(it.type).kind; if (RATED.has(k) || k === 'mstarter') { const nm = ES.norm(it.t[0]); if (nm) { if (!byName.has(nm)) byName.set(nm, []); byName.get(nm).push(it); } } }
  const upd = (it, ch) => { const P = props(it), before = it.t[1]; Object.assign(P, ch); setProps(it, P); if (it.t[1] !== before) n++; };
  for (const g of d.groups) {
    if (g.ref && g.rcd) for (const it of byName.get(ES.norm(g.ref)) || []) if (ES.getDef(it.type).kind === 'rcd') upd(it, { In: g.rcd.In, idn: g.rcd.idn, typ: g.rcd.typ });
    for (const c of g.circs) if (c.ref) for (const it of byName.get(ES.norm(c.ref)) || []) {
      const k = ES.getDef(it.type).kind;
      if (k === 'breaker') upd(it, { r: (c.ch === 'gG' ? 'B' : c.ch) + c.In, p: c.name });
      else if (k === 'fuse') upd(it, { In: c.In, p: c.name });
      else if (k === 'mstarter') upd(it, { p: c.name });
    }
  }
  return n;
}
// štítky pro popis rozvaděče (tisk 1 : 1, modul 17,5 mm)
function labels(d) {
  const L = [], ph3 = d.sup.ph === 3;
  L.push({ m: ph3 ? 3 : 2, a: '-Q0', b: (d.mainSw || d.sup.mainIn) + ' A', c: 'Hlavní vypínač' });
  if (d.sup.spd) L.push({ m: ph3 ? 4 : 2, a: '-FV1', b: 'SPD ' + d.sup.spd, c: 'Přepěťová ochrana' });
  let no = 0;
  for (const g of d.groups) {
    if (g.rcd) L.push({ m: g.rcd.poles, a: g.ref || '-FI' + rcdNo(d, g), b: g.rcd.In + ' A / ' + g.rcd.idn + ' mA, typ ' + g.rcd.typ, c: 'Proudový chránič', rcd: true });
    for (const c of g.circs) { no++; L.push({ m: c.ph === '3f' ? 3 : 1, a: c.ref || '-FA' + no, b: c.ch + c.In, c: c.name, no }); }
  }
  return L;
}

// ------------------------------------------------------------ rozvaděč → přístroje do schématu a reality
// Výchozí (návrh rozvaděče): jen přístroje rozvaděče – hlavní vypínač, chrániče, jističe – rozmístěné na lišty DIN
// (řada 12 modulů, skupina chrániče pokud možno v jedné řadě), bez spotřebičů a bez vodičů; zapojí si je uživatel.
// opt.full = celé zapojení: přívod, hlavní jistič, elektroměr, spotřebiče a barevné vodiče (ČSN EN 60445) i ve schématu.
// mode 'replace' = nahradí celé schéma a realitu, 'add' = přidá vedle stávajícího zapojení.
const WIRE_COL = { L1: '#7a4a22', L2: '#1b1b1b', L3: '#8d8d8d', N: '#2f80ed', PE: 'gnye' };
const RW = { breaker: n => n * 18, rcd: n => n * 18, mswitch: n => n * 18, fuse: n => n * 18, emeter3: () => 108, emeter: () => 72, supply: n => Math.max(34, n * 11 + 4), socket: () => 52, socket3: () => 70, load3: () => 96, motor3: () => 142, load: () => 56 };
function loadItemFor(c, ph3) {
  const k = c.kind, three = c.ph === '3f' && ph3;
  if (k === 'light') return 20111;
  if (k === 'cee') return c.In > 16 ? 20132 : 20131;
  if (k === 'motor') return three ? 1000 : 1002;
  if (k === 'stove' || (three && (k === 'heat' || k === 'other' || k === 'boiler'))) return 20133;
  if (['socket', 'bath', 'outdoor', 'wash'].includes(k)) return 20110;
  return 20134; // bojler, topení, jiný spotřebič 230 V
}
function toDoc(doc, d, mode, opt) {
  const full = !!(opt && opt.full);
  const R = ES.Real; if (!R) throw new Error('chybí modul reality');
  if (!doc.real) doc.real = ES.emptyReal();
  if (mode === 'replace') { doc.items = []; doc.real = ES.emptyReal(); doc.pcb = null; }
  if (mode !== 'replace') d.linked = false; // přidání vedle: označení se nesmí krýt se stávajícími přístroji
  ensureRefs(doc, d);
  const ph3 = d.sup.ph === 3, PH = ph3 ? ['L1', 'L2', 'L3'] : ['L1'];
  // posun vedle stávajícího zapojení
  let sx = 0, rx = 0;
  if (doc.items.length) {
    for (const it of doc.items) { const b = ES.bboxOf ? ES.bboxOf(it) : null; sx = Math.max(sx, b ? b[2] : it.n[8]); }
    sx = Math.ceil((sx + 30) / 3) * 3;
    for (const k in doc.real.pos) rx = Math.max(rx, doc.real.pos[k][0] + 160);
    for (const q of doc.real.rails || []) rx = Math.max(rx, q.x + q.w + 40);
  }
  const items = [], conn = [], rpos = {};
  const add = (code, name, x, y, extra) => { const it = ES.newItem(code, sx + x, y); it.t[0] = name; if (extra) extra(it); items.push(it); return it; };
  const P = (it, o) => setProps(it, o);
  const W = (a, ti, b, tj, pot) => { if (full) conn.push([a, ti, b, tj, pot]); };
  // --- schéma: hlavní řetězec svisle vlevo
  const X0 = full ? add(ph3 ? 3007 : 3008, '-X0', 0, 0) : null;
  const iN = ph3 ? 3 : 1, iPE = ph3 ? 4 : 2;
  const FA0 = !full ? null : add(ph3 ? 6009 : 6010, '-FA0', 0, 15, it => P(it, { r: d.sup.mainCh + d.sup.mainIn, p: 'Hlavní jistič před elektroměrem' }));
  PH.forEach((p, i) => W(X0, i, FA0, i, p));
  let src = PH.map((p, i) => [FA0, PH.length + i]), nSrc = [X0, iN]; const pe = [X0, iPE];
  let y = full ? 45 : 0, M = null;
  if (full && d.sup.meter) {
    M = add(ph3 ? 20130 : 20116, '-P1', 0, y);
    const nIn = ph3 ? 3 : 1, nOut = ph3 ? 7 : 3, lOut = i => (ph3 ? 4 : 2) + i;
    PH.forEach((p, i) => W(src[i][0], src[i][1], M, i, p)); W(nSrc[0], nSrc[1], M, nIn, 'N');
    src = PH.map((p, i) => [M, lOut(i)]); nSrc = [M, nOut]; y += 21;
  }
  const Q0 = add(ph3 ? 2004 : 2007, doc.items.some(it => ES.norm(it.t[0]) === 'Q0') ? nextName(doc, '-Q') : '-Q0', 0, y, it => P(it, { In: d.mainSw || d.sup.mainIn }));
  PH.forEach((p, i) => W(src[i][0], src[i][1], Q0, i, p));
  const bus = PH.map((p, i) => [Q0, PH.length + i]);
  // --- skupiny a obvody: chránič nahoře, pod ním jističe, pod nimi spotřebiče
  const YR = y + 30, YB = YR + 36, YL = YB + 45;
  let x = 0, no = 0, ki = 0;
  const realRows = [[]], loadsRow = [];
  if (full) { realRows[0].push(X0, FA0); if (M) realRows[0].push(M); }
  const din = [Q0], blocks = [[Q0]];
  for (const g of d.groups) {
    const blk = []; blk.own = !g.rcd; blocks.push(blk);
    let gsrc = bus, gN = nSrc, gx = x;
    if (g.rcd) {
      ki++; const four = g.rcd.poles >= 4 && ph3;
      const FI = add(four ? 20006 : 20005, g.ref || '-FI' + ki, x + 21, YR, it => P(it, { In: g.rcd.In, idn: g.rcd.idn, typ: g.rcd.typ }));
      g.ref = FI.t[0];
      const np = four ? 3 : 1, nIdx = four ? 3 : 1, half = four ? 4 : 2;
      for (let i = 0; i < np; i++) W(bus[i][0], bus[i][1], FI, i, PH[i]);
      W(nSrc[0], nSrc[1], FI, nIdx, 'N');
      gsrc = PH.map((p, i) => i < np ? [FI, half + i] : bus[i]); gN = [FI, half + nIdx];
      din.push(FI); blk.push(FI);
    }
    for (const c of g.circs) {
      no++; const three = c.ph === '3f' && ph3, fuse = c.ch === 'gG', pi = three ? 0 : Math.max(0, PH.indexOf(c.ph));
      const code = fuse ? (three ? 5001 : 5008) : (three ? 6009 : 6010);
      const F = add(code, c.ref || '-FA' + no, x + 21, YB, it => P(it, fuse ? { In: c.In, p: c.name } : { r: c.ch + c.In, p: c.name }));
      c.ref = F.t[0]; din.push(F); blk.push(F);
      const nb = three ? 3 : 1;
      for (let i = 0; i < nb; i++) { const s = gsrc[three ? i : pi]; W(s[0], s[1], F, i, PH[three ? i : pi]); }
      let lc = 0;
      if (full) {
        lc = loadItemFor(c, ph3); const ld = ES.getDef(lc);
        const Lp = add(lc, (lc === 20110 || lc === 20131 || lc === 20132 ? '-XS' : /^10/.test(String(lc)) ? '-M' : '-E') + no, x + 21, YL, it => {
          if (/^motor/.test(ld.kind)) it.t[9] = String(Math.round((+c.P || 0) / 100) / 10); else if (ld.defaults && ld.defaults[9] !== undefined) it.t[9] = String(Math.round(+c.P || 0));
        });
        loadsRow.push(Lp);
        // spotřebič: fáze z jističe, N z chrániče (skupiny), PE z přívodu
        const lab = ld.labels || [];
        const li = n => lab.indexOf(n);
        if (three) { ['L1', 'L2', 'L3'].forEach((p, i) => { const t = li(p) >= 0 ? li(p) : li(['U1', 'V1', 'W1'][i]); if (t >= 0) W(F, nb + i, Lp, t, p); }); }
        else { const t = li('L') >= 0 ? li('L') : li('U') >= 0 ? li('U') : 0; W(F, 1, Lp, t, PH[pi]); }
        if (li('N') >= 0) W(gN[0], gN[1], Lp, li('N'), 'N');
        if (li('PE') >= 0) W(pe[0], pe[1], Lp, li('PE'), 'PE');
      }
      x += !full ? (three ? 42 : 30) : three || lc === 20133 || lc === 1000 ? 60 : 42;
    }
    if (g.rcd && !g.circs.length) x += 42;
    x += 9;
  }
  // --- realita: lišty DIN (řada max. ~ 24 modulů), spotřebiče pod rozvaděčem
  const kindOf = it => ES.getDef(it.type).kind, wOf = it => { const dd = ES.getDef(it.type), f = RW[dd.kind] || (() => 60); return f(dd.kind === 'supply' ? dd.pots.length : dd.n || 1); };
  let rxx = rx; for (const it of realRows[0]) { rpos[it.uid] = [rxx, kindOf(it) === 'supply' ? 20 : 0]; rxx += wOf(it) + 14; }
  // lišty DIN: řada 12 modulů (17,5 mm, v realitě 18 mm), skupina chrániče se nedělí, pokud se vejde do jedné řady
  const MOD = 18, ROWM = 12, PITCH = 130, mods = it => Math.round(wOf(it) / MOD);
  // každá řada = jedna lišta DIN (TS 35); přístroje sedí středem na liště, zarovnané po modulech
  const RM = 10, hOf = it => kindOf(it) === 'fuse' ? 82 : 88, rails = [];
  let ry = full ? 150 : 0, used = 0;
  const railAt = y => { const cy = y + 44; if (!rails.some(q => q.y === cy)) rails.push({ x: rx, y: cy, w: ROWM * MOD + 2 * RM }); return cy; };
  for (const b of blocks.filter(b => b.length)) {
    const need = b.reduce((n, it) => n + mods(it), 0);
    if (used && ((used + need > ROWM && need <= ROWM) || b.own)) { ry += PITCH; used = 0; }
    for (const it of b) { const m = mods(it); if (used + m > ROWM && used) { ry += PITCH; used = 0; } const cy = railAt(ry); rpos[it.uid] = [rx + RM + used * MOD, cy - hOf(it) / 2]; used += m; }
  }
  let lx = rx, ly = ry + 220, rowH = 0;
  for (const it of loadsRow) { const w = wOf(it); if (lx + w > rx + 900 && lx > rx) { lx = rx; ly += rowH + 40; rowH = 0; } rpos[it.uid] = [lx, ly]; lx += w + 22; rowH = Math.max(rowH, 100); }
  doc.items.push(...items); Object.assign(doc.real.pos, rpos); doc.real.rails = (doc.real.rails || []).concat(rails);
  for (const [a, ti, b, tj, pot] of conn) doc.real.wires.push({ a: [a.uid, ti], b: [b.uid, tj], c: WIRE_COL[pot] || WIRE_COL.L1, p: [] });
  // --- schéma: vodiče podle stejných spojení, přetrasované bez překryvů
  const TY = { N: 4009, PE: 4010 };
  const join = conn.map(([a, ti, b, tj, pot]) => [ES.termsOf(a)[ti], ES.termsOf(b)[tj], TY[pot] || 4000]);
  const rr = full ? R.rerouteSchema(doc, join) : null;
  d.linked = true; d.devs = [...d.groups.filter(g => g.rcd && g.ref).map(g => ES.norm(g.ref)), ...allCircs(d).filter(c => c.ref).map(c => ES.norm(c.ref))];
  return { full, rails: rails.length, items: items.length, wires: conn.length, schemaWires: rr && rr.wires, failed: rr && rr.failed, spd: !!d.sup.spd };
}

// ------------------------------------------------------------ uložení
function toFile(d) { return d; }
function fromFile(j) {
  const d = Object.assign(empty(), j || {}); d.sup = Object.assign(empty().sup, (j && j.sup) || {});
  d.groups = (d.groups || []).map(g => ({ id: g.id || nid(), ref: g.ref || '', rcd: g.rcd ? Object.assign(newRcd(d), g.rcd) : null, circs: (g.circs || []).map(c => Object.assign(newCirc(c.kind || 'other'), c)) }));
  return d;
}
function hasData(d) { return !!(d && d.groups && d.groups.length); }

// ------------------------------------------------------------ rozvržení jednopólového schématu
const COLW = 34, HW = 66, GAP = 8, RH = 10, NAMEH = 74;
const ROWS = [['no', 'Obvod č.'], ['ph', 'Fáze'], ['br', 'Jistič'], ['cab', 'Kabel'], ['cx', 'Žíly × mm²'], ['len', 'Délka [m]'], ['met', 'Uložení'], ['P', 'Příkon [kW]'], ['ib', 'Ib [A]'], ['iz', 'Iz [A]'], ['du', 'ΔU [%]'], ['name', 'Název']];
function layout(d) {
  const L = { cols: [], groups: [], boxes: [] };
  const SX = HW + 22, BY = 214;
  L.SX = SX; L.BY = BY;
  let x = HW + 4;
  const SBY = BY + 58;
  d.groups.forEach((g, gi) => {
    const n = Math.max(g.circs.length, g.rcd ? 2 : 1), w = n * COLW;
    const G = { g, gi, x0: x, x1: x + w, cx: x + COLW / 2, sby: g.rcd ? SBY : BY };
    L.groups.push(G);
    g.circs.forEach((c, ci) => L.cols.push({ c, g, gi, ci, x0: x + ci * COLW, cx: x + ci * COLW + COLW / 2, top: G.sby }));
    if (!g.circs.length) L.cols.push({ c: null, g, gi, ci: 0, x0: x, cx: x + COLW / 2, top: G.sby, emptyGroup: true });
    x += w + GAP;
  });
  L.xEnd = Math.max(x - GAP, SX + 200);
  L.CY = SBY + 78; // spotřebič
  L.TY = L.CY + 22; // tabulka
  L.TH = (ROWS.length - 1) * RH + NAMEH;
  L.W = Math.max(L.xEnd + 10, SX + 330); L.H = L.TY + L.TH + 26;
  return L;
}
function hitTest(d, L, x, y) {
  for (const col of L.cols) if (col.c && x >= col.x0 && x < col.x0 + COLW && y >= col.top && y <= L.TY + L.TH) return { kind: 'circ', id: col.c.id };
  for (const G of L.groups) if (G.g.rcd && x >= G.x0 && x <= G.x1 && y >= L.BY && y < G.sby + 4) return { kind: 'group', id: G.g.id };
  for (const G of L.groups) if (!G.g.circs.length && x >= G.x0 && x <= G.x1 && y >= L.BY && y <= L.TY + L.TH) return { kind: 'group', id: G.g.id };
  if (x >= L.SX - 30 && x <= L.SX + 150 && y >= 0 && y <= L.BY + 4) return { kind: 'sup' };
  return null;
}

// ------------------------------------------------------------ kreslení (značky ČSN EN 60617)
const INK = '#1d1d1f', MUTE = '#6e6e73', ERR = '#d92b2b', WARN = '#e07b00', ACC = '#0a66e8';
const FONT = '-apple-system, "Helvetica Neue", Arial, sans-serif';
function ln(c, x1, y1, x2, y2) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
function tx(c, s, x, y, size, align, col, bold) { c.font = (bold ? '600 ' : '') + size + 'px ' + FONT; c.textAlign = align || 'left'; c.textBaseline = 'middle'; c.fillStyle = col || INK; c.fillText(s, x, y); }
function txv(c, s, x, y, size, col, bold, maxW) { // svislý text zdola nahoru
  c.save(); c.translate(x, y); c.rotate(-Math.PI / 2); c.font = (bold ? '600 ' : '') + size + 'px ' + FONT; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = col || INK;
  let t = String(s); if (maxW) while (t.length > 3 && c.measureText(t).width > maxW) t = t.slice(0, -2) + '…'; if (maxW && t !== String(s) && !t.endsWith('…')) t += '…';
  c.fillText(t, 0, 0); c.restore();
}
// spínací kontakt svisle mezi y0 a y0+24; zn: 'x' jistič, 'o' odpínač, '' vypínač
function contact(c, x, y0, mark, thermal) {
  ln(c, x, y0, x, y0 + 7); ln(c, x, y0 + 17, x, y0 + 24);
  ln(c, x, y0 + 17, x - 6, y0 + 7.5); // pohyblivý kontakt
  if (mark === 'x') { ln(c, x - 1.6, y0 + 5.4, x + 1.6, y0 + 8.6); ln(c, x - 1.6, y0 + 8.6, x + 1.6, y0 + 5.4); }
  if (mark === 'o') { c.beginPath(); c.arc(x, y0 + 7, 1.4, 0, 7); c.stroke(); }
  if (thermal) { c.save(); c.setLineDash([1.2, 1]); ln(c, x - 3, y0 + 12.3, x - 9, y0 + 12.3); c.restore(); c.beginPath(); c.rect(x - 13, y0 + 10, 4, 4.6); c.stroke(); }
}
function slashes(c, x, y, n) { // počet vodičů
  if (n <= 3) for (let i = 0; i < n; i++) { const yy = y + (i - (n - 1) / 2) * 2.4; ln(c, x - 2.4, yy + 1.4, x + 2.4, yy - 1.4); }
  else { ln(c, x - 2.4, y + 1.4, x + 2.4, y - 1.4); tx(c, String(n), x + 3.2, y - 2.2, 4.2, 'left'); }
}
function ground(c, x, y) { ln(c, x, y, x, y + 3); ln(c, x - 4, y + 3, x + 4, y + 3); ln(c, x - 2.6, y + 4.6, x + 2.6, y + 4.6); ln(c, x - 1.2, y + 6.2, x + 1.2, y + 6.2); }
function consumer(c, sym, x, y) { // y = horní bod přípojky
  c.save(); c.fillStyle = '#fff';
  if (sym === 'light') { c.beginPath(); c.arc(x, y + 6, 5, 0, 7); c.fill(); c.stroke(); ln(c, x - 3.5, y + 2.5, x + 3.5, y + 9.5); ln(c, x - 3.5, y + 9.5, x + 3.5, y + 2.5); }
  else if (sym === 'socket' || sym === 'cee') { c.beginPath(); c.arc(x, y + 9, 5.5, Math.PI, 0); c.closePath(); c.fill(); c.stroke(); ln(c, x - 6, y + 3.6, x + 6, y + 3.6); ln(c, x, y, x, y + 3.6); if (sym === 'cee') tx(c, '3~', x, y + 12.5, 3.6, 'center'); else ln(c, x - 6, y + 11.5, x + 6, y + 11.5); }
  else if (sym === 'motor') { c.beginPath(); c.arc(x, y + 7, 6, 0, 7); c.fill(); c.stroke(); tx(c, 'M', x, y + 6, 5.5, 'center', INK, true); tx(c, '3~', x, y + 10.4, 3, 'center'); }
  else { c.beginPath(); c.rect(x - 7, y + 1, 14, 11); c.fill(); c.stroke(); const lab = sym === 'stove' ? 'SP' : sym === 'boiler' ? 'B' : sym === 'heat' ? '≈' : '~'; tx(c, lab, x, y + 6.6, sym === 'heat' ? 7 : 5, 'center', INK, true); }
  c.restore();
}
function rcdSym(c, x, y0) { // chránič: kontakt + součtový transformátor
  contact(c, x, y0, 'x');
  c.beginPath(); c.ellipse(x, y0 + 30, 4.2, 2, 0, 0, 7); c.stroke();
  ln(c, x, y0 + 24, x, y0 + 36);
  c.save(); c.setLineDash([1.2, 1]); ln(c, x - 4.2, y0 + 30, x - 9, y0 + 30); ln(c, x - 9, y0 + 30, x - 9, y0 + 12.3); ln(c, x - 9, y0 + 12.3, x - 3, y0 + 12.3); c.restore();
}
function draw(c, d, L, opt) {
  opt = opt || {}; const res = opt.res || calc(d), S = d.sup, ph3 = S.ph === 3;
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  // papír
  c.fillStyle = '#fff'; if (!opt.noPaper) { c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = opt.shadow ? 12 : 0; c.fillRect(-10, -10, L.W + 20, L.H + 20); c.restore(); }
  c.strokeStyle = INK; c.lineWidth = 0.5;
  // titulek
  tx(c, (d.name ? d.name + ' – ' : '') + (d.title || 'Rozvaděč') + ' · jednopólové schéma', 0, 6, 8, 'left', INK, true);
  const sysTxt = (ph3 ? '3/N/PE AC 400/230 V 50 Hz' : '1/N/PE AC 230 V 50 Hz') + ', ' + (S.net || 'TN-C-S');
  // přívod
  const SX = L.SX, BY = L.BY;
  c.lineWidth = 0.6;
  ln(c, SX, 22, SX, 48); slashes(c, SX, 34, ph3 ? 5 : 3);
  tx(c, 'Přívod: ' + sysTxt, SX + 8, 26, 5.5, 'left');
  tx(c, (S.cabType || 'CYKY-J') + ' ' + (ph3 ? 5 : 3) + '×' + csTxt(S.cs) + ', ' + fmt(+S.len || 0) + ' m, uložení ' + S.method + ' (Iz ≈ ' + res.izSup + ' A, ΔU ' + fmt(res.dUsup, 2) + ' %)', SX + 8, 33, 4.8, 'left', MUTE);
  contact(c, SX, 48, 'x', true); tx(c, '-FA0', SX + 5, 56, 5.5, 'left', INK, true); tx(c, S.mainCh + S.mainIn + '/' + (ph3 ? 3 : 1) + ' – hlavní jistič před elektroměrem', SX + 5, 63, 4.8, 'left', MUTE);
  ln(c, SX, 72, SX, 84);
  if (S.meter) { c.beginPath(); c.rect(SX - 6, 84, 12, 12); c.stroke(); tx(c, 'kWh', SX, 90, 3.8, 'center', INK, true); tx(c, '-P1  elektroměr (' + (ph3 ? '3f' : '1f') + ')', SX + 10, 90, 4.8, 'left', MUTE); }
  else ln(c, SX, 84, SX, 96);
  ln(c, SX, 96, SX, 128);
  // rám rozvaděče
  c.save(); c.setLineDash([3, 2]); c.lineWidth = 0.4; c.strokeRect(HW - 2, 112, L.xEnd - HW + 8, L.TY - 118); c.restore();
  tx(c, (d.name || 'RE1') + ' · ' + (d.title || 'Rozvaděč'), L.xEnd + 2, 116.5, 5, 'right', MUTE, true);
  contact(c, SX, 128, 'o'); tx(c, '-Q0', SX + 5, 136, 5.5, 'left', INK, true); tx(c, (d.mainSw || S.mainIn) + ' A/' + (ph3 ? 3 : 1) + ' – hlavní vypínač', SX + 5, 143, 4.8, 'left', MUTE);
  ln(c, SX, 152, SX, BY);
  // přepěťová ochrana
  if (S.spd) {
    const y = 166, X = SX + 34; ln(c, SX, y, X, y); c.beginPath(); c.arc(SX, y, 0.9, 0, 7); c.fillStyle = INK; c.fill();
    ln(c, X, y, X, y + 6); c.beginPath(); c.rect(X - 4, y + 6, 8, 14); c.stroke(); ln(c, X - 2.6, y + 18, X + 2.6, y + 8); ln(c, X + 2.6, y + 8, X + 1, y + 8.4); ln(c, X, y + 20, X, y + 25); ground(c, X, y + 25);
    tx(c, '-FV1', X + 7, y + 10, 5.5, 'left', INK, true); tx(c, 'přepěťová ochrana ' + S.spd, X + 7, y + 17, 4.8, 'left', MUTE);
  }
  // přípojnice
  c.lineWidth = 1.6; ln(c, HW + 2, BY, L.xEnd, BY); c.lineWidth = 0.5;
  tx(c, ph3 ? 'L1, L2, L3, N, PE' : 'L, N, PE', HW + 2, BY - 4, 4.4, 'left', MUTE);
  c.beginPath(); c.arc(SX, BY, 1.2, 0, 7); c.fillStyle = INK; c.fill();
  // skupiny
  const sel = opt.sel || null;
  for (const G of L.groups) {
    const g = G.g;
    if (g.rcd) {
      const x = G.cx, r = g.rcd, y0 = BY + 6, on = sel && sel.kind === 'group' && sel.id === g.id;
      if (on) { c.save(); c.fillStyle = 'rgba(10,102,232,.10)'; c.fillRect(G.x0 + 1, BY + 2, G.x1 - G.x0 - 2, G.sby - BY - 2); c.restore(); }
      c.lineWidth = 0.6; ln(c, x, BY, x, y0); rcdSym(c, x, y0); ln(c, x, y0 + 36, x, G.sby);
      tx(c, g.ref || '-FI' + rcdNo(d, g), x + 4, y0 + 6, 5.2, 'left', INK, true);
      tx(c, r.In + '/' + fmt(r.idn / 1000, 3) + ' A', x + 4, y0 + 13, 4.6, 'left', MUTE);
      tx(c, r.poles + 'P, typ ' + r.typ, x + 4, y0 + 19.5, 4.6, 'left', MUTE);
      c.lineWidth = 1.1; ln(c, G.x0 + COLW / 2, G.sby, Math.max(G.x0 + COLW / 2, G.x0 + (g.circs.length - 0.5) * COLW), G.sby); c.lineWidth = 0.5;
      c.beginPath(); c.arc(x, G.sby, 1, 0, 7); c.fillStyle = INK; c.fill();
    }
  }
  // obvody
  const tY = L.TY;
  for (const col of L.cols) {
    if (!col.c) { tx(c, '(prázdná skupina)', col.cx - COLW / 2 + 2, col.top + 20, 4.4, 'left', MUTE); continue; }
    const k = KINDS[col.c.kind] || KINDS.other, r = res.circ[col.c.id] || { no: 0 }, x = col.cx, cc = col.c, on = sel && sel.kind === 'circ' && sel.id === cc.id;
    const st = r.lvl === 'err' ? ERR : r.lvl === 'warn' ? WARN : null;
    if (on || st) { c.save(); c.fillStyle = on ? 'rgba(10,102,232,.12)' : r.lvl === 'err' ? 'rgba(217,43,43,.08)' : 'rgba(224,123,0,.08)'; c.fillRect(col.x0 + 1, col.top + 2, COLW - 2, tY + L.TH - col.top - 2); c.restore(); }
    c.lineWidth = 0.6;
    if (col.top === BY) { c.beginPath(); c.arc(x, BY, 1, 0, 7); c.fillStyle = INK; c.fill(); }
    ln(c, x, col.top, x, col.top + 8); contact(c, x, col.top + 8, 'x', true);
    txv(c, (cc.ref || '-FA' + r.no) + '  ' + cc.ch + cc.In + '/' + (cc.ph === '3f' ? 3 : 1), x + 5, col.top + 32, 4.8, INK, true);
    ln(c, x, col.top + 32, x, L.CY); slashes(c, x, col.top + 50, cores(cc));
    txv(c, cableTxt(cc), x + 5, L.CY - 2, 4.2, MUTE, false, 40);
    consumer(c, k.sym, x, L.CY);
    // tabulka
    const vals = {
      no: String(r.no), ph: cc.ph === '3f' ? 'L1,2,3' : ph3 ? cc.ph : 'L', br: cc.ch + cc.In, cab: cc.cabType || 'CYKY-J', cx: cores(cc) + '×' + csTxt(cc.cs), len: fmt(+cc.len || 0), met: cc.method,
      P: fmt((+cc.P || 0) / 1000, 2), ib: fmt(r.ib || 0, 1), iz: fmt(r.iz || 0, 1), du: fmt(r.dUt || 0, 2),
    };
    ROWS.forEach(([key], i) => {
      const yy = tY + i * RH + RH / 2;
      if (key === 'name') { txv(c, cc.name, x, tY + i * RH + NAMEH - 3, 5, INK, false, NAMEH - 6); return; }
      let col_ = INK; if (key === 'du' && r.dUt > r.lim) col_ = WARN; if (key === 'br' && (r.ib > cc.In || cc.In > r.iz)) col_ = ERR; if (key === 'iz' && cc.In > r.iz) col_ = ERR; if (key === 'no' && st) col_ = st;
      tx(c, vals[key], x, yy, key === 'no' ? 5.6 : 4.8, 'center', col_, key === 'no');
    });
  }
  // mřížka tabulky
  c.lineWidth = 0.35; c.strokeStyle = INK;
  const x0 = HW - 2, x1 = L.xEnd + 6, yB = tY + L.TH;
  c.strokeRect(0, tY, x1, L.TH);
  for (let i = 1; i < ROWS.length; i++) ln(c, 0, tY + i * RH, x1, tY + i * RH);
  ln(c, x0, tY, x0, yB);
  for (const col of L.cols) { ln(c, col.x0, tY, col.x0, yB); }
  ROWS.forEach(([, nm], i) => tx(c, nm, 3, i === ROWS.length - 1 ? tY + i * RH + 8 : tY + i * RH + RH / 2, 4.8, 'left', MUTE, true));
  // souhrn
  const sx = Math.max(SX + 150, L.xEnd - 150), sy = 40;
  tx(c, 'Bilance', sx, sy, 5.6, 'left', INK, true);
  const lines = [
    'Instalovaný příkon Pi = ' + fmt(res.Pi / 1000, 1) + ' kW',
    'Soudobost β = ' + fmt(res.beta, 2) + ' → Pp = ' + fmt(res.Pp / 1000, 1) + ' kW',
    'Soudobý proud Ip = ' + fmt(res.Ip, 1) + ' A (hlavní jistič ' + S.mainIn + ' A)',
  ];
  if (ph3) lines.push('Fáze: L1 ' + fmt(res.kw.L1 / 1000, 1) + ' · L2 ' + fmt(res.kw.L2 / 1000, 1) + ' · L3 ' + fmt(res.kw.L3 / 1000, 1) + ' kW');
  lines.push(res.nErr ? '✖ Chyby: ' + res.nErr + (res.nWarn ? ', upozornění: ' + res.nWarn : '') : res.nWarn ? '⚠ Upozornění: ' + res.nWarn : '✔ Kontrola bez chyb');
  lines.forEach((s, i) => tx(c, s, sx, sy + 8 + i * 7, 4.8, 'left', i === lines.length - 1 ? (res.nErr ? ERR : res.nWarn ? WARN : '#2e9e3e') : INK, i === lines.length - 1));
  tx(c, 'Hodnoty Iz jsou orientační (Cu, PVC, 30 °C, bez přepočtu na seskupení). Výuková pomůcka – nenahrazuje projekt ani revizi.', 0, L.H - 6, 4.2, 'left', MUTE);
  c.restore();
}

ES.Dist = { moveDevice, nextName, ensureRefs, syncDevices, toDoc, props, setProps, devInfo, ratingText, FUSE_COL, fromDoc, syncToDoc, labels, pickCable, loadKind, IN, CS, IZ, METHODS, KINDS, KIND_ORDER, TEMPLATES, ROWS, empty, newRcd, newGroup, newCirc, allCircs, calc, design, balance, template, toFile, fromFile, hasData, layout, hitTest, draw, cableTxt, cores, ibOf, izOf, dUof, rcdNo, fmt };
})(typeof window !== "undefined" ? window : globalThis);
