// Měření trasování na desce podobné 4kanálovému ovladači relé (jsc app/core.js app/elec.js app/pcb.js tools/pcb_bench.js)
function benchDoc() {
  const doc = { items: [], trailer: ES.DEFAULT_TRAILER }, add = (code, x, y, name, t) => { const it = ES.newItem(code, x, y); it.t[0] = name; Object.assign(it.t, t || {}); doc.items.push(it); return it; };
  const T = (it, i) => ES.termsOf(it)[i], wire = (a, b) => { const w = ES.newItem(4000, a[0], a[1]); w.n[10] = b[0]; w.n[11] = b[1]; doc.items.push(w); };
  const net = pts => { for (let i = 1; i < pts.length; i++) wire(pts[i - 1], pts[i]); };
  const U1 = add(20301, 30, 60, 'U1'), G1 = add(20201, 30, 240, 'G1', { 6: '24' });
  const K = [], Q = [], D = [], R = [], L = [];
  for (let i = 0; i < 4; i++) {
    K.push(add(20245, 200 + i * 40, 60, 'K' + (i + 1))); D.push(add(20220, 190 + i * 40, 60, 'D' + (5 + i)));
    Q.push(add(20228, 180 + i * 16, 150, 'Q' + (i + 1))); R.push(add(20210, 420 + i * 24, 60, 'R' + (i + 1), { 6: '3.3k' })); L.push(add(20222, 420 + i * 24, 80, 'D' + (1 + i)));
  }
  const B = ES.Elec.BOARDS[20301], pin = n => T(U1, B.idx[n]);
  net([T(G1, 0), ...Q.map(q => T(q, 0)), ...K.map(k => T(k, 2))]);                       // +24 V: kolektory, COM
  net([T(G1, 1), pin('GND'), ...K.map(k => T(k, 0)), ...D.map(d => T(d, 0)), ...L.map(l => T(l, 1))]); // GND
  for (let i = 0; i < 4; i++) {
    net([T(Q[i], 2), T(K[i], 1), T(D[i], 1)]);       // emitor – cívka – katoda diody
    net([T(Q[i], 1), pin('D' + (9 + i))]);            // báze – Arduino
    net([T(K[i], 4), T(R[i], 0)]); net([T(R[i], 1), T(L[i], 0)]);
  }
  return doc;
}
if (typeof BENCH_MAIN === "undefined" ? !/\.cad$|^x$/.test(arguments[0] || "") : BENCH_MAIN) {
  const t0 = Date.now(), doc = benchDoc(); ES.PCB.sync(doc); const fr = doc.pcb._fresh; delete doc.pcb._fresh;
  const budget = +(arguments[0] || 1500), r = ES.PCB.autoroute(doc, { budget });
  print('deska ' + doc.pcb.W + '×' + doc.pcb.H + ', součástek ' + ES.PCB.scene(doc).fps.length + ', nevedeno ' + r.failed + ', DRC ' + ES.PCB.drc(ES.PCB.scene(doc)).length + ', ' + (Date.now() - t0) + ' ms');
}
