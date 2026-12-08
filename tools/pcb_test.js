// Test plošného spoje: jsc app/core.js app/elec.js app/pcb.js app/info.js tools/pcb_bench.js tools/pcb_test.js -- Priklady/*.cad
let bad = 0; const ok = (c, m) => { if (!c) { bad++; print('CHYBA: ' + m); } };
for (const f of arguments) {
  const doc = ES.parseCad(readFile(f)); ES.PCB.sync(doc); ES.PCB.placeAll(doc);
  const sc0 = ES.PCB.scene(doc); if (!sc0.fps.length) continue;
  const r = ES.PCB.autoroute(doc), sc = ES.PCB.scene(doc), drc = ES.PCB.drc(sc);
  ok(drc.length === 0, f + ': izolační mezery ' + drc.length);
  // žádný spoj nesmí spojit dvě různé sítě
  ok(ES.PCB.validate(doc) === 0, f + ': spoj přes dvě sítě');
  // uložení a načtení zachová desku
  const d2 = ES.parseCad(ES.serializeCad(doc));
  ok(d2.pcb && d2.pcb.tracks.length === doc.pcb.tracks.length && Object.keys(d2.pcb.pos).length === Object.keys(doc.pcb.pos).length, f + ': uložení DPS');
  // propojky doplní zbytek
  ES.PCB.addJumpers(doc); ok(ES.PCB.ratsnest(ES.PCB.scene(doc)).length === 0, f + ': po propojkách zbývají spoje');
  print(f.replace(/.*\//, '') + ': ' + sc.fps.length + ' součástek, vedeno ' + doc.pcb.tracks.filter(t => !t.j).length + ' spojů, propojek ' + doc.pcb.tracks.filter(t => t.j).length + ', ' + r.ms + ' ms');
}
// rozteč: uživatelská hodnota se projeví na ploškách
{ const doc = { items: [], trailer: ES.DEFAULT_TRAILER }; const it = ES.newItem(20210, 0, 0); it.t[0] = 'R1'; doc.items.push(it);
  doc.pcb = ES.PCB.empty('s'); doc.pcb.fp[it.uid] = { p: 7.62 }; const f = ES.PCB.footprint(it, doc.pcb, null);
  ok(Math.abs(f.pads[1].x - f.pads[0].x - 7.62) < 1e-9, 'rozteč 7,62 mm'); }
// info o všech součástkách z palety
{ let miss = 0; for (const c of ES.CATS) for (const k of c.items) if (!ES_INFO.get(k)) miss++; ok(miss === 0, 'chybí info u ' + miss + ' součástek'); }
// deska 4kanálového ovladače relé: úhledné rozmístění (řady) + trasování nechá nejvýš 6 nevedených spojů (dřív ~25)
if (typeof benchDoc === 'function') { const d = benchDoc(); ES.PCB.sync(d); delete d.pcb._fresh; const r = ES.PCB.autoplace(d, { budget: 4000, fromSchema: false });
  ok(r.failed <= 6 && !ES.PCB.drc(ES.PCB.scene(d)).length, 'relé deska: nevedeno ' + r.failed);
  { const sc = ES.PCB.scene(d), K = sc.fps.filter(f => /^K\d/.test(f.name)); ok(K.every(f => (Math.abs(f.y - K[0].y) < 0.01 || Math.abs(f.x - K[0].x) < 0.01) && f.r === K[0].r), 'relé v jedné řadě, stejně natočená'); } print('Deska s relé: nevedeno ' + r.failed + ' z 41 spojů, ' + r.ms + ' ms'); }
// plošky s roztečí 2,54 mm (TO-92) nesmí být blíž než 0,9 mm; přídavek na podleptání nesmí slít měď
if (typeof benchDoc === 'function') { const d = benchDoc(); ES.PCB.sync(d); delete d.pcb._fresh; ES.PCB.autoplace(d, { budget: 1500, fromSchema: false }); const sc = ES.PCB.scene(d), q = sc.fps.find(f => /^Q/.test(f.name));
  ok(q && Math.hypot(q.pads[0].x - q.pads[1].x, q.pads[0].y - q.pads[1].y) - 2 * q.pads[0].r >= 0.89, 'TO-92: mezera mezi ploškami ≥ 0,9 mm');
  const G = ES.PCB.growMap(sc, 0.2); let after = Infinity; sc.pads.forEach((a, i) => sc.pads.forEach((b, j) => { if (j > i && !(a.net != null && a.net === b.net)) after = Math.min(after, Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r - G.pg[i] / 2 - G.pg[j] / 2); }));
  ok(after >= Math.min(ES.PCB.GROW_GAP, G.minGap) - 0.001, 'přídavek na podleptání nezmenší mezeru pod 0,5 mm (' + after.toFixed(2) + ' mm)'); }
// oprava mezer před tiskem: spoj vedený přes cizí plošku tranzistoru se smaže a znovu natrasuje
if (typeof benchDoc === 'function') { const d = benchDoc(); ES.PCB.sync(d); delete d.pcb._fresh; ES.PCB.autoplace(d, { budget: 1500, fromSchema: false }); let sc = ES.PCB.scene(d);
  ok(!ES.PCB.shortedPins(sc).length, 'žádná součástka nemá vývody spojené ve schématu');
  const q = sc.fps.find(f => /^Q/.test(f.name)), a = q.abs[0], b = q.abs[2], far = sc.pads.find(p => p.net === a.net && p.fp !== q);
  d.pcb.tracks.push({ net: a.net, pts: [[a.x, a.y], [b.x + 0.3, b.y], [far.x, far.y]] });
  const bad0 = ES.PCB.drc(ES.PCB.scene(d)).length, f = ES.PCB.fixClearance(d, 3000);
  ok(bad0 > 0 && f.bad === 0, 'spoj přes cizí plošku: DRC ' + bad0 + ' → po opravě ' + f.bad + ' (přetrasováno ' + f.removed + ', nevedeno ' + f.failed + ')'); }
// motiv mědi: plošky nesmí dostat zděděný obrys (stroke-width 1 = 1 mm by je zvětšil a slil)
if (typeof benchDoc === 'function') { const d = benchDoc(); ES.PCB.sync(d); delete d.pcb._fresh; ES.PCB.autoplace(d, { budget: 800, fromSchema: false }); const sv = ES.PCB.svg(d, 'cu', false, 0.1);
  ok(!/<g[^>]*stroke=/.test(sv) && !(sv.match(/<(circle|rect)[^>]*fill="#000"[^>]*>/g) || []).some(x => /stroke="(?!none)/.test(x)), 'motiv mědi: plošky bez obrysu (velikost plošek odpovídá)'); }
print(bad ? 'CHYB: ' + bad : 'DPS OK');
