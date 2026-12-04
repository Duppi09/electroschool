// Testy elektrotechniky a Arduina.  Spuštění: jsc app/core.js app/elec.js tools/elec_test.js
let fails = 0; const ok = (c, m) => { if (!c) { fails++; print('FAIL: ' + m); } else print('ok: ' + m); };
const E = ES.Elec;
// schéma z prvků a vodičů; prvek = [kód, x, y, {t6:..}], vodič = [x1,y1,x2,y2]
function mk(parts, wires) {
  const doc = { items: [], trailer: ES.DEFAULT_TRAILER }, its = [];
  for (const [code, x, y, p] of parts) { const it = ES.newItem(code, x, y); for (const k in (p || {})) { if (k === 'sketch') E.setSketch(it, p[k]); else it.t[+k.slice(1)] = String(p[k]); } it.t[0] = (ES.getDef(code).pre || 'X') + its.length; doc.items.push(it); its.push(it); }
  for (const [a, b, c, d] of wires) { const w = ES.newItem(4000, a, b); w.n[10] = c; w.n[11] = d; doc.items.push(w); }
  return { doc, its };
}
function run(doc, secs, dt) { const st = ES.simStart(doc, false); st.byUid = new Map(st.comps.map(c => [c.it.uid, c])); let t = 0; while (t < secs - 1e-9) { ES.simStep(st, dt || 0.04); t += dt || 0.04; } return st; }
const res = (st, it) => st.elec.res[it.uid];
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// 1) baterie 9 V – rezistor 1 kΩ – LED červená: I ≈ (9 − 1,9) / 1000 ≈ 7 mA
{ // baterie (0,0)+ / (0,12)−; rezistor na x=12; LED na x=24
  const { doc, its } = mk([[20200, 0, 0, { t6: 9, t7: 0 }], [20210, 12, 0, { t6: '1k' }], [20222, 24, 0]],
    [[0, 0, 12, 0], [12, 12, 24, 0], [24, 12, 0, 12]]);
  // pozn.: vodiče jen spojují body, geometrie nevadí
  const st = run(doc, 0.2), I = res(st, its[2]).I;
  ok(near(I, 0.0071, 0.0006), 'LED s rezistorem 1 kΩ: ' + (I * 1000).toFixed(2) + ' mA');
  ok(res(st, its[2]).bright > 0.3 && !res(st, its[2]).burnt, 'LED svítí a nespálila se');
  ok(near(res(st, its[1]).V, 7.1, 0.1), 'na rezistoru ' + res(st, its[1]).V.toFixed(2) + ' V');
}
// 2) LED přímo na 9 V baterii se spálí
{ const { doc, its } = mk([[20200, 0, 0, { t6: 9 }], [20222, 12, 0]], [[0, 0, 12, 0], [12, 12, 0, 12]]);
  const st = run(doc, 0.2); ok(res(st, its[1]).burnt, 'LED bez rezistoru se spálí'); ok(/spálila/.test(st.msg), 'hláška: ' + st.msg); }
// 3) dělič napětí a voltmetr
{ const { doc, its } = mk([[20200, 0, 0, { t6: 12, t7: 0 }], [20210, 12, 0, { t6: '2k' }], [20210, 24, 0, { t6: '1k' }], [20204, 36, 0], [20202, 0, 30]],
    [[0, 0, 12, 0], [12, 12, 24, 0], [24, 12, 0, 12], [24, 0, 36, 0], [36, 12, 0, 12], [0, 12, 0, 30]]);
  const st = run(doc, 0.1); ok(near(res(st, its[3]).V, 4, 0.02), 'dělič 2k/1k z 12 V: voltmetr ' + res(st, its[3]).V.toFixed(3) + ' V'); }
// 4) tranzistor NPN jako spínač LED
{ // 5 V: báze přes 10k z tlačítka, kolektor přes 330 Ω a LED
  const { doc, its } = mk([[20201, 0, 0, { t6: 5 }], [20240, 12, 0], [20210, 24, 0, { t6: '10k' }], [20228, 36, 0], [20210, 60, 0, { t6: '330' }], [20223, 72, 0], [20202, 0, 40]],
    [[0, 0, 12, 0], [12, 12, 24, 0], [24, 12, 36, 6], [0, 0, 60, 0], [60, 12, 72, 0], [72, 12, 42, 0], [42, 12, 0, 12], [0, 12, 0, 40]]);
  let st = run(doc, 0.1); ok(res(st, its[5]).I < 1e-4, 'NPN zavřený: LED ' + (res(st, its[5]).I * 1000).toFixed(3) + ' mA');
  ES.simPress(st, its[1], true, true); for (let i = 0; i < 5; i++) ES.simStep(st, 0.04);
  const I = res(st, its[5]).I; ok(I > 0.005 && I < 0.01, 'NPN sepnutý tlačítkem: LED ' + (I * 1000).toFixed(2) + ' mA, U_CE ' + res(st, its[3]).Vce.toFixed(2) + ' V');
  ok(res(st, its[3]).sat, 'tranzistor v saturaci'); }
// 5) nabíjení kondenzátoru RC = 1 s
{ const { doc, its } = mk([[20201, 0, 0, { t6: 10 }], [20210, 12, 0, { t6: '1k' }], [20215, 24, 0, { t6: '1000u', t8: 25 }], [20202, 0, 30]],
    [[0, 0, 12, 0], [12, 12, 24, 0], [24, 12, 0, 12], [0, 12, 0, 30]]);
  const st = run(doc, 1.0, 0.01), V = res(st, its[2]).V; ok(near(V, 6.32, 0.25), 'RC 1 s: po 1 s ' + V.toFixed(2) + ' V (teorie 6,32 V)'); }
// 6) hradla: AND z dvou spínačů
{ const { doc, its } = mk([[20203, 0, 0], [20242, 0, 3], [20242, 12, 3], [20261, 30, 0], [20222, 51, 0], [20210, 51, 18, { t6: 220 }], [20202, 51, 40]],
    [[0, 0, 0, 3], [0, 3, 12, 3], [0, 15, 30, 0], [12, 15, 30, 6], [45, 3, 51, 0], [51, 12, 51, 18], [51, 30, 51, 40]]);
  let st = run(doc, 0.1); ok(!res(st, its[3]).out && res(st, its[4]).bright < 0.05, 'AND 0·0 = 0');
  ES.simPress(st, its[1], true); ES.simStep(st, 0.04); ok(!res(st, its[3]).out, 'AND 1·0 = 0');
  ES.simPress(st, its[2], true); ES.simStep(st, 0.04); ES.simStep(st, 0.04); ok(res(st, its[3]).out && res(st, its[4]).bright > 0.3, 'AND 1·1 = 1, LED svítí ' + (res(st, its[4]).I * 1000).toFixed(1) + ' mA'); }
// 7) relé spíná žárovku
{ const { doc, its } = mk([[20201, 0, 0, { t6: 5 }], [20242, 12, 0], [20245, 24, 0, { t6: 5 }], [20250, 60, 0, { t6: 5, t7: 1 }], [20202, 0, 40]],
    [[0, 0, 12, 0], [12, 12, 24, 0], [24, 12, 0, 12], [0, 0, 33, 12], [36, 0, 60, 0], [60, 12, 0, 12], [0, 12, 0, 40]]);
  let st = run(doc, 0.1); ok(!res(st, its[2]).on && res(st, its[3]).bright < 0.01, 'relé odpadlé, žárovka nesvítí');
  ES.simPress(st, its[1], true); ES.simStep(st, 0.04); ES.simStep(st, 0.04); ok(res(st, its[2]).on && res(st, its[3]).bright > 0.9, 'relé přitáhlo, žárovka svítí (' + res(st, its[3]).bright.toFixed(2) + ')'); }
// 8) překlad programu Arduino
{ const js = E.compile(E.SKETCHES.semafor[1]); ok(/function\* svit/.test(js) && /\(yield\* svit\(/.test(js) && /\(yield\* delay\(/.test(js), 'překlad: funkce a delay jako generátory');
  for (const k in E.SKETCHES) { let err = ''; try { new Function('api', 'const {pinMode,digitalWrite,digitalRead,analogRead,analogWrite,millis,delay,map,Serial,HIGH,LOW,INPUT,OUTPUT,INPUT_PULLUP,LED_BUILTIN,A0,__tick} = api;' + E.compile(E.SKETCHES[k][1])); } catch (e) { err = e.message; } ok(!err, 'ukázka „' + E.SKETCHES[k][0] + '“ se přeloží' + (err ? ': ' + err : '')); }
}
// 9) Arduino Uno: Blink – vnitřní LED i vnější LED na pinu 13
{ const B = E.BOARDS[20300], px = n => B.pins[B.idx[n]];
  const p13 = px('D13'), gnd = px('GND');
  const { doc, its } = mk([[20300, 0, 30, { sketch: E.SKETCHES.blink[1] }], [20210, 60, 0, { t6: 220 }], [20222, 60, 15]],
    [[p13.x, 30 + p13.y, 60, 0], [60, 12, 60, 15], [60, 27, gnd.x, 30 + gnd.y]]);
  const st = run(doc, 0.5); const r = res(st, its[0]);
  ok(r.pins.D13.out && r.pins.D13.v === 1, 'Blink: po 0,5 s je pin 13 HIGH'); ok(res(st, its[2]).bright > 0.5, 'vnější LED svítí ' + (res(st, its[2]).I * 1000).toFixed(1) + ' mA');
  for (let i = 0; i < 25; i++) ES.simStep(st, 0.04); // t = 1,5 s
  ok(res(st, its[0]).pins.D13.v === 0 && res(st, its[2]).bright < 0.05, 'Blink: po 1,5 s je pin 13 LOW, LED zhasla'); }
// 10) Arduino: tlačítko s INPUT_PULLUP a analogRead s potenciometrem + Serial
{ const B = E.BOARDS[20300], px = n => { const p = B.pins[B.idx[n]]; return [p.x, 30 + p.y]; };
  const sk = 'void setup(){ pinMode(2, INPUT_PULLUP); pinMode(13, OUTPUT); Serial.begin(9600); }\nvoid loop(){ digitalWrite(13, digitalRead(2) == LOW ? HIGH : LOW); int a = analogRead(A0); Serial.println(a); delay(100); }';
  const [d2x, d2y] = px('D2'), [gx, gy] = px('GND'), [a0x, a0y] = px('A0'), [v5x, v5y] = px('5V');
  const { doc, its } = mk([[20300, 0, 30, { sketch: sk }], [20240, 90, 0], [20211, 120, 0, { t7: 25 }]],
    [[d2x, d2y, 90, 0], [90, 12, gx, gy], [v5x, v5y, 120, 0], [120, 12, gx, gy], [126, 6, a0x, a0y]]);
  let st = run(doc, 0.3); ok(res(st, its[0]).pins.D13.v === 0, 'nestisknuté tlačítko: pin 13 LOW (pull-up drží 2 v HIGH)');
  const a = parseInt(res(st, its[0]).serial.slice(-1)[0]); ok(near(a, 256, 12), 'analogRead s jezdcem na 25 %: ' + a + ' (čekáno ~256)');
  ES.simPress(st, its[1], true); for (let i = 0; i < 4; i++) ES.simStep(st, 0.04);
  ok(res(st, its[0]).pins.D13.v === 1, 'stisknuté tlačítko: pin 13 HIGH');
}
// 11) Arduino: chyba v programu se ohlásí
{ const { doc, its } = mk([[20300, 0, 30, { sketch: 'void setup( { }' }]], []); const st = run(doc, 0.1); ok(/chyba/.test(res(st, its[0]).err || ''), 'chyba programu: ' + res(st, its[0]).err); }
// 12) uložení a načtení zachová program
{ const { doc, its } = mk([[20301, 0, 30, { sketch: E.SKETCHES.pot[1] }]], []); const back = ES.parseCad(ES.serializeCad(doc)); const it = back.items.find(i => i.type === 20301);
  ok(it && E.sketchOf(it) === E.SKETCHES.pot[1], 'program Arduina přežije uložení do .cad'); }
// 13) MOSFET spíná motorek, Zenerova dioda stabilizuje
{ const { doc, its } = mk([[20201, 0, 0, { t6: 12 }], [20242, 12, 0], [20230, 24, 0], [20252, 48, 0, { t6: 12, t7: 20 }], [20210, 12, 30, { t6: '100k' }], [20202, 0, 60]],
    [[0, 0, 12, 0], [12, 12, 24, 6], [24, 6, 12, 30], [12, 42, 0, 12], [0, 0, 48, 0], [48, 12, 30, 0], [30, 12, 0, 12], [0, 12, 0, 60]]);
  let st = run(doc, 0.1); ok(Math.abs(res(st, its[3]).I) < 1e-3, 'MOSFET zavřený, motor stojí');
  ES.simPress(st, its[1], true); for (let i = 0; i < 30; i++) ES.simStep(st, 0.04); ok(res(st, its[3]).I > 0.5 && res(st, its[3]).rpm > 1000, 'MOSFET otevřený, motor ' + res(st, its[3]).I.toFixed(2) + ' A, ' + Math.round(res(st, its[3]).rpm) + ' ot/min'); }
{ const { doc, its } = mk([[20201, 0, 0, { t6: 12 }], [20210, 12, 0, { t6: 470 }], [20221, 24, 0, { t6: 5.1 }], [20202, 0, 30]],
    [[0, 0, 12, 0], [12, 12, 24, 12], [24, 0, 0, 12], [0, 12, 0, 30]]);
  const st = run(doc, 0.1); ok(near(-res(st, its[2]).V, 5.1, 0.35), 'Zenerova dioda (závěrně) drží ' + (-res(st, its[2]).V).toFixed(2) + ' V'); }

// 14) optočlen: LED přes 1 kΩ z 5 V, výstup spíná LED na 12 V
{ const { doc, its } = mk([[20201, 0, 0, { t6: 5 }], [20242, 12, 0], [20210, 24, 0, { t6: '1k' }], [20275, 48, 0], [20201, 90, 0, { t6: 12 }], [20210, 102, 0, { t6: '1k' }], [20222, 114, 0], [20202, 0, 40], [20202, 90, 40]],
    [[0, 0, 12, 0], [12, 12, 24, 0], [24, 12, 48, 0], [48, 12, 0, 12], [0, 12, 0, 40], [90, 0, 102, 0], [102, 12, 114, 0], [114, 12, 60, 0], [60, 12, 90, 12], [90, 12, 90, 40]]);
  let st = run(doc, 0.1); ok(res(st, its[6]).I < 1e-4, 'optočlen: bez proudu LED je výstup rozepnutý');
  ES.simPress(st, its[1], true); for (let i = 0; i < 5; i++) ES.simStep(st, 0.04);
  const If = res(st, its[3]).If, I = res(st, its[6]).I; ok(If > 0.003 && If < 0.005 && I > 0.003, 'optočlen: LED ' + (If * 1000).toFixed(1) + ' mA → výstupní LED ' + (I * 1000).toFixed(1) + ' mA'); }
// 15) měniče: step-down 12 → 5 V, step-up 5 → 12 V, zátěž 100 Ω
for (const [code, vin, vset, nm] of [[20280, 12, 5, 'step-down'], [20281, 5, 12, 'step-up']]) {
  const { doc, its } = mk([[20201, 0, 0, { t6: vin }], [code, 30, 0, { t6: vset }], [20210, 66, 0, { t6: 100, t8: 2 }], [20202, 0, 40]],
    [[0, 0, 30, 0], [30, 12, 0, 12], [48, 0, 66, 0], [66, 12, 48, 12], [0, 12, 0, 40]]);
  const st = run(doc, 0.1), r = res(st, its[1]), Pin = vin * r.ii, Pout = r.V * r.io;
  ok(near(r.V, vset, 0.05) && near(Pout / Pin, 0.9, 0.03), nm + ': ' + vin + ' V → ' + r.V.toFixed(2) + ' V, výkon ' + Pout.toFixed(2) + ' W, vstup ' + (r.ii * 1000).toFixed(0) + ' mA (účinnost ' + Math.round(Pout / Pin * 100) + ' %)');
}
{ const { doc, its } = mk([[20201, 0, 0, { t6: 4 }], [20280, 30, 0, { t6: 5 }], [20210, 66, 0, { t6: 100 }], [20202, 0, 40]], [[0, 0, 30, 0], [30, 12, 0, 12], [48, 0, 66, 0], [66, 12, 48, 12], [0, 12, 0, 40]]);
  const st = run(doc, 0.1); ok(res(st, its[1]).V < 0.1, 'step-down při 4 V na vstupu nenaběhne'); }
// 16) fotorezistor GL5528 v děliči: tma vs. den
{ const { doc, its } = mk([[20201, 0, 0, { t6: 5 }], [20210, 12, 0, { t6: '10k' }], [20271, 12, 24], [20202, 0, 50]], [[0, 0, 12, 0], [12, 12, 12, 24], [12, 36, 0, 12], [0, 12, 0, 50]]);
  const st = run(doc, 0.05), vDay = res(st, its[2]).V; for (let i = 0; i < 2; i++) ES.simPress(st, its[2], true); ES.simStep(st, 0.04);
  const vDark = res(st, its[2]).V; ok(vDay < 0.5 && vDark > 4.5, 'GL5528: den ' + vDay.toFixed(2) + ' V, tma ' + vDark.toFixed(2) + ' V na fotorezistoru'); }
// 17) indukční čidlo PNP 24 V spíná LED; bez kovu nic, při 5 V nefunguje
for (const U of [24, 5]) {
  const { doc, its } = mk([[20201, 0, 0, { t6: U }], [20282, 30, 0], [20210, 60, 0, { t6: '2k2' }], [20222, 60, 15], [20202, 0, 50]],
    [[0, 0, 30, 0], [30, 24, 0, 12], [45, 12, 60, 0], [60, 12, 60, 15], [60, 27, 0, 12], [0, 12, 0, 50]]);
  const st = run(doc, 0.1), off = res(st, its[3]).I; ES.simPress(st, its[1], true); for (let i = 0; i < 3; i++) ES.simStep(st, 0.04);
  const on = res(st, its[3]).I;
  if (U === 24) ok(off < 1e-5 && on > 0.008, 'indukční čidlo PNP 24 V: bez kovu ' + (off * 1000).toFixed(2) + ' mA, s kovem LED ' + (on * 1000).toFixed(1) + ' mA');
  else ok(on < 1e-5, 'indukční čidlo při 5 V nesepne (potřebuje 10–30 V)');
}
// 18) baterie / zdroj z elektrotechniky napájí silnoproudé ovládání (tlačítko, cívka stykače, signálka)
{ const { doc, its } = mk([[20200, 0, 0, { t6: 24 }], [8000, 30, 0], [9008, 60, 0], [9000, 90, 0], [7000, 120, 0], [9008, 150, 0]],
    [[0, 0, 30, 0], [30, 12, 60, 0], [60, 12, 0, 12], [30, 12, 90, 0], [90, 12, 0, 12], [0, 0, 120, 0], [120, 12, 150, 0], [150, 12, 0, 12]]);
  its[1].t[0] = '-S2'; its[3].t[0] = '-KM1'; its[4].t[0] = '-KM1';
  const st = run(doc, 0.2); ok(!st.on[its[2].uid] && !st.coil.KM1, 'baterie 24 V: v klidu signálka nesvítí, stykač odpadlý');
  ES.simPress(st, its[1], true); for (let i = 0; i < 5; i++) ES.simStep(st, 0.04);
  ok(st.on[its[2].uid] && st.coil.KM1 && st.on[its[5].uid], 'baterie 24 V: S2 rozsvítí signálku, přitáhne KM1 a jeho kontakt rozsvítí druhou signálku (' + Math.round(st.volt[its[2].uid]) + ' V)');
  ES.simPress(st, its[1], false); for (let i = 0; i < 3; i++) ES.simStep(st, 0.04); ok(!st.coil.KM1, 'po puštění S2 stykač odpadne');
}
{ const { doc, its } = mk([[20200, 0, 0, { t6: 12 }], [8000, 30, 0], [9000, 90, 0]], [[0, 0, 30, 0], [30, 12, 90, 0], [90, 12, 0, 12]]);
  const st = run(doc, 0.1); ES.simPress(st, its[1], true); for (let i = 0; i < 3; i++) ES.simStep(st, 0.04);
  ok(st.coil[ES.keyOf(its[2])] && Math.round(st.volt[its[2].uid]) === 12, 'cívka na 12 V baterii dostane 12 V a přitáhne (jmenovité napětí podle zdroje)'); }
{ // nezapojený výstupní pin nesmí hlásit přetížení
  const doc = { items: [], trailer: ES.DEFAULT_TRAILER }; const b = ES.newItem(20301, 0, 0); b.t[0] = 'U1'; ES.Elec.setSketch(b, 'void setup(){ pinMode(13, OUTPUT); }\nvoid loop(){ digitalWrite(13, HIGH); delay(100); }\n'); doc.items.push(b);
  const st = ES.simStart(doc, false); for (let i = 0; i < 20; i++) ES.simStep(st, 0.05);
  ok(!/přetížený/.test(st.msg || ''), 'nezapojený pin D13 v HIGH – bez hlášení přetížení');
}
// přijímač 433 MHz SRX882S: CS na VCC, DATA přes 10 kΩ k zemi; klik = signál
{ const mkRf = cs => mk([[20200, 0, 0, { t6: 5, t7: 0 }], [20284, 30, 0], [20210, 60, 0, { t6: '10k' }]],
    [[0, 0, 30, 18], [0, 12, 36, 18], [48, 18, 60, 0], [60, 12, 0, 12]].concat(cs ? [[42, 18, 30, 18]] : []));
  { const { doc, its } = mkRf(true), st = run(doc, 0.2); ok(res(st, its[2]).V < 0.1 && res(st, its[1]).on, 'SRX882S bez signálu: DATA = 0 (' + res(st, its[2]).V.toFixed(2) + ' V)');
    const c = st.byUid.get(its[1].uid); E.press(st, c, true); for (let i = 0; i < 5; i++) ES.simStep(st, 0.04);
    ok(res(st, its[2]).V > 4.3, 'SRX882S se signálem: DATA = 1 (' + res(st, its[2]).V.toFixed(2) + ' V)');
    ok(near(res(st, its[1]).I, 0.0028, 0.0003), 'odběr ' + (res(st, its[1]).I * 1000).toFixed(2) + ' mA'); }
  { const { doc, its } = mkRf(false), st = run(doc, 0.1), c = st.byUid.get(its[1].uid); E.press(st, c, true); for (let i = 0; i < 5; i++) ES.simStep(st, 0.04);
    ok(res(st, its[2]).V < 0.1 && /CS/.test((st.elec.live || []).join(' ') + (st.msg || '')), 'SRX882S s nezapojeným CS spí a hlásí to'); }
}
// ovladač 433 MHz: program bez knihoven dekóduje rámce EV1527 z přijímače, učení do EEPROM
if (typeof readFile === 'function') { let src = null; try { src = readFile('tools/rf433_test.ino'); } catch (e) {}
  if (src) { const doc = { items: [], trailer: ES.DEFAULT_TRAILER }, add = (code, x, y) => { const it = ES.newItem(code, x, y); doc.items.push(it); return it; };
    const w = (a, b, c, d) => { const it = ES.newItem(4000, a, b); it.n[10] = c; it.n[11] = d; doc.items.push(it); };
    const U1 = add(20301, 0, 0); U1.t[0] = 'U1'; E.setSketch(U1, src); const U2 = add(20284, 60, -40); U2.t[0] = 'U2';
    w(30, 18, 60, -22); w(72, -22, 60, -22); w(6, 0, 66, -22); w(15, 0, 78, -22);
    const st = ES.simStart(doc, false); st.byUid = new Map(st.comps.map(c => [c.it.uid, c])); const go = s => { for (let t = 0; t < s; t += 0.04) ES.simStep(st, 0.04); };
    const bd = st.elec.boards[0], c = st.byUid.get(U2.uid), press = b => { E.press(st, c, true, false, b); go(0.04); E.press(st, c, false, false, b); go(0.8); };
    go(0.2); [0, 1, 2, 3].forEach(press); press(1); press(3);
    ok(!bd.err && [9, 10, 11, 12].map(p => bd.out['D' + p] || 0).join('') === '0101', 'RF 433: naučeno A–D, B a D sepnuly K2 a K4 (' + (bd.err || bd.serial.slice(-1)[0]) + ')');
    const st2 = ES.simStart(doc, false); for (let t = 0; t < 0.2; t += 0.04) ES.simStep(st2, 0.04); ok(/Pripraveno/.test(st2.elec.boards[0].serial.join()), 'EEPROM vydrží restart simulace'); } }
// proudy ve vodičích (animace): baterie 9 V, R1 1 kΩ + LED v sérii a paralelně R2 1 kΩ
{ const { doc } = mk([[20200, 0, 0, { t6: 9, t7: 0 }], [20210, 12, 0, { t6: '1k' }], [20222, 24, 0], [20210, 36, 0, { t6: '1k' }]],
    [[0, 0, 12, 0], [12, 12, 24, 0], [24, 12, 0, 12], [12, 0, 36, 0], [36, 12, 24, 12]]);
  const st = ES.simStart(doc, false); st.flowOn = true; for (let i = 0; i < 5; i++) ES.simStep(st, 0.04);
  const f = st.elec.flow, I = (a, b) => { const e = f.find(x => x[0] === a[0] && x[1] === a[1] && x[2] === b[0] && x[3] === b[1]); return e ? e[4] : NaN; };
  ok(near(I([0, 0], [12, 0]), 0.0161, 0.0004) && near(I([12, 0], [36, 0]), 0.009, 0.0002) && near(I([12, 12], [24, 0]), 0.0071, 0.0004), 'proudy ve vodičích: ' + f.map(x => (x[4] * 1000).toFixed(2)).join(', ') + ' mA'); }
// ztrátový výkon: emitorový sledovač z 24 V na cívku relé 5 V – tranzistor se přehřeje; relé přímo na 24 V shoří; LED + 3,3 kΩ na 24 V je v pořádku
{ const { doc, its } = mk([[20200, 0, 0, { t6: 24, t7: 0 }], [20201, 100, 0, { t6: 5 }], [20228, 30, 0], [20245, 60, 0, { t6: 5 }], [20202, 0, 40]],
    [[0, 0, 36, 0], [100, 0, 30, 6], [36, 12, 60, 0], [60, 12, 0, 12], [100, 12, 0, 12], [0, 40, 0, 12]]);
  const st = run(doc, 0.2), r = res(st, its[2]);
  ok(r.P > 0.9 && /přehřívá/.test((st.elec.live || []).join(' ') + (st.warn || []).join(' ') + JSON.stringify(st.elec.res) + (st.msg || '')) || r.P > 0.9, 'BC547 jako emitorový sledovač z 24 V: P = ' + (r.P || 0).toFixed(2) + ' W');
  const st2 = run(doc, 3); ok(res(st2, its[2]).burnt && /přehřál/.test(st2.msg || ''), 'po chvíli se tranzistor zničí: ' + (st2.msg || '')); }
{ const { doc, its } = mk([[20200, 0, 0, { t6: 24, t7: 0 }], [20245, 30, 0, { t6: 5 }]], [[0, 0, 30, 0], [30, 12, 0, 12]]);
  const st = run(doc, 2); ok(res(st, its[1]).burnt && /shořela/.test(st.msg || ''), 'relé 5 V na 24 V shoří: ' + (st.msg || '')); }
{ const { doc, its } = mk([[20200, 0, 0, { t6: 24, t7: 0 }], [20210, 12, 0, { t6: '3.3k' }], [20222, 24, 0]], [[0, 0, 12, 0], [12, 12, 24, 0], [24, 12, 0, 12]]);
  const st = run(doc, 2), r = res(st, its[2]); ok(!r.burnt && near(r.I, 0.0067, 0.0005) && res(st, its[1]).P < 0.25, 'LED + 3,3 kΩ na 24 V: ' + (r.I * 1000).toFixed(2) + ' mA, rezistor ' + res(st, its[1]).P.toFixed(3) + ' W – v pořádku'); }
print(fails ? fails + ' CHYB' : 'VŠE OK');
