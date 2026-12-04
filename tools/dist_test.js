// Testy rozvaděče a jednopólového schématu.  Spuštění: jsc tools/jsc_shim.js app/core.js app/symbols.js app/dist.js app/real.js tools/dist_test.js
let fails = 0; const ok = (c, m) => { if (!c) { fails++; print('FAIL: ' + m); } else print('ok: ' + m); };
const D = ES.Dist, near = (a, b, t) => Math.abs(a - b) <= t;
// 1) jeden zásuvkový obvod 2 kW, B16, 2,5 mm², 20 m, uložení C
{ const d = D.empty(); d.sup.len = 0; const g = D.newGroup(d); g.circs.push(D.newCirc('socket', 'Zásuvky', 2000, { len: 20, cs: 2.5, In: 16, method: 'C' })); d.groups.push(g);
  const r = D.calc(d), c = r.circ[g.circs[0].id];
  ok(near(c.ib, 8.70, 0.01), 'Ib = ' + c.ib.toFixed(2) + ' A'); ok(c.iz === 27, 'Iz (2,5 mm², C, 2 zatížené) = ' + c.iz + ' A');
  ok(near(c.dU, 1.08, 0.01), 'ΔU = ' + c.dU.toFixed(2) + ' %'); ok(c.lvl === 'ok', 'obvod bez chyb'); }
// 2) zásuvky bez chrániče = chyba; jistič 20 A na 1,5 mm² = chyba
{ const d = D.empty(); const g = D.newGroup(d, false); g.circs.push(D.newCirc('socket', 'Zásuvky', 2000)); g.circs.push(D.newCirc('light', 'Světla', 300, { In: 20, cs: 1.5, method: 'A1' })); d.groups.push(g);
  const r = D.calc(d); ok(r.issues.some(i => i.lvl === 'err' && /chráničem/.test(i.msg)), 'zásuvky bez chrániče 30 mA → chyba');
  ok(r.issues.some(i => i.lvl === 'err' && /nechrání kabel/.test(i.msg)), 'B20 na 1,5 mm² → chyba'); }
{ const d = D.empty(); const g = D.newGroup(d); g.circs.push(D.newCirc('socket', 'Z', 2000, { In: 25 })); d.groups.push(g); ok(D.calc(d).issues.some(i => i.lvl === 'err' && /nejvýše jističem 16 A/.test(i.msg)), 'zásuvky na B25 → chyba'); }
// 3) šablony: po návrhu bez chyb, fáze vyvážené
for (const [k, n] of D.TEMPLATES) { const d = D.template(k), r = D.calc(d);
  ok(r.nErr === 0, 'šablona ' + n + ': ' + D.allCircs(d).length + ' obvodů, chyb ' + r.nErr + ', upozornění ' + r.nWarn + (r.nErr ? ' – ' + r.issues.filter(i => i.lvl === 'err').map(i => i.msg).join(' | ') : '')); }
// 4) dlouhé světelné vedení → návrh zvětší průřez kvůli úbytku
{ const d = D.empty(); d.sup.len = 0; const g = D.newGroup(d); g.circs.push(D.newCirc('light', 'Venkovní světla', 1500, { len: 60 })); d.groups.push(g); D.design(d);
  const c = g.circs[0], r = D.calc(d); ok(c.cs > 1.5 && r.circ[c.id].dUt <= 3, 'světla 1,5 kW na 60 m: návrh ' + c.cs + ' mm², ΔU ' + r.circ[c.id].dUt.toFixed(2) + ' %'); }
// 5) vyvážení fází
{ const d = D.empty(); const g = D.newGroup(d); for (let i = 0; i < 6; i++) g.circs.push(D.newCirc('socket', 'Z' + i, 2000)); d.groups.push(g); D.balance(d);
  const r = D.calc(d); ok(r.kw.L1 === 4000 && r.kw.L2 === 4000 && r.kw.L3 === 4000, 'vyvážení: L1 ' + r.kw.L1 + ' W, L2 ' + r.kw.L2 + ' W, L3 ' + r.kw.L3 + ' W'); }
// 6) uložení do .cad a zpět
{ const doc = { items: [], trailer: ES.DEFAULT_TRAILER, dist: D.template('rd') }; const back = ES.parseCad(ES.serializeCad(doc));
  ok(back.dist && D.allCircs(back.dist).length === D.allCircs(doc.dist).length && back.dist.groups[2].circs[1].kind === 'cee', 'rozvaděč přežije uložení do .cad (' + D.allCircs(back.dist).length + ' obvodů)'); }
// 7) rozvržení a zásah myší
{ const d = D.template('byt'), L = D.layout(d), col = L.cols[2], h = D.hitTest(d, L, col.cx, L.TY + 5); ok(h && h.kind === 'circ' && h.id === col.c.id, 'klik do sloupce obvodu ho vybere'); }
// 8) rozvaděč postavený v realitě → jednopólové schéma (přívod, vypínač, chránič, 2 jističe 1P, 1 jistič 3P)
{ const doc = { items: [], trailer: ES.DEFAULT_TRAILER, real: ES.emptyReal() }, A = (code, name, t) => { const it = ES.newItem(code, 0, 0); it.t[0] = name; for (const k in (t || {})) it.t[k] = t[k]; doc.items.push(it); doc.real.pos[it.uid] = [doc.items.length * 30, 0]; return it; };
  const W = (a, i, b, j) => doc.real.wires.push({ a: [a.uid, i], b: [b.uid, j], c: 'auto', p: [] });
  const X = A(3007, '-X0'), Q = A(2004, '-Q0', { 1: 'In=40' }), FI = A(20006, '-FI1', { 1: 'In=40;idn=30;typ=A' }), F1 = A(6010, '-FA1', { 1: 'r=B16;p=Zásuvky kuchyň' }), F2 = A(6010, '-FA2', { 1: 'r=B10' }), F3 = A(6009, '-FA3', { 1: 'r=B16' });
  const S1 = A(20110, '-XS1'), S2 = A(20110, '-XS2'), E1 = A(20111, '-E1'), SP = A(20133, '-E2');
  [0, 1, 2].forEach(i => W(X, i, Q, i)); [0, 1, 2].forEach(i => W(Q, i + 3, FI, i)); W(X, 3, FI, 3);
  W(FI, 4, F1, 0); W(FI, 5, F2, 0); [0, 1, 2].forEach(i => W(Q, i + 3, F3, i));
  W(F1, 1, S1, 0); W(S1, 0, S2, 0); W(FI, 7, S1, 1); W(S1, 1, S2, 1); W(X, 4, S1, 2);
  W(F2, 1, E1, 0); W(FI, 7, E1, 1); W(X, 4, E1, 2);
  [0, 1, 2].forEach(i => W(F3, i + 3, SP, i)); W(X, 3, SP, 3); W(X, 4, SP, 4);
  const r = D.fromDoc(doc, null), d = r.dist, cs = D.allCircs(d), by = n => cs.find(c => c.ref === n);
  ok(r.real && r.circs === 3 && d.sup.ph === 3 && d.mainSw === 40, 'z reality: 3 obvody, 3f přívod, vypínač 40 A (' + r.notes.join(' ') + ')');
  ok(by('-FA1') && by('-FA1').kind === 'socket' && by('-FA1').name === 'Zásuvky kuchyň' && by('-FA1').P === 2000 && by('-FA1').ph === 'L1', 'FA1: zásuvky 2×, popis, fáze L1 (' + JSON.stringify(by('-FA1') && [by('-FA1').kind, by('-FA1').name, by('-FA1').P, by('-FA1').ph]) + ')');
  ok(by('-FA2') && by('-FA2').kind === 'light' && by('-FA2').In === 10 && by('-FA2').ph === 'L2', 'FA2: světlo, B10, L2');
  ok(by('-FA3') && by('-FA3').kind === 'stove' && by('-FA3').ph === '3f', 'FA3: sporák 3f');
  ok(d.groups.length === 2 && d.groups[0].ref === '-FI1' && d.groups[0].circs.length === 2 && d.groups[0].rcd.idn === 30 && !d.groups[1].rcd, 'chránič -FI1 se 2 obvody, sporák bez chrániče');
  // úprava v rozvaděči se zapíše zpět k přístrojům
  by('-FA2').name = 'Světla obývák'; by('-FA2').In = 6; D.syncToDoc(Object.assign(doc, { dist: d }));
  ok(F2.t[1] === 'r=B6;p=Světla obývák' && F2.t[3] === '2', 'popis a jištění se zapíšou k jističi v realitě (' + F2.t[1] + '), popisy svorek zůstanou');
  const back = ES.parseCad(ES.serializeCad(doc)); ok(back.items.find(i => i.t[0] === '-FA2').t[1] === 'r=B6;p=Světla obývák', 'hodnoty jističe přežijí uložení do .cad');
  const r2 = D.fromDoc(doc, d); ok(D.allCircs(r2.dist).find(c => c.ref === '-FA2').name === 'Světla obývák', 'opakované převzetí zachová popisy'); }
// 9) opačný směr: rozvaděč → přístroje do reality a schématu; zpětné převzetí dá totéž, schéma odpovídá realitě
if (ES.Real) for (const key of ['byt', 'rd', 'chata']) {
  const d = D.template(key), doc = { items: [], trailer: ES.DEFAULT_TRAILER, real: ES.emptyReal() }, st = D.toDoc(doc, d, 'replace', { full: true });
  const back = D.fromDoc(doc, null), a = D.allCircs(d), b = D.allCircs(back.dist);
  const same = a.length === b.length && a.every(c => { const x = b.find(y => y.ref === c.ref); return x && x.ph === c.ph && x.In === c.In && x.ch === c.ch && x.name === c.name && (x.kind === c.kind || (c.kind === 'heat' && x.kind === 'boiler') || (c.kind === 'heat' && x.kind === 'stove')); });
  ok(same && back.dist.groups.filter(g => g.rcd).length === d.groups.filter(g => g.rcd).length, 'šablona ' + key + ' → realita (' + st.items + ' přístrojů, ' + st.wires + ' vodičů) → zpět: obvody, fáze a jištění souhlasí' + (same ? '' : ' ' + JSON.stringify(a.map(c => [c.ref, c.kind, c.ph, c.In])) + ' vs ' + JSON.stringify(b.map(c => [c.ref, c.kind, c.ph, c.In]))) + (back.notes.length ? ' – ' + back.notes.join(' ') : ''));
  const cmp = ES.Real.compare(doc); ok(!cmp.missing.length && !cmp.extra.length, 'schéma ' + key + ' odpovídá realitě (' + st.schemaWires + ' úseků, chybí ' + cmp.missing.length + ', navíc ' + cmp.extra.length + ', bez volné cesty ' + st.failed + ')');
  const sim = ES.simStart(doc, true); for (let i = 0; i < 5; i++) ES.simStep(sim, 0.05); ok(!/[Zz]krat/.test(sim.msg || ''), 'simulace reality bez zkratu' + (sim.msg ? ': ' + sim.msg : ''));
}
// 10) návrh rozvaděče: jen přístroje na lištách DIN (řada 12 modulů), bez spotřebičů a vodičů
if (ES.Real) { const d = D.template('rd'), doc = { items: [], trailer: ES.DEFAULT_TRAILER, real: ES.emptyReal() }, st = D.toDoc(doc, d, 'replace');
  const kinds = doc.items.map(i => ES.getDef(i.type).kind), rows = {};
  for (const it of doc.items) { const p = doc.real.pos[it.uid], w = (ES.getDef(it.type).n || 1); rows[p[1]] = (rows[p[1]] || 0) + w; }
  const grpRow = d.groups.filter(g => g.rcd).every(g => { const ys = new Set([g.ref, ...g.circs.map(c => c.ref)].map(r => doc.real.pos[doc.items.find(i => i.t[0] === r).uid][1])); return ys.size === 1; });
  ok(!doc.real.wires.length && kinds.every(k => ['breaker', 'rcd', 'mswitch', 'fuse'].includes(k)) && Object.values(rows).every(m => m <= 12) && grpRow,
    'návrh rozvaděče: ' + st.items + ' přístrojů na ' + Object.keys(rows).length + ' lištách (' + Object.values(rows).join(', ') + ' modulů), bez vodičů a spotřebičů, skupiny chráničů v jedné řadě');
  ok(D.allCircs(d).every(c => doc.items.some(i => i.t[0] === c.ref && D.devInfo(i).popis === c.name)), 'jističe mají označení a popis obvodu z rozvaděče');
  const sc = ES.Real.scene(doc), onr = sc.devs.map(g => ES.Real.onRail(g, doc.real.rails));
  ok(doc.real.rails.length === Object.keys(rows).length && onr.every(i => i >= 0), 'lišty DIN: ' + doc.real.rails.length + ', všechny přístroje na nich sedí');
  const back = ES.parseCad(ES.serializeCad(doc)); ok(back.real.rails.length === doc.real.rails.length && back.real.rails[1].y === doc.real.rails[1].y, 'lišty přežijí uložení do .cad'); }
// 11) lišty: prodloužení, přimknutí k sousedovi, synchronizace rozvaděč ⇄ realita, jedinečná označení
if (ES.Real) {
  const RL = ES.Real, d = D.template('byt'), doc = { items: [], trailer: ES.DEFAULT_TRAILER, real: ES.emptyReal(), dist: d }; D.toDoc(doc, d, 'replace');
  const names = () => doc.items.map(i => ES.norm(i.t[0])), uniq = () => new Set(names()).size === names().length;
  const sc = () => RL.scene(doc), dev = ref => sc().devs.find(g => ES.norm(g.name) === ES.norm(ref));
  // rozvaděč zpět z nezapojených přístrojů na lištách: skupiny podle lišt
  const back = D.fromDoc(doc, null).dist;
  const again = D.fromDoc(doc, d).dist; ok(D.allCircs(again).every(c => c.kind === D.allCircs(d).find(x => x.ref === c.ref).kind), 'opakované převzetí nezapojených přístrojů zachová druh obvodů');
  ok(back.groups.filter(g => g.rcd).map(g => g.ref + ':' + g.circs.length).join() === d.groups.filter(g => g.rcd).map(g => g.ref + ':' + g.circs.length).join(), 'nezapojené přístroje na lištách → rozvaděč: jističe patří k chrániči nalevo na téže liště (' + back.groups.map(g => (g.ref || 'bez') + ':' + g.circs.length).join(', ') + ')');
  // přidání obvodu do 1. skupiny → nový jistič hned za posledním jističem skupiny, ostatní se odsunou, lišta se prodlouží
  const g1 = d.groups[0], last = g1.circs[g1.circs.length - 1], before = dev(last.ref), rail = RL.onRail(before, doc.real.rails), w0 = doc.real.rails[rail].w;
  const nc = D.newCirc('socket', 'Zásuvky – předsíň', 1000); nc.ref = D.nextName(doc, '-FA'); g1.circs.push(nc); D.syncDevices(doc);
  const ng = dev(nc.ref), lastRow = sc().devs.filter(g => RL.onRail(g, doc.real.rails) === rail);
  ok(ng && RL.onRail(ng, doc.real.rails) === rail && Math.abs(ng.x - (before.x + before.w)) < 0.01 && doc.real.rails[rail].w >= Math.max(...lastRow.map(g => g.x + g.w)) - doc.real.rails[rail].x + RL.RAIL_M - 0.01 && uniq(),
    'nový obvod v rozvaděči → jistič ' + nc.ref + ' na liště hned za ' + last.ref + ' (lišta ' + w0 + ' → ' + doc.real.rails[rail].w + ' mm), označení jedinečná');
  // přesah přes lištu: žádné překrytí
  const ov = sc().devs.filter(g => RL.onRail(g, doc.real.rails) === rail).sort((a, b) => a.x - b.x); ok(ov.every((g, i) => !i || g.x >= ov[i - 1].x + ov[i - 1].w - 0.01), 'přístroje na liště se nepřekrývají');
  // smazání obvodu → jistič zmizí a sousedé se přisunou
  const del = g1.circs[0], dx = dev(del.ref).x, nxt = dev(g1.circs[1].ref); g1.circs.shift(); D.syncDevices(doc);
  ok(!dev(del.ref) && Math.abs(dev(g1.circs[0].ref).x - dx) < 0.01, 'smazaný obvod → jistič zmizí z lišty, sousedé se přisunou');
  // přichycení: přetažení jističe za konec plné lišty → lišta se prodlouží; mezera 9 mm se zavře
  const ext = RL.snapToRail(sc().devs, doc.real.rails, [{ g: dev(g1.circs[0].ref), x: doc.real.rails[rail].x + doc.real.rails[rail].w + 20, y: dev(g1.circs[0].ref).y }], new Set([dev(g1.circs[0].ref).uid]));
  ok(ext && ext.ext.w > doc.real.rails[rail].w, 'puštění za koncem lišty → lišta se prodlouží (' + doc.real.rails[rail].w + ' → ' + (ext && ext.ext.w) + ' mm)');
  const A = dev(g1.circs[1].ref), Bn = sc().devs.filter(g => RL.onRail(g, doc.real.rails) === rail).sort((a, b) => a.x - b.x).slice(-1)[0];
  const sn = RL.snapToRail(sc().devs, doc.real.rails, [{ g: A, x: Bn.x + Bn.w + 9, y: A.y }], new Set([A.uid]));
  ok(sn && Math.abs(sn.pos.get(A.uid)[0] - (Bn.x + Bn.w)) < 0.01, 'puštění 9 mm od souseda → přimkne se těsně k němu');
}
print(fails ? fails + ' CHYB' : 'VŠE OK');
