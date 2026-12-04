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
    const r = g.rcd, nm = 'Chránič -FI' + rcdNo(d, g);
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
    let cs = CS.find(v => v >= k.cs && izOf(c.method, ph3 ? 3 : 2, v) >= c.In && dUof(ib, +c.len || 0, v, +c.cos || 1, ph3) + res0.dUsup <= k.dU);
    c.cs = cs || CS.find(v => izOf(c.method, ph3 ? 3 : 2, v) >= c.In) || CS[CS.length - 1];
  }
  if (only) return;
  // přívod: kabel podle hlavního jističe
  const ph3 = S.ph === 3;
  S.cs = CS.find(v => v >= 6 && izOf(S.method, ph3 ? 3 : 2, v) >= S.mainIn && dUof(res0.Ip, +S.len || 0, v, 0.95, ph3) <= 1.5) || S.cs;
  if (!d.mainSw || d.mainSw < S.mainIn) d.mainSw = IN.find(v => v >= S.mainIn && v >= 32) || 63;
  for (const g of d.groups) if (g.rcd && g.rcd.In < S.mainIn) g.rcd.In = IN.find(v => v >= S.mainIn && v >= 25) || 63;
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

// ------------------------------------------------------------ uložení
function toFile(d) { return d; }
function fromFile(j) {
  const d = Object.assign(empty(), j || {}); d.sup = Object.assign(empty().sup, (j && j.sup) || {});
  d.groups = (d.groups || []).map(g => ({ id: g.id || nid(), rcd: g.rcd ? Object.assign(newRcd(d), g.rcd) : null, circs: (g.circs || []).map(c => Object.assign(newCirc(c.kind || 'other'), c)) }));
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
      tx(c, '-FI' + rcdNo(d, g), x + 4, y0 + 6, 5.2, 'left', INK, true);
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
    txv(c, '-FA' + r.no + '  ' + cc.ch + cc.In + '/' + (cc.ph === '3f' ? 3 : 1), x + 5, col.top + 32, 4.8, INK, true);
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

ES.Dist = { IN, CS, IZ, METHODS, KINDS, KIND_ORDER, TEMPLATES, ROWS, empty, newRcd, newGroup, newCirc, allCircs, calc, design, balance, template, toFile, fromFile, hasData, layout, hitTest, draw, cableTxt, cores, ibOf, izOf, dUof, rcdNo, fmt };
})(typeof window !== "undefined" ? window : globalThis);
