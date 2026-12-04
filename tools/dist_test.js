// Testy rozvaděče a jednopólového schématu.  Spuštění: jsc app/core.js app/dist.js tools/dist_test.js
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
print(fails ? fails + ' CHYB' : 'VŠE OK');
