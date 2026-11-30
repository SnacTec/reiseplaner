/* Reiseplaner – automatische Tests (ohne Firebase, nur mit erfundenen Beispielreisen).
 *   node tests/run.js            alle Tests
 *   node tests/run.js karte      nur Tests, deren Name „karte“ enthält
 * Ergebnis: PASS/FAIL je Test, Exit-Code 0 = alles grün. */
'use strict';
const H = require('./helpers');
const fs = require('fs'), path = require('path');
const only = (process.argv[2] || '').toLowerCase();
const T = [];
const test = (name, fn) => T.push({ name, fn });
const ok = (c, msg) => { if (!c) throw new Error(msg); };

/* ---------- Import-Prüfung ---------- */
test('import: Beispielreisen bestehen die Prüfung', async () => {
  for (const n of ['kreuzfahrt', 'roadtrip']) { const r = H.tripCheck(fs.readFileSync(path.join(H.ROOT, 'docs/beispiel/BEISPIEL-' + n + '.json'), 'utf8')); ok(r.ok, n + ': ' + r.errors.join('; ')); }
});
test('import: Fehler werden erkannt', async () => {
  const o = H.trip('kreuzfahrt'); o.id = 'Falsche ID'; o.data.ports[1].lat = null; o.data.ports.pop(); o.data.quiz[0][3] = ['x'];
  const r = H.tripCheck(o); ok(!r.ok && r.errors.length >= 4, 'erwartet ≥ 4 Fehler, bekommen: ' + r.errors.length);
});

test('import: Paket A – Tipp-km nur als Zahl, Deckname als Text, Kreuzfahrt ohne Getränkekarte', async () => {
  const o = H.trip('kreuzfahrt'); const q = o.data.ports[1].pois[0]; q.km = '<img src=x onerror=alert(1)>'; delete o.ship.drinks;
  const r = H.tripCheck(o); ok(r.ok, r.errors.join('; ')); ok(typeof r.trip.data.ports[1].pois[0].km === 'number', 'km neu berechnet'); ok(Array.isArray(r.trip.ship.drinks.groups), 'leere Getränkekarte');
  const o2 = H.trip('kreuzfahrt'); o2.ship.data.dk[0][1] = { x: 1 }; ok(!H.tripCheck(o2).ok, 'Deckname kein Text');
});
test('service worker: Reise-Dateien (rp-files) überleben ein Update', async () => {
  const s = fs.readFileSync(path.join(H.ROOT, 'sw.js'), 'utf8'), a = fs.readFileSync(path.join(H.ROOT, 'app.js'), 'utf8');
  ok(/FCACHE='rp-files'/.test(a) && /const FILES = 'rp-files'/.test(s) && /\[APP, LIB, TILES, PLACES, FILES\]/.test(s), 'rp-files fehlt in der Liste der erhaltenen Caches');
});
test('hafentag: Eintrag an Bord nach „alle an Bord“ (ohne Ort an Land) zählt nicht zur Rückkehr; mit Ort an Land schon', async () => {
  const P = require(path.join(H.ROOT, 'dayplan.js')), p = { day: 2, kind: 'port', times: '08:00–15:00', lat: 1, lon: 1 };
  const mk = extra => P.make({ trip: { tz: 0, start: '2099-01-01', end: '2099-01-05' }, ports: [p], plan: { 2: [{ x: 1, n: 'Strand', at: '10:00', s: 180, lat: 1.01, lon: 1.01 }, extra] }, picks: {}, din: {}, cruise: true, now: () => 0 }).calc(p);
  const a = mk({ x: 1, n: 'Spätes Mittagessen an Bord', at: '14:45', s: 60 }); ok(P.hm(a.back) === '13:00' && a.slack > 0 && a.rows[1].board, 'an Bord: ' + P.hm(a.back) + ' ' + a.slack);
  const b = mk({ x: 1, n: 'Café am Hafen', at: '14:45', s: 60, lat: 1.001, lon: 1.001 }); ok(b.slack < 0 && !b.rows[1].board, 'an Land: ' + b.slack);
});
test('liegezeit: einstellige Stunde („7:00–16:00“) – Tagesplan und alle an Bord', async () => {
  const w = require(path.join(H.ROOT, 'dayplan.js')).portWin({ times: '7:00–16:00' }); ok(w.dep === 960 && w.on === 450, JSON.stringify(w));
});
test('zeitzone: Versatz am Tag der Zeitumstellung (Ortszeit), Rückweg UTC → Ortszeit', async () => {
  const P = require(path.join(H.ROOT, 'dayplan.js'));
  ok(P.tzOffAt('America/Los_Angeles', '2026-03-08', '07:00') === -7 && P.tzOffAt('America/Los_Angeles', '2026-03-08', '01:00') === -8, 'LA Umstellungstag');
  ok(P.tzOffAt('Europe/Berlin', '2026-10-25', '01:00') === 2 && P.tzOffAt('Europe/Berlin', '2026-10-25', '12:00') === 1, 'Berlin Umstellungstag');
  const u = P.utcOf('2026-03-08', '07:00', 'America/Los_Angeles'), l = P.localOf(u, 'America/Los_Angeles'); ok(new Date(u).toISOString() === '2026-03-08T14:00:00.000Z' && l.t === '07:00', 'Hin und zurück: ' + new Date(u).toISOString() + ' ' + l.t);
});

/* ---------- Alle Ansichten ohne Fehler (Handy und PC, Kreuzfahrt und Roadtrip) ---------- */
for (const [label, opt] of [['Handy', { device: 'Pixel 7' }], ['PC', { viewport: { width: 1440, height: 900 } }], ['Handy dunkel', { device: 'Pixel 7', dark: true }]])
  for (const name of ['kreuzfahrt', 'roadtrip'])
    test(`ansichten: ${name} · ${label}`, async ({ browser, base }) => {
      const c = await H.context(browser, opt), t = H.trip(name), p = await H.open(c, base, t);
      for (const h of ['', '#heute', '#plan', '#tag-1', '#tag-2', '#tag-' + t.data.ports.length, '#todos', '#bord']) await H.go(p, base, h);
      for (const f of ['menuDlg', 'searchDlg', 'mappeDlg', 'gamesDlg', 'quizDlg', 'spiderDlg', 'offlineDlg'].concat(name === 'kreuzfahrt' ? ['deckDlg', 'drinksDlg'] : [])) {
        await H.go(p, base, '#tag-2'); await p.evaluate(f => window[f](), f); await p.waitForTimeout(300);
      }
      await c.close(); ok(!p.errs.length, p.errs.join(' | '));
    });

/* ---------- Karte ---------- */
test('karte: Tipps und eigene Orte als Pins', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt');
  const p = await H.open(c, base, t, '#tag-2', `localStorage.setItem('rp-${t.id}-plan-v1',JSON.stringify({2:[{id:'e1',x:1,n:'Testort',s:60,t:0,at:'',note:'',lat:39.88,lon:4.26,osm:''}]}))`);
  const n = await p.evaluate(() => ({ star: mks.filter(m => m.kind === 'star').length, tip: mks.filter(m => m.kind === 'tip').length }));
  await c.close(); ok(n.star === 1 && n.tip >= 3, JSON.stringify(n)); ok(!p.errs.length, p.errs.join(' | '));
});

/* ---------- Start auf jeder Seite (die App öffnet die zuletzt besuchte Seite) ---------- */
test('start: jede Seite als Startseite ohne Fehler', async ({ browser, base }) => {
  const t = H.trip('kreuzfahrt'), bad = [];
  for (const h of ['#plan', '#heute', '#mappe', '#todos', '#bord', '#tag-2', '']) {
    const c = await H.context(browser), p = await H.open(c, base, t, h);
    if (p.errs.length) bad.push((h || 'ohne') + ': ' + p.errs.join(' | '));
    await c.close();
  }
  ok(!bad.length, bad.join(' ; '));
});

test('konto: verbundene KI anzeigen und trennen', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), posts = [];
  let L = [{ id: 'f_a', created: Date.UTC(2026, 10, 20, 9), lastUsed: Date.UTC(2026, 10, 25, 14) }, { id: 'f_b', created: Date.UTC(2026, 10, 21, 9), lastUsed: Date.UTC(2026, 10, 22, 9) }];
  let fail = false;
  await c.route(/fake-mcp\/connections/, r => { const q = r.request();
    if (fail) return r.fulfill({ status: 500, body: '{}' });
    if (q.method() === 'POST') { const b = JSON.parse(q.postData() || '{}'); posts.push(b); L = b.all ? [] : L.filter(x => x.id !== b.id); return r.fulfill({ contentType: 'application/json', body: '{"ok":true}' }); }
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ connections: L }) }); });
  const p = await H.open(c, base, t, '#plan', `window.__TEST_MCP='${base}/fake-mcp';`);
  await p.evaluate(() => { window.confirm = () => true; document.body.insertAdjacentHTML('beforeend', '<div id="aitest" data-aic></div>'); }); await p.waitForTimeout(600);
  let txt = await p.innerText('#aitest');
  ok(/Claude[\s\S]*25\.11\.26[\s\S]*Claude/.test(txt) && /Alle trennen/.test(txt), 'Liste falsch: ' + txt);
  ok((await p.$$('#aitest [data-aicx]:not([data-aicx="*"])')).length === 2, 'zwei Trennen-Knöpfe erwartet');
  await p.click('#aitest [data-aicx="f_b"]'); await p.waitForTimeout(600);
  ok(posts.length === 1 && posts[0].id === 'f_b', 'POST falsch: ' + JSON.stringify(posts));
  txt = await p.innerText('#aitest'); ok(!/Alle trennen/.test(txt) && (await p.$$('#aitest [data-aicx]')).length === 1, 'nach Trennen: ' + txt);
  await p.click('#aitest [data-aicx="f_a"]'); await p.waitForTimeout(600);
  ok(/Keine KI verbunden/.test(await p.innerText('#aitest')), 'leer erwartet');
  fail = true; await p.evaluate(() => aiLoad(document.getElementById('aitest'))); await p.waitForTimeout(400);
  ok(/Gerade nicht abrufbar/.test(await p.innerText('#aitest')), 'Fehleranzeige fehlt');
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('konto: Änderungen durch KI – Kennzeichen 🤖 und Rückgängig (Plan, Abendessen, Ausflug, geändert)', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2');
  const r = await p.evaluate(() => {
    const now = Date.now(), out = {};
    // vom Server angelegter und von Claude geänderter Eintrag (wie functions/mcp/write.js)
    const neu = { x: 1, n: 'KI-Schnorcheln', s: 60, t: 0, at: '10:00', note: '', ki: { uid: 'u1', at: now, neu: 1 } };
    (plan[2] = plan[2] || []).push({ ...neu, id: 'ek1' });
    (plan[4] = plan[4] || []).push({ x: 1, n: 'Spaziergang', s: 30, t: 0, at: '15:00', note: '', id: 'eu1', ki: { uid: 'u1', at: now, neu: 0 } });
    savePlan(); renderPanel();
    out.mark = document.querySelectorAll('.kim').length;
    DIN.at = '18:30'; DIN.skip = [2]; DIN.ov = {}; dinSave(false);
    const pk = '2:' + D.ports[1].ex[1].c; picks[pk] = false; persistPicks();
    window.confirm = () => true;
    window.__TEST_KILOG = [
      { id: 'k1', uid: 'u1', at: now - 4000, col: 'planitems', doc: 'ek1', before: null, after: { ...neu, d: 2, o: 1000 }, txt: 'Eintrag „KI-Schnorcheln“ an Tag 2 angelegt' },
      { id: 'k2', uid: 'u1', at: now - 3000, col: 'planitems', doc: 'eu1', before: { x: 1, n: 'Spaziergang', s: 30, t: 0, at: '14:00', note: '', d: 4, o: 0 }, after: { x: 1, n: 'Spaziergang', s: 30, t: 0, at: '15:00', note: '', d: 4, o: 0, ki: { neu: 0 } }, txt: 'Eintrag „Spaziergang“ geändert (Tag 4)' },
      { id: 'k3', uid: 'u1', at: now - 2000, col: 'dinner', doc: '2', before: { skip: [], ov: {} }, after: { skip: [2], ov: {} }, txt: 'Abendessen an Tag 2 fällt aus' },
      { id: 'k4', uid: 'u1', at: now - 1000, col: 'picks', doc: 'p_x', before: null, after: { k: pk, v: false }, txt: 'Ausflug abgewählt' },
    ];
    out.pk = pk; return out;
  });
  ok(r.mark >= 1, 'Kennzeichen 🤖 fehlt im Tagesplan');
  await p.evaluate(() => kiLogDlg()); await p.waitForTimeout(500);
  const txt = await p.innerText('#kil'); ok(/KI-Schnorcheln[\s\S]*Rückgängig/.test(txt) && /fällt aus/.test(txt), 'Liste falsch: ' + txt);
  for (const k of ['k1', 'k2', 'k3', 'k4']) { const i = await p.evaluate(k => window.__TEST_KILOG.slice().sort((a, b) => b.at - a.at).findIndex(x => x.id === k), k); await p.click(`#kil [data-kiu="${i}"]`); await p.waitForTimeout(150); }
  const s = await p.evaluate(pk => ({ ek1: Object.values(plan).flat().some(x => x && x.id === 'ek1'), eu1: (plan[4] || []).find(x => x.id === 'eu1'), skip: DIN.skip.slice(), pk: pk in picks, undone: window.__TEST_KILOG.every(x => x.undone), txt: document.getElementById('kil').innerText }), r.pk);
  ok(!s.ek1, 'angelegter Eintrag nicht entfernt'); ok(s.eu1 && s.eu1.at === '14:00' && !s.eu1.ki, 'Änderung nicht zurückgesetzt: ' + JSON.stringify(s.eu1));
  ok(!s.skip.includes(2), 'Abendessen nicht zurückgesetzt'); ok(!s.pk, 'Ausflugswahl nicht zurückgesetzt'); ok(s.undone && /rückgängig gemacht/.test(s.txt), 'nicht als rückgängig markiert');
  // gelöschten Eintrag wiederherstellen (Reihenfolge), Aufgabe, nach App-Bearbeitung kein Doppel, „Nein“ bei Rückfrage, Texte maskiert
  const s2 = await p.evaluate(() => {
    const out = {}, now = Date.now(), bad = '<img src=x onerror="window.__xss=1">';
    closeDlg(); let asked = 0; window.alert = () => { asked++ };
    const del = { x: 1, n: 'Gelöscht ' + bad, s: 30, t: 0, at: '', note: bad, d: 2, o: 0, ki: { uid: 'u1', at: now, neu: 1 } };
    out.ok1 = kiUndo({ id: 'k5', col: 'planitems', doc: 'ed1', before: del, after: null });
    out.restored = (plan[2] || [])[0] && plan[2][0].id === 'ed1';
    renderPanel(); out.esc = !document.querySelector('#panel img[src="x"]');
    // Aufgabe: angelegt → rückgängig = gelöscht
    tsPutTask({ id: 'tk1', ts: now, done: false, text: 'KI-Aufgabe', who: '', due: '', list: 'l', note: '', subs: [], ki: { neu: 1 } });
    out.ok2 = kiUndo({ id: 'k6', col: 'tasks', doc: 'tk1', before: null, after: { text: 'KI-Aufgabe', done: false, due: '', list: 'l', note: '' } });
    out.task = TS.tasks.some(t => t.id === 'tk1');
    // geändert, danach in der App neu gespeichert (Kennung weg) → abgelehnt, kein Doppel
    const n0 = Object.values(plan).flat().length;
    out.ok3 = kiUndo({ id: 'k7', col: 'planitems', doc: 'weg1', before: { x: 1, n: 'Alt', s: 30, at: '09:00', d: 2, o: 0 }, after: { x: 1, n: 'Neu', s: 30, at: '10:00', d: 2, o: 0 } });
    out.n = Object.values(plan).flat().length - n0; out.asked = asked;
    // Rückfrage mit „Nein“ → nichts geändert
    (plan[4] = plan[4] || []).push({ x: 1, n: 'Lauf', s: 30, t: 0, at: '07:00', note: '', id: 'eu2' }); window.confirm = () => false;
    out.ok4 = kiUndo({ id: 'k8', col: 'planitems', doc: 'eu2', before: { x: 1, n: 'Lauf', s: 30, t: 0, at: '06:00', note: '', d: 4, o: 0 }, after: { x: 1, n: 'Lauf', s: 30, t: 0, at: '06:30', note: '', d: 4, o: 0 } });
    out.at = plan[4].find(x => x.id === 'eu2').at;
    window.__TEST_KILOG = [{ id: 'k9', uid: 'u1', at: now, col: 'planitems', doc: 'z', before: null, after: null, txt: 'Eintrag „' + bad + '“ angelegt' }];
    return out;
  });
  ok(s2.ok1 && s2.restored, 'gelöschter Eintrag nicht wiederhergestellt'); ok(s2.esc, 'Name nicht maskiert (XSS)');
  ok(s2.ok2 && !s2.task, 'Aufgabe nicht entfernt'); ok(!s2.ok3 && s2.n === 0 && s2.asked === 1, 'nach App-Bearbeitung darf kein Doppel entstehen'); ok(!s2.ok4 && s2.at === '07:00', '„Nein“ bei Rückfrage nicht beachtet');
  await p.evaluate(() => kiLogDlg()); await p.waitForTimeout(400);
  ok(!(await p.evaluate(() => window.__xss)) && !(await p.$('#kil img')), 'Protokoll-Text nicht maskiert (XSS)');
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('reisen: Entwurf von Claude – Vorschau, Übernehmen (wie Import, nie überschreiben), Verwerfen mit Rückgängig', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), bad = '<img src=x onerror="window.__xss=1">';
  const d = H.trip('roadtrip'); d.id = 'entwurf-test'; d.trip.title = 'Testentwurf ' + bad; d.data.ports[0].name = 'Ort ' + bad;
  const d2 = H.trip('roadtrip'); d2.id = 'entwurf-zwei'; d2.trip.title = 'Zweiter Entwurf';
  const docOf = (o, k) => ({ id: o.id, k, title: o.trip.title, kind: o.trip.kind, start: o.trip.start, end: o.trip.end, by: 'u1', at: Date.now(), json: JSON.stringify(o), warn: ['Hinweis ' + bad] });
  // Firestore nachgebildet (wie window.__kiDrafts im Lader); Import wird nur aufgezeichnet
  const pre = `(function(){var S=JSON.parse(localStorage.getItem('rp-test-kd')||'null')||${JSON.stringify({ 'kientwurf_entwurf-test': docOf(d, 'kientwurf_entwurf-test'), 'kientwurf_entwurf-zwei': docOf(d2, 'kientwurf_entwurf-zwei') })};
    var sv=function(){localStorage.setItem('rp-test-kd',JSON.stringify(S))};
    window.__kiDrafts={list:async function(){return Object.keys(S).map(function(k){var x=S[k];return {k:k,id:x.id,title:x.title,kind:x.kind,start:x.start,end:x.end,by:x.by,at:x.at}})},get:async function(k){return S[k]||null},
      drop:async function(k){var o=S[k]||null;delete S[k];sv();return o},restore:async function(k,o){S[k]=o;sv()}};
    window.__importTrip=async function(o,neu){localStorage.setItem('rp-test-imp',JSON.stringify({id:o.id,neu:neu,ports:o.data.ports.length}))};})();`;
  const p = await H.open(c, base, t, '#plan', pre);
  await p.evaluate(() => { window.confirm = () => true; offlineDlg('trip'); }); await p.waitForTimeout(600);
  let txt = await p.innerText('#kidr');
  ok(/Entwurf von Claude/.test(txt) && /Testentwurf/.test(txt) && /Zweiter Entwurf/.test(txt) && /Übernehmen/.test(txt) && /Verwerfen/.test(txt), 'Liste falsch: ' + txt);
  // Vorschau als Seite: Tage, Hinweise, maskiert
  await p.click('[data-kdv="kientwurf_entwurf-test"]'); await p.waitForTimeout(500);
  const pv = await p.evaluate(() => ({ page: document.getElementById('dlg').classList.contains('page'), txt: document.getElementById('dlg').innerText, rows: document.querySelectorAll('#dlg .kdd').length }));
  ok(pv.page && pv.rows === d.data.ports.length, 'Vorschau: ' + JSON.stringify({ page: pv.page, rows: pv.rows }));
  ok(/Tag 1/.test(pv.txt) && /noch nicht angelegt/.test(pv.txt) && /Hinweis/.test(pv.txt), 'Vorschau-Text: ' + pv.txt.slice(0, 300));
  ok(!(await p.evaluate(() => window.__xss)) && !(await p.$('#dlg img')), 'Vorschau nicht maskiert (XSS)');
  ok(await p.evaluate(() => kulHTML({ land: 'constructor', name: '__proto__' }) === ''), 'Land & Leute: Sonderschlüssel führen zu Fehler');
  // Verwerfen aus der Vorschau → Rückgängig stellt wieder her
  await p.click('#kddel'); await p.waitForTimeout(500);
  ok(!(await p.evaluate(() => 'kientwurf_entwurf-test' in JSON.parse(localStorage.getItem('rp-test-kd')))), 'nicht verworfen');
  await p.click('#toast .tundo'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => 'kientwurf_entwurf-test' in JSON.parse(localStorage.getItem('rp-test-kd'))), 'Rückgängig ging nicht');
  // Übernehmen: echte Prüfung (__checkTrip mit tripcheck.js), Import mit neu=true, Entwurf danach weg
  await p.evaluate(() => { closeDlg(); setTimeout(() => offlineDlg('trip'), 100); }); await p.waitForTimeout(800);
  await p.click('[data-kda="kientwurf_entwurf-test"]'); await p.waitForTimeout(2500);
  const r = await p.evaluate(() => ({ imp: JSON.parse(localStorage.getItem('rp-test-imp') || 'null'), kd: Object.keys(JSON.parse(localStorage.getItem('rp-test-kd'))) }));
  ok(r.imp && r.imp.id === 'entwurf-test' && r.imp.neu === true && r.imp.ports === d.data.ports.length, 'Import falsch: ' + JSON.stringify(r.imp));
  ok(r.kd.length === 1 && r.kd[0] === 'kientwurf_entwurf-zwei', 'Entwurf nach Übernehmen nicht entfernt: ' + r.kd);
  // fehlerhafter Entwurf: Prüfung lehnt ab, kein Import
  await p.evaluate(() => { localStorage.removeItem('rp-test-imp'); const S = JSON.parse(localStorage.getItem('rp-test-kd')); const o = JSON.parse(S['kientwurf_entwurf-zwei'].json); o.data.ports.pop(); S['kientwurf_entwurf-zwei'].json = JSON.stringify(o); localStorage.setItem('rp-test-kd', JSON.stringify(S)); });
  await p.reload(); await p.waitForTimeout(1500); await p.evaluate(() => offlineDlg('trip')); await p.waitForTimeout(600);
  await p.click('[data-kda="kientwurf_entwurf-zwei"]'); await p.waitForTimeout(1200);
  ok(/kann so nicht importiert werden/.test(await p.innerText('#kidr')) && !(await p.evaluate(() => localStorage.getItem('rp-test-imp'))), 'fehlerhafter Entwurf wurde nicht abgelehnt');
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});
test('entwurf: functions/format/ enthält aktuelle Kopien (sonst: node tools/dayplan-sync.js)', async () => {
  const { FORMAT } = require(path.join(H.ROOT, 'tools/dayplan-sync.js'));
  for (const [a, b] of FORMAT) ok(fs.existsSync(b) && fs.readFileSync(a).equals(fs.readFileSync(b)), path.relative(H.ROOT, b) + ' veraltet – node tools/dayplan-sync.js');
});

test('reisen: Auswahl beim ersten Start, Öffnen und Bearbeiten bei jeder Reise', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), y = new Date().getFullYear();
  const L = [{ id: 'alt-1', title: 'Alte Reise', start: (y - 1) + '-03-01', end: (y - 1) + '-03-05' }, { id: 'neu-1', title: 'Spätere Reise', start: (y + 2) + '-05-01', end: (y + 2) + '-05-03' },
    { id: 'bald-1', title: 'Nächste Reise', start: (y + 1) + '-01-01', end: (y + 1) + '-01-03' }, { id: t.id, title: t.trip.title, start: t.trip.start, end: t.trip.end }];
  const p = await H.open(c, base, t, '#plan', `window.__listTrips=async()=>${JSON.stringify(L)};`);
  // Auswahl (Lader): geplante zuerst nach Datum, vergangene zuletzt; Antippen merkt die Reise auf dem Gerät
  const g = await p.evaluate(L => { window.__showPick(L.slice(0, 3), 'Die zuletzt geöffnete Reise gibt es nicht mehr.'); const G = document.getElementById('gate'); return { txt: G.innerText, ids: [...G.querySelectorAll('[data-tid]')].map(b => b.dataset.tid) }; }, L);
  ok(g.ids.join() === 'bald-1,neu-1,alt-1', 'Reihenfolge: ' + g.ids); ok(/gibt es nicht mehr/.test(g.txt) && /vorbei/.test(g.txt) && /geplant/.test(g.txt), 'Auswahl-Text: ' + g.txt);
  await Promise.all([p.waitForNavigation(), p.click('#gate [data-tid="neu-1"]')]); await p.waitForTimeout(1500);
  ok(await p.evaluate(() => localStorage.getItem('rp-trip')) === 'neu-1', 'Auswahl nicht gemerkt');
  // Einstellungen → Reisen: jede Reise hat „Bearbeiten ›“; bei einer anderen Reise: öffnen und Bearbeiten vormerken
  await p.evaluate(() => offlineDlg('trip')); await p.waitForTimeout(600);
  const n = await p.evaluate(() => ({ ed: document.querySelectorAll('#triplist [data-edit]').length, op: document.querySelectorAll('#triplist [data-open]').length }));
  ok(n.ed === 4 && n.op === 3, 'Links: ' + JSON.stringify(n));
  await Promise.all([p.waitForNavigation(), p.click('#triplist [data-trip="bald-1"] [data-edit]')]); await p.waitForTimeout(1500);
  ok(await p.evaluate(() => localStorage.getItem('rp-trip') === 'bald-1' && sessionStorage.getItem('rp-edit-next') === 'bald-1'), 'Bearbeiten nicht vorgemerkt');
  // nach dem Öffnen (hier: geöffnete Reise vorgemerkt) startet das Bearbeiten von selbst
  await p.evaluate(id => sessionStorage.setItem('rp-edit-next', id), t.id); await p.reload(); await p.waitForTimeout(2500);
  ok(await p.evaluate(() => !document.getElementById('ov').hidden && !sessionStorage.getItem('rp-edit-next')), 'Bearbeiten startet nicht');
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('ausflüge: 🤖 von Claude, Rückgängig, Foto hinzufügen/entfernen, nur echte Bilddaten', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt');
  const ex2 = t.data.ports[1].ex; ex2[0] = { ...ex2[0], p: 45, ki: { uid: 'u1', at: 1, neu: 0 } };   // von Claude geändert
  t.data.ports[3].ex = [{ c: 'C40', n: 'Inselrundfahrt (erfunden)', p: 49, dur: '4,5 Std.', ki: { uid: 'u1', at: 1, neu: 1 } }];   // von Claude angelegt
  t.photos = { B20: 'data:image/png;base64,AAAA" onerror="window.__xss=1' };   // manipuliert → nicht anzeigen
  const p = await H.open(c, base, t, '#tag-2');
  await p.evaluate(() => { select(2); setTab('ex'); }); await p.waitForTimeout(400);
  const a = await p.evaluate(() => ({ kim: document.querySelectorAll('#ex0 .kim').length, kim1: document.querySelectorAll('#ex1 .kim').length, img: document.querySelectorAll('#ex1 img').length, ph: document.querySelectorAll('[data-exph]').length }));
  ok(a.kim === 1 && a.kim1 === 0, '🤖 falsch: ' + JSON.stringify(a)); ok(a.img === 0 && !(await p.evaluate(() => window.__xss)), 'manipuliertes Foto angezeigt'); ok(a.ph === 2, 'Foto-Links fehlen');
  // Rückgängig: geänderter Ausflug → alter Preis, angelegter → weg; gespeichert über tripSave
  const o = t.data.ports[1].ex[0];
  const r = await p.evaluate(o => { window.confirm = () => true; const b = { ...o }; delete b.ki; b.p = 39;
    const u1 = kiUndo({ id: 'k1', col: 'ex', doc: '2:' + o.c, before: b, after: { ...o } }), u2 = kiUndo({ id: 'k2', col: 'ex', doc: '4:C40', before: null, after: { c: 'C40', n: 'Inselrundfahrt (erfunden)', p: 49, dur: '4,5 Std.' } });
    return { u1, u2 }; }, o); await p.waitForTimeout(400);
  const s = await p.evaluate(c => ({ p: byDay(2).ex.find(x => x.c === c).p, ki: !!byDay(2).ex.find(x => x.c === c).ki, c40: (byDay(4).ex || []).length, saved: window.__SAVED && window.__SAVED.data.ports[1].ex.find(x => x.c === c).p, saved4: (window.__SAVED.data.ports[3].ex || []).length }), o.c);
  ok(r.u1 && r.u2 && s.p === 39 && !s.ki && s.c40 === 0 && s.saved === 39 && s.saved4 === 0, 'Rückgängig: ' + JSON.stringify(s));
  // Foto hinzufügen (Datei wählen → verkleinert als JPEG), dann entfernen mit Rückgängig
  await p.evaluate(() => { select(2); setTab('ex'); }); await p.waitForTimeout(300);
  await p.click('#ex1 [data-exph]'); await p.waitForTimeout(300);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
  await p.setInputFiles('#exphf', { name: 'bild.png', mimeType: 'image/png', buffer: png }); await p.waitForTimeout(800);
  const f = await p.evaluate(c => ({ d: (D.photos[c] || '').slice(0, 23), img: document.querySelectorAll('#ex1 img').length, lnk: document.querySelector('#ex1 [data-exph]').textContent }), ex2[1].c);
  ok(f.d === 'data:image/jpeg;base64,' && f.img === 1 && /ändern/.test(f.lnk), 'Foto nicht gespeichert: ' + JSON.stringify(f));
  await p.click('#ex1 [data-exph]'); await p.waitForTimeout(300); await p.click('#exphd'); await p.waitForTimeout(300);
  ok(!(await p.evaluate(c => c in D.photos, ex2[1].c)), 'Foto nicht entfernt');
  await p.click('#toast .tundo'); await p.waitForTimeout(300); ok(await p.evaluate(c => /^data:image\/jpeg/.test(D.photos[c] || ''), ex2[1].c), 'Rückgängig Foto');
  // auch im Ausflugs-Fenster: 🤖 und Foto-Link
  await p.evaluate(c => { closeDlg(); exDlg(2, c); }, o.c); await p.waitForTimeout(300);
  ok(await p.evaluate(() => !!document.querySelector('#dlg [data-exph]')), 'Foto-Link im Fenster fehlt');
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('ausflüge: Orte als Links (Liste und im Programm), Google Maps online, eigene Karte offline, Orte bearbeiten', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), bad = '<img src=x onerror="window.__xss=1">';
  t.data.ports[1].ex[1].orte = [{ n: 'Hafenbucht ' + bad, lat: 39.88, lon: 4.3 }];
  const p = await H.open(c, base, t, '#tag-2');
  await p.evaluate(() => { window.open = u => { window.__opened = u; return {}; }; select(2); setTab('ex'); }); await p.waitForTimeout(400);
  const a = await p.evaluate(() => ({ list: document.querySelectorAll('#ex0 .exol [data-exo]').length, inText: document.querySelectorAll('#ex0 p [data-exo]').length, txt: document.querySelector('#ex0').innerText }));
  ok(a.list === 1 && a.inText === 2, 'Links: ' + JSON.stringify(a)); ok(/📍 Leuchtturm/.test(a.txt), 'Ortszeile fehlt');
  ok(!(await p.evaluate(() => window.__xss)) && !(await p.$('#ex1 img[src="x"]')), 'Ortsname nicht maskiert (XSS)');
  await p.click('#ex0 .exol [data-exo]'); await p.waitForTimeout(200);
  ok(/google\.com\/maps\/search\/\?api=1&query=39\.861,4\.322/.test(await p.evaluate(() => window.__opened || '')), 'Google Maps nicht geöffnet');
  // ohne Internet: eigene Karte mit Pin und Hinweis
  await c.setOffline(true); await p.evaluate(() => { window.__opened = null; select(2); setTab('ex'); }); await p.waitForTimeout(300);
  await p.click('#ex0 .exol [data-exo]'); await p.waitForTimeout(900);
  const o = await p.evaluate(() => ({ opened: window.__opened, mark: MAPMARK && MAPMARK.n, toast: (document.getElementById('toast') || {}).innerText || '', sel }));
  ok(!o.opened && o.mark === 'Leuchtturm' && /Kein Internet/.test(o.toast) && o.sel === 2, 'offline: ' + JSON.stringify(o));
  await c.setOffline(false);
  // Orte bearbeiten: suchen, hinzufügen, entfernen, Rückgängig
  await p.evaluate(() => { closeDlg(); exOrteDlg(2, 'B12'); }); await p.waitForTimeout(300);
  await p.fill('#exoq', 'Strandbar'); await p.click('#exos'); await p.waitForTimeout(800);
  await p.click('#exor [data-exr="0"]'); await p.waitForTimeout(400);
  const n = await p.evaluate(() => ({ local: byDay(2).ex[0].orte.map(o => o.n), saved: window.__SAVED.data.ports[1].ex[0].orte.length, rows: document.querySelectorAll('#exol [data-exod]').length }));
  ok(n.local.length === 2 && n.saved === 2 && n.rows === 2, 'hinzufügen: ' + JSON.stringify(n));
  await p.click('#exol [data-exod="0"]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => byDay(2).ex[0].orte.length === 1 && window.__SAVED.data.ports[1].ex[0].orte.length === 1), 'entfernen');
  await p.click('#toast .tundo'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => byDay(2).ex[0].orte[0].n === 'Leuchtturm' && byDay(2).ex[0].orte.length === 2), 'Rückgängig');
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('ortsinfos und tipps von Claude: 🤖, Position für neue Tipps, Rückgängig', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), P = t.data.ports[1];
  const neu = { id: 'k-strand-ab12', n: 'Strand Neu (erfunden)', t: 'beach', w: 'walk', lat: P.lat + 0.004, lon: P.lon + 0.004, d: 'Neu.', ki: { uid: 'u1', at: 1, neu: 1 } };
  P.pois.push(neu); P.ort = 'Von Claude geändert (erfunden).'; P.kiInfo = { uid: 'u1', at: 1 };
  const p = await H.open(c, base, t, '#tag-2');
  await p.evaluate(() => { select(2); }); await p.waitForTimeout(400);
  const a = await p.evaluate(() => { const q = byDay(2).pois.find(x => x.id === 'k-strand-ab12'); return { ox: q.ox, km: q.km, txt: document.getElementById('panel').innerText }; });
  ok(isFinite(a.ox) && a.km > 0 && a.km < 2, 'Position/Entfernung fehlt: ' + JSON.stringify({ ox: a.ox, km: a.km }));
  const m = await p.evaluate(() => { setTab('pois'); return new Promise(r => setTimeout(() => r(document.querySelectorAll('#panel .card .kim').length), 300)); });
  ok(m >= 1, '🤖 am Tipp fehlt');
  // Rückgängig: neuer Tipp weg, Ortstext zurück
  const r = await p.evaluate(o => { window.confirm = () => true;
    const u1 = kiUndo({ id: 'k1', col: 'poi', doc: '2:k-strand-ab12', before: null, after: o });
    const u2 = kiUndo({ id: 'k2', col: 'portinfo', doc: '2', before: { ort: 'Alter Ortstext (erfunden).', tips: ['A'] }, after: { ort: 'Von Claude geändert (erfunden).', tips: byDay(2).tips } });
    return { u1, u2 }; }, neu); await p.waitForTimeout(400);
  const s = await p.evaluate(() => ({ has: byDay(2).pois.some(x => x.id === 'k-strand-ab12'), ort: byDay(2).ort, tips: byDay(2).tips, ki: !!byDay(2).kiInfo, sv: window.__SAVED.data.ports[1].ort, svp: window.__SAVED.data.ports[1].pois.some(x => x.id === 'k-strand-ab12') }));
  ok(r.u1 && r.u2 && !s.has && !s.svp && s.ort === 'Alter Ortstext (erfunden).' && s.sv === s.ort && s.tips.join() === 'A' && !s.ki, 'Rückgängig: ' + JSON.stringify(s));
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('fabriken entfernt: alte Felder fact/src werden beim Import ignoriert, kein Bereich mehr', async ({ browser, base }) => {
  const o = H.trip('kreuzfahrt'); o.data.ports[1].fact = [{ n: 'Alte Fabrik (erfunden)', how: 'Taxi' }]; o.data.src = { a: ['Quelle', 'https://example.com/'] };
  const r = H.tripCheck(o); ok(r.ok && !('fact' in r.trip.data.ports[1]) && !('src' in r.trip.data) && r.warnings.some(w => /fact/.test(w)), 'Prüfung: ' + JSON.stringify(r.warnings));
  const c = await H.context(browser), p = await H.open(c, base, o, '#tag-2');
  const t = await p.evaluate(() => { select(2); return document.getElementById('panel').innerText; });
  ok(!/Fabriken/.test(t), 'Bereich noch da');
  ok(!(await p.$('#sec-fa')), 'Abschnitt Fabriken noch da');
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('währung: aus dem Land (dayplan.js), Anzeige unter „Über den Ort“, keine Summe der Ausflüge mehr', async ({ browser, base }) => {
  const R = require(path.join(H.ROOT, 'dayplan.js'));
  const W = l => (R.curOf({ kind: 'port', land: l }) || {}).c;
  ok(W('Dominikanische Republik') === 'DOP' && W('St. Lucia') === 'XCD' && W('Vereinigte Staaten von Amerika') === 'USD' && W('Frankreich, Guadeloupe') === 'EUR' && W('Norwegen') === 'NOK' && !W('Musterland'), 'Zuordnung');
  ok(R.curOf({ kind: 'sea', land: 'Spanien' }) === null && R.curOf({ kind: 'port', land: 'Spanien', cur: 'USD' }).c === 'USD', 'Seetag/Übersteuern');
  const c = await H.context(browser), t = H.trip('kreuzfahrt'); t.data.ports[3].land = 'Dominikanische Republik';
  const p = await H.open(c, base, t, '#tag-2');
  const a = await p.evaluate(() => { select(2); const s = document.getElementById('sec-ov'); s.open = true; return s.innerText; });
  ok(/Währung\s*Euro \(EUR\)/.test(a) && /💱 Beispiel: Karten/.test(a) && !/Eingeplant/.test(a), 'Tag 2: ' + a.slice(0, 300));
  const b = await p.evaluate(() => { select(4); const s = document.getElementById('sec-ov'); s.open = true; return s.innerText; });
  ok(/Dominikanischer Peso \(DOP\)/.test(b), 'Tag 4: ' + b.slice(0, 200));
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('ausflüge in der App: anlegen, bearbeiten (Code-Wechsel nimmt Wahl mit), löschen mit Rückgängig', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2');
  await p.evaluate(() => { window.confirm = () => true; select(4); setTab('ex'); }); await p.waitForTimeout(300);
  ok(await p.$('[data-exnew="4"]'), '„+ Ausflug“ fehlt an Tag ohne Ausflüge');
  await p.click('[data-exnew="4"]'); await p.waitForTimeout(300);
  await p.fill('#exf [name=c]', 'N1'); await p.fill('#exf [name=n]', 'Neuer Ausflug (erfunden)'); await p.fill('#exf [name=p]', '49,5'); await p.fill('#exf [name=h]', '4,5'); await p.fill('#exf [name=prog]', 'Programm (erfunden).');
  await p.click('#exf [type=submit]'); await p.waitForTimeout(300);
  let s = await p.evaluate(() => ({ ex: byDay(4).ex, sv: window.__SAVED.data.ports[3].ex }));
  ok(s.ex.length === 1 && s.ex[0].p === 49.5 && s.ex[0].dur === '4,5 Std.' && s.sv.length === 1, 'anlegen: ' + JSON.stringify(s.ex));
  // doppelter Code abgelehnt
  await p.evaluate(() => exEditDlg(4, null)); await p.waitForTimeout(200); await p.fill('#exf [name=c]', 'N1'); await p.fill('#exf [name=n]', 'x'); await p.click('#exf [type=submit]'); await p.waitForTimeout(200);
  ok(/gibt es an dem Tag schon/.test(await p.innerText('#exfm')), 'doppelter Code nicht erkannt');
  // bearbeiten mit Code-Wechsel: Wahl wandert mit, 🤖 entfällt
  await p.evaluate(() => { closeDlg(); const e = byDay(2).ex[0]; e.ki = { neu: 1 }; picks[pickKey(2, e.c)] = true; persistPicks(); });
  const old = await p.evaluate(() => byDay(2).ex[0].c);
  await p.evaluate(c => exEditDlg(2, c), old); await p.waitForTimeout(200); await p.fill('#exf [name=c]', 'Z9'); await p.fill('#exf [name=p]', ''); await p.click('#exf [type=submit]'); await p.waitForTimeout(300);
  s = await p.evaluate(o => ({ e: byDay(2).ex[0], pkNew: picks[pickKey(2, 'Z9')], pkOld: pickKey(2, o) in picks }), old);
  ok(s.e.c === 'Z9' && !('p' in s.e) && !s.e.ki && s.pkNew === true && !s.pkOld, 'bearbeiten: ' + JSON.stringify(s));
  // löschen aus dem Ausflugsfenster, Rückgängig stellt Ausflug und Wahl wieder her
  await p.evaluate(() => exDlg(2, 'Z9')); await p.waitForTimeout(200); await p.click('#exdel'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => !byDay(2).ex.some(e => e.c === 'Z9') && !window.__SAVED.data.ports[1].ex.some(e => e.c === 'Z9')), 'nicht gelöscht');
  await p.click('#toast .tundo'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => byDay(2).ex[0].c === 'Z9' && picks[pickKey(2, 'Z9')] === true), 'Rückgängig');
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});
test('fenster: drei Größen beim Ziehen (Standard, Mitte, fast oben), nach unten schließen', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2');
  const H0 = await p.evaluate(() => innerHeight);
  const drag = async dy => { const g = await p.$('#dlg .grab'), b = await g.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= 8; i++) await p.mouse.move(x, y + dy * i / 8); await p.mouse.up(); await p.waitForTimeout(350); };
  const hgt = () => p.evaluate(() => $('#ov').hidden ? 0 : Math.round(document.getElementById('dlg').getBoundingClientRect().height));
  // kleiner Inhalt: Standard → fast oben → Standard → schließen
  await p.evaluate(() => exPhotoDlg(2, byDay(2).ex[0].c)); await p.waitForTimeout(300);
  const h1 = await hgt(); await drag(-380); const h2 = await hgt();
  ok(Math.abs(h2 - Math.round(H0 * .92)) <= 3 && h1 < h2 - 40, 'nach oben: ' + h1 + ' → ' + h2);
  await drag(400); const h3 = await hgt(); ok(Math.abs(h3 - h1) <= 3, 'zurück auf Standard: ' + h3 + ' statt ' + h1);
  await drag(250); ok((await hgt()) === 0, 'nach unten schließt nicht');
  // großer Inhalt: Standard (fast oben) → Mitte → schließen
  await p.evaluate(() => exEditDlg(2, byDay(2).ex[0].c)); await p.waitForTimeout(300);
  const b1 = await hgt(); await drag(Math.round(b1 - H0 * .5)); const b2 = await hgt();
  ok(Math.abs(b2 - Math.round(H0 * .5)) <= 3, 'Mitte: ' + b1 + ' → ' + b2 + ' (Ziel ' + Math.round(H0 * .5) + ')');
  await drag(250); ok((await hgt()) === 0, 'aus der Mitte schließt nicht');
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('quiz: feste Kennungen (unabhängig von der Reihenfolge), Tages-Duell bleibt bei geänderten Daten gleich', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2');
  const r = await p.evaluate(async () => {
    const own = () => qzPool().filter(q => /^m|^ku/.test(q.k)).map(q => q.k + '|' + q.q + '|' + (q.z || '')).sort();
    const k1 = own(); QZQ.reverse(); QZP = null; const k2 = own();
    const d1 = qzDailyQs().map(q => q.k); await qzDuelFreeze(qzDailyQs());
    D.ports.forEach(x => { if (x.kind === 'port') x.name = x.name + ' Neu'; }); QZQ.push(['l', 'Neue Frage (erfunden)?', 'A', ['B', 'C', 'D'], '']); QZP = null;
    const d2 = qzDailyQs().map(q => q.k), stored = JSON.parse(localStorage.getItem('rp-' + TRIP_ID + '-duel'));
    return { same: JSON.stringify(k1) === JSON.stringify(k2), n: k1.length, d1, d2, st: stored && stored.date === TODAY && stored.qs.length };
  });
  ok(r.same && r.n > 3, 'Kennungen hängen von der Reihenfolge ab'); ok(r.d1.length >= 3 && JSON.stringify(r.d1) === JSON.stringify(r.d2), 'Duell geändert: ' + r.d1 + ' / ' + r.d2); ok(r.st === r.d1.length, 'nicht gespeichert');
  // Duell spielen (Fragen kommen aus dem gespeicherten Stand)
  await p.evaluate(() => { quizDlg(); }); await p.waitForTimeout(400);
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

for (const [label, opt] of [['Handy', { device: 'Pixel 7' }], ['PC', { viewport: { width: 1440, height: 900 } }]])
  test(`tageswechsel (${label}): aufgeklappte Bereiche bleiben offen, gleicher Bereich an gleicher Stelle`, async ({ browser, base }) => {
    const c = await H.context(browser, opt), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2');
    const mob = label === 'Handy';
    const pos = () => p.evaluate(() => { const r = document.getElementById('sec-ov').getBoundingClientRect(); return { top: Math.round(r.top), open: document.getElementById('sec-ov').open, sel }; });
    await p.evaluate(mob => { const s = document.getElementById('sec-ov'); s.open = true; s.dispatchEvent(new Event('toggle')); const r = s.getBoundingClientRect();
      if (mob) window.scrollTo({ top: window.scrollY + r.top - 120, behavior: 'instant' }); else { const pn = document.getElementById('panel'); pn.style.scrollBehavior = 'auto'; pn.scrollTop += r.top - pn.getBoundingClientRect().top - 120; pn.style.scrollBehavior = ''; } }, mob);
    await p.waitForTimeout(500); const a = await pos();
    await p.evaluate(() => stepDay(4)); await p.waitForTimeout(700); const b = await pos();
    ok(b.sel === 4 && b.open && Math.abs(b.top - a.top) <= 4, 'Tag 4: ' + JSON.stringify({ a, b }));
    // Seetag ohne diese Bereiche: kein Fehler; zurück auf einen Hafentag ist „Über den Ort“ weiterhin offen
    await p.evaluate(() => stepDay(3)); await p.waitForTimeout(400); ok(await p.evaluate(() => sel === 3), 'Seetag');
    await p.evaluate(() => stepDay(4)); await p.waitForTimeout(600); ok((await pos()).open, 'nach dem Seetag zugeklappt');
    // neu geöffnet (aus dem Reiseplan): wie bisher zugeklappt und oben
    await p.evaluate(() => { showTrip(); }); await p.waitForTimeout(300); await p.evaluate(() => select(2)); await p.waitForTimeout(400);
    ok(!(await p.evaluate(() => document.getElementById('sec-ov').open)), 'neu geöffnet sollte zugeklappt sein');
    await c.close(); ok(!p.errs.length, p.errs.join(' | '));
  });

test('fenster: Griff bleibt beim Scrollen oben, kurzer Zug nach oben vergrößert, Notiz beim Öffnen ganz sichtbar', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2'), H0 = await p.evaluate(() => innerHeight);
  const hgt = () => p.evaluate(() => Math.round(document.getElementById('dlg').getBoundingClientRect().height));
  const drag = async dy => { const g = await p.$('#dlg .grab'), b = await g.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= 4; i++) await p.mouse.move(x, y + dy * i / 4); await p.mouse.up(); await p.waitForTimeout(350); };
  // Aufgabe mit langer Notiz: Feld so hoch wie der Text
  const long = Array.from({ length: 14 }, (_, i) => 'Zeile ' + (i + 1) + ' der Notiz (erfunden).').join('\n');
  await p.evaluate(n => { tsPutTask({ id: 'tn1', ts: 1, done: false, text: 'Notiz-Test', who: '', due: '', list: (TS.lists[0] || {}).id || '', note: n, subs: [] }); }, long);
  await p.evaluate(() => taskDlg('tn1')); await p.waitForTimeout(400);
  const ta = await p.evaluate(() => { const e = document.querySelector('#tf2 [name=note]'); return { sh: e.scrollHeight, ch: e.clientHeight, rs: getComputedStyle(e).resize }; });
  ok(ta.ch >= ta.sh - 2 && /vertical|both/.test(ta.rs), 'Notiz nicht ganz sichtbar: ' + JSON.stringify(ta));
  // Mitte: im Fenster scrollen – Griff und Kopf bleiben oben, Ziehen am Griff geht trotzdem
  const h1 = await hgt(); await drag(Math.round(h1 - H0 * .5)); const h2 = await hgt(); ok(Math.abs(h2 - Math.round(H0 * .5)) <= 3, 'Mitte: ' + h2);
  await p.evaluate(() => { document.getElementById('dlg').scrollTop = 400; }); await p.waitForTimeout(200);
  const g = await p.evaluate(() => { const d = document.getElementById('dlg').getBoundingClientRect(), b = document.querySelector('#dlg .grab').getBoundingClientRect(), h = document.querySelector('#dlg .hd').getBoundingClientRect(); return { gd: Math.round(b.top - d.top), hd: Math.round(h.top - b.bottom), st: document.getElementById('dlg').scrollTop }; });
  ok(g.st > 100 && Math.abs(g.gd) <= 2 && g.hd >= -2 && g.hd <= 12, 'Griff/Kopf nicht oben: ' + JSON.stringify(g));
  // kurzer Zug nach oben (50 px) → nächste Größe, noch einer → fast oben
  await drag(-50); const h3 = await hgt(); ok(h3 > h2 + 100, 'kurzer Zug nach oben: ' + h2 + ' → ' + h3);
  if (h3 < Math.round(H0 * .92) - 3) { await drag(-50); ok(Math.abs((await hgt()) - Math.round(H0 * .92)) <= 3, 'zweiter kurzer Zug: fast oben'); }
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('getränke von Claude: 🤖 in der Karte, Rückgängig (entferntes zurück, neues weg, Abschnitt wird wieder angelegt)', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'); t.ship.drinks.groups[0].secs[0].items[0].ki = { uid: 'u1', at: 1, neu: 1 };
  const p = await H.open(c, base, t, '#tag-2');
  await p.evaluate(() => drinksDlg()); await p.waitForTimeout(400);
  ok((await p.evaluate(() => document.querySelectorAll('#dlg .drow .kim').length)) === 1, '🤖 fehlt');
  const r = await p.evaluate(() => { window.confirm = () => true; closeDlg();
    const sec = DRINKS.groups[0].secs[0], neu = sec.items[0], weg = { n: 'Weg (erfunden)', p: '7,00 €' };
    const u1 = kiUndo({ id: 'k1', col: 'drink', doc: 'Cocktails|' + sec.n + '|' + neu.n, before: null, after: neu });
    const u2 = kiUndo({ id: 'k2', col: 'drink', doc: 'Bier|Fass|' + weg.n, before: weg, after: null });
    return { u1, u2, names: DRINKS.groups[0].secs[0].items.map(x => x.n), bier: (DRINKS.groups.find(g => g.n === 'Bier') || { secs: [] }).secs.map(s => s.n + ':' + s.items.map(i => i.n).join()) }; });
  ok(r.u1 && r.u2 && !r.names.includes('Fantasia (erfunden)') && r.bier.join() === 'Fass:Weg (erfunden)', 'Rückgängig: ' + JSON.stringify(r));
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('getränkepaket aus den Daten: Legende/Schild ohne festen Namen, ohne Paketpreis kein Preis-Schild, Rückgängig des Pakets', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2');
  const leg = async () => { await p.evaluate(() => drinksDlg()); await p.waitForTimeout(300); const r = await p.evaluate(() => ({ t: document.querySelector('#dlg').innerText, pk3: [...document.querySelectorAll('#dlg .drow .pk3')].map(x => x.textContent + '|' + x.title) })); await p.evaluate(() => closeDlg()); return r; };
  let r = await leg(); ok(/im Paket Beispiel-Paket \(erfunden\) enthalten/.test(r.t) && /mit Beispiel-Paket \(erfunden\) nur 2 €/.test(r.t) && !/My Drinks|3 €/.test(r.t), 'Legende mit Paket: ' + r.t.slice(0, 300));
  ok(r.pk3.length === 1 && r.pk3[0] === '2 €|Mit Beispiel-Paket (erfunden) nur 2 €', 'Schild: ' + r.pk3);
  r = await p.evaluate(() => { const b = DRINKS.paket; window.confirm = () => true; kiUndo({ id: 'k9', col: 'drink', doc: '§paket', before: null, after: b }); return DRINKS.paket; });
  ok(r === undefined, 'Paket-Rückgängig');
  await p.evaluate(() => DRINKS.groups.forEach(g => g.secs.forEach(s => s.items.forEach(i => delete i.pp))));
  r = await leg(); ok(/im Getränkepaket enthalten/.test(r.t) && !/nur /.test(r.t) && !r.pk3.length, 'ohne Paketpreis: ' + r.t.slice(0, 300));
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('sicherheit: Tipp-km und Deckname werden nicht als HTML ausgeführt; KI-Protokoll bündelt einen Aufruf („Alle rückgängig“)', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'); t.data.ports[1].pois[0].km = '<img id=xss1 src=x>'; t.ship.data.dk[0][1] = '<img id=xss2 src=x>';
  const p = await H.open(c, base, t, '#tag-2');
  await p.evaluate(() => tipDlg(2, 0)); await p.waitForTimeout(300);
  ok(!(await p.evaluate(() => !!document.querySelector('#xss1'))) && /km vom/.test(await p.innerText('#dlg')), 'Tipp-km als HTML');
  await H.go(p, base, '#tag-2'); await p.evaluate(() => { deckSel = SHIP.dk[0][0]; deckDlg(); }); await p.waitForTimeout(400);
  ok(!(await p.evaluate(() => !!document.querySelector('#xss2'))), 'Deckname als HTML');
  await H.go(p, base, '#tag-2'); await p.evaluate(() => { const now = Date.now(), g = DRINKS.groups[0], s = g.secs[0];
    window.__TEST_KILOG = s.items.map((x, i) => ({ id: 'd' + i, uid: 'u1', at: now, tool: 'getraenke_loeschen', col: 'drink', doc: g.n + '|' + s.n + '|' + x.n, before: { ...x }, after: null, txt: 'Getränk „' + x.n + '“ gelöscht' }));
    s.items = []; }); await p.evaluate(() => kiLogDlg()); await p.waitForTimeout(500);
  const txt = await p.innerText('#kil'); ok(/und 1 weitere/.test(txt) && /Alle rückgängig/.test(txt), 'Gruppe fehlt: ' + txt);
  await p.click('#kil [data-kiu="0"]'); await p.waitForTimeout(400);
  ok((await p.evaluate(() => DRINKS.groups[0].secs[0].items.length)) === 2, 'nicht alle zurück');
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

/* ---------- Abgleich zwischen zwei Handys (Paket B) ----------
   Ohne echte Firestore: ein Aufzeichner (W) nimmt die Schreibvorgänge entgegen, die die App senden würde.
   „Anderes Handy/Claude“ = Änderungen, die schon auf dem Server liegen (SYNC bzw. gemerkter Stand). */
const SYNCSTUB = () => { window.W = []; const mk = path => ({ collection: c => mk(path + c + '/'), doc: id => mk(path + id),
    set: (d, o) => { W.push(['set', path, JSON.parse(JSON.stringify(d)), !!(o && o.merge)]); return Promise.resolve(); },
    update: d => { W.push(['update', path, JSON.parse(JSON.stringify(d))]); return Promise.resolve(); },
    delete: () => { W.push(['del', path]); return Promise.resolve(); } });
  window.firebase = { firestore: { FieldValue: { delete: () => '<DEL>', arrayUnion: (...a) => ({ u: a }), arrayRemove: (...a) => ({ r: a }) } } };
  dbh = mk(''); TS.mode = 'db'; FBX.user = { uid: 'u1' }; };
test('abgleich: Eintrag bearbeiten behält Kennung und Felder (rep), schreibt nur Geändertes; offenes Fenster trifft den richtigen Eintrag', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2');
  await p.evaluate(`(${SYNCSTUB})()`);
  await p.evaluate(() => { planReady = true; plan[2] = [{ id: 'e1', x: 1, n: 'Kaffee', s: 30, t: 0, at: '09:00', note: '', rep: 'r1', o: { g: 'cafe', t: { cuisine: 'x' } }, lat: 1, lon: 2, osm: 'n1' }, { id: 'e2', x: 1, n: 'Strand', s: 60, t: 0, at: '11:00', note: '' }]; savePlan(); W.length = 0;
    addPointDlg(2, null, { day: 2, pi: 1 }); });
  await p.waitForTimeout(300);
  // während das Fenster offen ist, legt das andere Handy davor einen Eintrag an → Position verschiebt sich
  await p.evaluate(() => { plan[2].unshift({ id: 'e0', x: 1, n: 'Frühstück', s: 30, t: 0, at: '08:00', note: '' }); });
  await p.fill('#apf [name=n]', 'Strand Nord'); await p.click('#apf button[type=submit]'); await p.waitForTimeout(400);
  const r = await p.evaluate(() => ({ names: plan[2].map(x => x.id + ':' + x.n), W: W.filter(w => /planitems\/e2$/.test(w[1])), del: W.filter(w => w[0] === 'del') }));
  ok(r.names.join() === 'e0:Frühstück,e1:Kaffee,e2:Strand Nord', 'falscher Eintrag geändert: ' + r.names);
  ok(r.W.length === 1 && r.W[0][0] === 'update' && r.W[0][2].n === 'Strand Nord' && !('at' in r.W[0][2]), 'nur Geändertes per update: ' + JSON.stringify(r.W));
  ok(!r.del.length, 'nichts gelöscht: ' + JSON.stringify(r.del));
  // Eintrag mit Wiederholung und Ortsangaben bearbeiten: rep bleibt, o (Ortsangaben) bleibt und steht im Dokument als om
  const r2 = await p.evaluate(async () => { W.length = 0; addPointDlg(2, null, { day: 2, pi: 1 }); await new Promise(r => setTimeout(r, 300));
    document.querySelector('#apf [name=note]').value = 'Notiz'; document.querySelector('#apf button[type=submit]').click(); await new Promise(r => setTimeout(r, 300));
    const it = plan[2].find(x => x.id === 'e1'); return { it, doc: SYNC['planitems:e1'] }; });
  ok(r2.it.rep === 'r1' && r2.it.note === 'Notiz' && r2.it.o && r2.it.o.g === 'cafe', 'Felder verloren: ' + JSON.stringify(r2.it));
  ok(r2.doc.om && r2.doc.om.g === 'cafe' && typeof r2.doc.o === 'number', 'Dokument om/o: ' + JSON.stringify(r2.doc));
  const back = await p.evaluate(() => piItem(SYNC['planitems:e1']).r.o.g); ok(back === 'cafe', 'Rückweg om → o');
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});
test('abgleich: Start ohne Netz – Ausflugswahl und Abendessen senden nur Geändertes (gemerkter Serverstand)', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2');
  const r = await p.evaluate(`(${SYNCSTUB})()`).then(() => p.evaluate(() => {
    // Serverstand beim letzten Abgleich: A gewählt, B abgewählt; seitdem hat das andere Handy C gewählt (steht nicht auf diesem Gerät)
    picksSync = { '2:A': true, '2:B': false }; picks = { '2:A': true, '2:B': false, '4:X': true }; delete picks['2:B']; persistPicks();
    const w1 = W.slice(); W.length = 0;
    picksSync = null; picks['5:Y'] = true; persistPicks(); const w2 = W.slice(); W.length = 0;   // nie abgeglichen → nichts senden
    DSYNC = { at: '18:30', dk: null, dv: null, s: 90, table: '12', skip: [2], ov: {} }; DIN = JSON.parse(JSON.stringify(DSYNC)); DIN.at = '19:00'; dinSave(true);
    const w3 = W.slice(); W.length = 0; DSYNC = null; DIN.at = '20:00'; dinSave(true);
    return { w1, w2, w3, w4: W.slice(), base: JSON.parse(localStorage.getItem('rp-' + TRIP_ID + '-picks-base')) }; }));
  ok(r.w1.length === 2 && r.w1.some(w => w[0] === 'set' && /picks\/p_4_X$/.test(w[1])) && r.w1.some(w => w[0] === 'del' && /picks\/p_2_B$/.test(w[1])), 'Wahl: nur neue + entfernte: ' + JSON.stringify(r.w1));
  ok(!r.w2.length, 'ohne Abgleich-Stand nichts senden: ' + JSON.stringify(r.w2));
  ok(r.w3.length === 1 && JSON.stringify(r.w3[0][2]) === JSON.stringify({ dinner: { at: '19:00' } }), 'Abendessen nur Uhrzeit: ' + JSON.stringify(r.w3));
  ok(!r.w4.length, 'Abendessen ohne Abgleich-Stand nichts senden');
  ok(r.base && r.base['4:X'] === true && !('2:B' in r.base), 'Stand im Gerät gemerkt: ' + JSON.stringify(r.base));
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});
test('abgleich: nach Neustart mit wartenden Änderungen feldgenau; Aufgabe in private Liste verschieben', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2');
  await p.evaluate(`(${SYNCSTUB})()`);
  const r = await p.evaluate(() => {
    const doc = (data, pend) => ({ data: () => data, metadata: { hasPendingWrites: pend } });
    // Neustart: SYNC leer, Dokument hat noch wartende Änderungen → wird trotzdem Grundlage
    syncTake('tasks:t1', doc({ list: 'L1', text: 'Koffer', done: false, note: 'alt' }, true));
    syncTake('tasks:t1', doc({ list: 'L1', text: 'ANDERS', done: false }, true));   // weiterer Schnappschuss mit wartenden Änderungen überschreibt nicht
    TS.lists = [{ id: 'L1', name: 'Gemeinsam' }, { id: 'L2', name: 'Privat', priv: true }];
    putDoc('tasks', { id: 't1', list: 'L1', text: 'Koffer', done: true, note: 'alt' }); const w1 = W.slice(); W.length = 0;
    // in die private Liste verschieben: alt löschen, neu vollständig anlegen
    putDoc('tasks', { id: 't1', list: 'L2', text: 'Koffer', done: true, note: 'alt', who: 'u1' }); const w2 = W.slice(); W.length = 0;
    // neues Dokument (kein Stand bekannt) → vollständig
    putDoc('tasks', { id: 't9', list: 'L1', text: 'Neu' }); const w3 = W.slice(); W.length = 0;
    // anderes Handy/Claude löscht t9 (Schnappschuss meldet „removed“) → Rückgängig legt es vollständig neu an
    syncDrop({ docChanges: () => [{ type: 'removed', doc: { id: 't9' } }] }, 'tasks:'); putDoc('tasks', { id: 't9', list: 'L1', text: 'Neu', done: true });
    return { w1, w2, w3, w4: W.slice() }; });
  ok(r.w1.length === 1 && r.w1[0][0] === 'update' && JSON.stringify(r.w1[0][2]) === '{"done":true}', 'nur done: ' + JSON.stringify(r.w1));
  ok(r.w2.length === 2 && r.w2[0][0] === 'del' && r.w2[0][1] === 'tasks/t1' && r.w2[1][0] === 'set' && r.w2[1][1] === 'users/u1/tasks/t1' && r.w2[1][2].text === 'Koffer' && r.w2[1][2].who === 'u1', 'verschieben: ' + JSON.stringify(r.w2));
  ok(r.w3.length === 1 && r.w3[0][0] === 'set' && !r.w3[0][3], 'neu: ' + JSON.stringify(r.w3));
  ok(r.w4.length === 1 && r.w4[0][0] === 'set' && r.w4[0][2].text === 'Neu', 'nach Löschen vollständig neu: ' + JSON.stringify(r.w4));
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});
test('abgleich: Reise offline ändern – nur der Unterschied wird gemerkt und auf den neuen Server-Stand gelegt (Claude/anderes Handy bleiben erhalten)', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2');
  const r = await p.evaluate(() => {
    const C = x => JSON.parse(JSON.stringify(x)), j0 = { ports: C(D.ports), maps: {} }, day2 = j0.ports[1], c0 = day2.ex[0].c;
    // Handy A offline: Preis eines Ausflugs ändern, eigenen Tipp anlegen
    const j1 = C(j0), q1 = j1.ports[1]; q1.ex[0].p = 99; q1.pois.push({ id: 'neu-a', n: 'Tipp A', t: 'sight', w: 'walk', lat: 1, lon: 1 });
    const patch = tpDiff(j0, j1);
    // inzwischen auf dem Server: Claude legt an Tag 2 einen weiteren Ausflug an und ändert den Ortstext an Tag 4; Handy B löscht einen Tipp an Tag 2
    const srv = C(j0); srv.ports[1].ex.push({ c: 'K1', n: 'Von Claude', p: 10 }); srv.ports[3].ort = 'Text von Claude'; const gone = srv.ports[1].pois.shift().id;
    tpApply(srv, {}, patch); const q = srv.ports[1];
    // Bearbeiten mit anderer Tageszahl → Tage als Ganzes
    const j2 = C(j0); j2.ports.pop(); const p2 = tpDiff(j0, j2);
    return { p: q.ex.find(x => x.c === c0).p, k1: q.ex.some(x => x.c === 'K1'), tipA: q.pois.some(x => x.id === 'neu-a'), gone: q.pois.some(x => x.id === gone), ort: srv.ports[3].ort, whole: !!p2.ports, size: JSON.stringify(patch).length };
  });
  ok(r.p === 99 && r.tipA, 'eigene Änderung fehlt: ' + JSON.stringify(r));
  ok(r.k1 && r.ort === 'Text von Claude', 'Änderung von Claude überschrieben: ' + JSON.stringify(r));
  ok(!r.gone, 'vom anderen Handy gelöschter Tipp kam zurück');
  ok(r.whole, 'Tageszahl geändert → ganze Tage');
  ok(r.size < 3000, 'Unterschied zu groß (ganze Reise?): ' + r.size);
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
  // gemerkte Änderung wird beim Start auf die Anzeige gelegt
  const c2 = await H.context(browser), t2 = H.trip('kreuzfahrt'), code = t2.data.ports[1].ex[0].c;
  const q = [{ pp: [{ day: 2, set: {}, del: [], arr: { ex: { key: 'c', set: [{ ...t2.data.ports[1].ex[0], p: 77 }], del: [], order: t2.data.ports[1].ex.map(x => String(x.c)) } } }], top: {}, t: {} }];
  const p2 = await H.open(c2, base, t2, '#tag-2', `localStorage.setItem('rp-${t2.id}-tripq', ${JSON.stringify(JSON.stringify(q))});`);
  ok((await p2.evaluate(c => byDay(2).ex.find(x => x.c === c).p, code)) === 77, 'gemerkte Änderung nicht angezeigt');
  ok((await p2.evaluate(() => syncInfo().k)) === 'busy', 'Anzeige „wird übertragen“ fehlt');
  await c2.close(); ok(!p2.errs.length, p2.errs.join(' | '));
});

test('paket c: Unterkunft bleibt beim Umnummerieren, KI-Protokoll wandert mit, Sicherung ohne private Listen, Quiz ohne Land-Daten', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'); delete t.data.kul.L;
  const p = await H.open(c, base, t, '#tag-2');
  await p.evaluate(`(${SYNCSTUB})()`);
  const r = await p.evaluate(async () => {
    const M = { 1: 1, 2: null, 3: 2, 4: 3, 5: 4 };   // Tag 2 gelöscht, Rest rückt auf
    const s1 = stayRemap({ d1: 2, d2: 4 }, M), s2 = stayRemap({ d1: 2, d2: 3 }, M);
    window.__TEST_KILOG = [{ id: 'a', col: 'ex', doc: '4:C40', at: 1 }, { id: 'b', col: 'poi', doc: '2:x', at: 2 }, { id: 'c', col: 'planitems', doc: 'e1', before: { d: 3, n: 'A' }, after: { d: 3, n: 'B' }, at: 3 },
      { id: 'd', col: 'dinner', doc: '5', before: { skip: [], ov: {} }, after: { skip: [5], ov: {} }, at: 4 }, { id: 'e', col: 'picks', doc: 'p', before: null, after: { k: '4:C40', v: true }, at: 5 }];
    await kiLogRemap(M); const L = window.__TEST_KILOG;
    TS.lists = [{ id: 'g', name: 'Gemeinsam' }, { id: 'pv', name: 'Privat', priv: true, owner: 'u1' }]; TS.tasks = [{ id: 't1', list: 'g', text: 'A' }, { id: 't2', list: 'pv', text: 'geheim' }];
    const b = backupObj(true), full = backupObj();
    // Sicherung der anderen Person (alt, mit deren privater Liste) zurückspielen: fremde private Liste nicht anlegen, eigene bleibt
    W.length = 0; await restoreAll({ v: 1, picks: {}, plan: {}, todo: { lists: [{ id: 'g', name: 'Gemeinsam' }, { id: 'fremd', name: 'Ihre', priv: true, owner: 'u2' }], tasks: [{ id: 't1', list: 'g', text: 'A' }, { id: 't3', list: 'fremd', text: 'ihres' }] } });
    return { s1, s2, L: L.map(x => [x.id, x.doc, x.undone || false, x.before && x.before.d, x.after && (x.after.k || x.after.skip && x.after.skip.join())]),
      b: b.todo.lists.map(l => l.id).join() + '|' + b.todo.tasks.map(x => x.id).join(), full: full.todo.lists.length,
      lists: TS.lists.map(l => l.id).join(), tasks: TS.tasks.map(x => x.id).join(), fremd: W.some(w => /fremd|t3/.test(w[1])), quiz: typeof qzPool === 'function' ? 1 : 1 }; });
  ok(r.s1 && r.s1.d1 === 2 && r.s1.d2 === 3, 'Unterkunft gekürzt statt gelöscht: ' + JSON.stringify(r.s1)); ok(r.s2 === null, 'nur gelöschte Nacht → weg');
  const L = Object.fromEntries(r.L.map(x => [x[0], x]));
  ok(L.a[1] === '3:C40' && L.b[2] === true && L.c[3] === 2 && L.d[1] === '4' && L.d[4] === '4' && L.e[4] === '3:C40', 'KI-Protokoll: ' + JSON.stringify(r.L));
  ok(r.b === 'g|t1' && r.full === 2, 'Sicherung gemeinsam ohne private: ' + r.b);
  ok(r.lists === 'pv,g' && r.tasks === 't2,t1' && !r.fremd, 'Zurückspielen: ' + r.lists + ' / ' + r.tasks);
  await p.evaluate(() => quizDlg()); await p.waitForTimeout(400);
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('liegezeit von Claude: Rückgängig stellt sie wieder her; ältere Protokolle ohne Liegezeit lassen sie stehen', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2');
  const r = await p.evaluate(async () => { window.confirm = () => true; const q = byDay(2), old = q.times; q.times = '07:00–16:30 oder 18:00'; q.ort = 'Neu';
    kiUndo({ id: 'k1', col: 'portinfo', doc: '2', before: { times: old }, after: { times: q.times } }); await new Promise(r => setTimeout(r, 200)); const a = q.times;
    q.times = '09:00–17:00'; kiUndo({ id: 'k2', col: 'portinfo', doc: '2', before: { ort: 'Alt' }, after: { ort: 'Neu' } }); await new Promise(r => setTimeout(r, 200));
    return { old, a, b: q.times, ort: q.ort }; });
  ok(r.a === r.old, 'Liegezeit nicht zurück: ' + JSON.stringify(r)); ok(r.b === '09:00–17:00' && r.ort === 'Alt', 'altes Protokoll: ' + JSON.stringify(r));
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('karte: ganz nah hineinzoomen ohne Absturz (bis Straßenebene, Route nur im Ausschnitt, Linien durchgezogen, Küste ohne Strich)', async ({ browser, base }) => {
  const c = await H.context(browser, { viewport: { width: 1400, height: 900 } }), p = await H.open(c, base, H.trip('kreuzfahrt'), '#karte');
  await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(b => /Übersichtskarte/.test(b.textContent)); if (b) b.click(); }); await p.waitForTimeout(800);
  const r0 = await p.evaluate(() => svg.classList.contains('deep'));
  await p.mouse.move(700, 450); for (let i = 0; i < 40; i++) { await p.mouse.wheel(0, -300); await p.waitForTimeout(40); }
  const r = await p.evaluate(() => { const e = svg.querySelector('#rtg .rtmain'); return { deep: svg.classList.contains('deep'), dash: getComputedStyle(e).strokeDasharray, atMin: Math.abs(vb.w - minW()) < 1e-6, clip: !!e.dataset.full, coast: getComputedStyle(svg.querySelector('.land')).stroke }; });
  ok(!r0 && r.deep && r.dash === 'none' && r.atMin && r.clip && r.coast === 'none', 'tief gezoomt: ' + JSON.stringify(r));
  for (let i = 0; i < 40; i++) { await p.mouse.wheel(0, 300); await p.waitForTimeout(20); }
  const b = await p.evaluate(() => { const e = svg.querySelector('#rtg .rtmain'); return { deep: svg.classList.contains('deep'), clip: !!e.dataset.full }; });
  ok(!b.deep && !b.clip, 'herausgezoomt wieder ganze Route: ' + JSON.stringify(b));
  // Umschalten in den Nah-Modus muss schnell sein (Route selbst zerlegt, nicht per getPointAtLength)
  const sw = await p.evaluate(() => { const cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2; vb.w = M.W / 41; vb.h = vb.w * ch / cw; vb.x = cx - vb.w / 2; vb.y = cy - vb.h / 2;
    const t0 = performance.now(); applyVB(); return { ms: performance.now() - t0, pts: (svg.querySelector('#rtg .rtmain')._pts || []).length }; });
  ok(sw.ms < 60 && sw.pts > 50, 'Umschalten zu langsam: ' + JSON.stringify(sw));
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('karte PC: mit linker Maustaste ziehen verschiebt die Karte, markiert nichts; Klick auf Ort öffnet weiter', async ({ browser, base }) => {
  const c = await H.context(browser, { viewport: { width: 1400, height: 900 } }), p = await H.open(c, base, H.trip('kreuzfahrt'), '#karte');
  await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(b => /Übersichtskarte/.test(b.textContent)); if (b) b.click(); }); await p.waitForTimeout(800);
  const x0 = await p.evaluate(() => vb.x);
  await p.mouse.move(500, 400); await p.mouse.down(); for (let i = 1; i <= 10; i++) await p.mouse.move(500 + i * 25, 400 + i * 10); await p.mouse.up(); await p.waitForTimeout(200);
  const r = await p.evaluate(x0 => ({ moved: vb.x < x0, sel: String(getSelection()) }), x0);
  ok(r.moved && !r.sel, 'Ziehen: ' + JSON.stringify(r));
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('hafentag: Frühstück an Bord vor „Ab Schiff“, „Zurück an Bord“ nach dem letzten Landgang-Eintrag', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2');
  const txt = await p.evaluate(() => { const q = byDay(2), W = calc(q).W;
    plan[2] = [{ id: 'f1', x: 1, n: 'Frühstück', s: 60, t: 0, at: hm(W.on - 90), note: '' }, { id: 'l1', x: 1, n: 'Strand', s: 120, t: 0, at: hm(W.on + 30), note: '' }, { id: 'l2', x: 1, n: 'Mittag', s: 60, t: 0, at: hm(W.on + 180), note: '' }];
    savePlan(); renderPanel(); const el = [...document.querySelectorAll('.dcard')].find(e => e.offsetParent); return el ? el.innerText : ''; });
  const i = s => txt.indexOf(s), order = ['Frühstück', 'Ab Schiff', 'Strand', 'Mittag', 'Zurück an Bord'];
  ok(order.every(s => i(s) >= 0) && order.every((s, k) => !k || i(order[k - 1]) < i(s)), 'Reihenfolge: ' + txt.replace(/\s+/g, ' ').slice(0, 300));
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});
test('tagesseite: auf einem Eintrag nach links wischen = nächster Tag; ToDos ohne Wischen-Löschen', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2'), cdp = await c.newCDPSession(p);
  await p.evaluate(() => { plan[2] = [{ id: 'w1', x: 1, n: 'Wischtest', s: 60, t: 0, at: '10:00', note: '' }]; savePlan(); renderPanel(); });
  const hor = async (sel, dx) => { const b = await p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(e => e.offsetParent); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
    const x = b[0] - dx / 2, y = b[1]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let k = 1; k <= 6; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * k / 6, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(700); };
  await hor('.blk[data-sid]', -160); ok((await p.evaluate(() => sel)) === 3, 'nach links auf Eintrag: Tag ' + await p.evaluate(() => sel));
  await H.go(p, base, '#todos'); await p.evaluate(() => { tsPutList({ id: 'L1', name: 'Liste' }); tdList = 'L1'; tsPutTask({ id: 'tw', list: 'L1', text: 'Nicht löschen', done: false }); renderPanel(); }); await p.waitForTimeout(300);
  await hor('.swr.td', -200); await p.waitForTimeout(400);
  ok(await p.evaluate(() => TS.tasks.some(x => x.id === 'tw')), 'ToDo wurde per Wischen gelöscht');
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('orte im eintrag: Tagesseite (Liste, abhaken, Karte), Reiseplan (Kurzzeile), Bearbeiten (Tipps, Suche, Google-Link, Notiz, Sortieren), Karte', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2');
  await p.evaluate(() => { window.open = u => { window.__op = u; return {}; }; plan[2] = [{ id: 'v1', x: 1, n: 'Altstadt', s: 240, t: 0, at: '10:00', note: 'Notiz bleibt', orte: [{ id: 'o1', n: 'Kathedrale', lat: 18.2, lon: -68.9, note: 'Eintritt 5 €' }, { id: 'o2', n: 'Markt' }] }, { id: 'v2', x: 1, n: 'Mittag', s: 60, t: 0, at: '14:15', note: '' }]; savePlan(); renderPanel(); });
  await p.waitForTimeout(300);
  const vis = s => p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(x => x.offsetParent); return e ? e.innerText.replace(/\s+/g, ' ') : ''; }, s);
  const full = await vis('.orl'); ok(/Orte · 0 von 2 gesehen/.test(full) && /Kathedrale Eintritt 5 €/.test(full) && /\+ Ort/.test(full), 'Liste: ' + full);
  ok(await p.evaluate(() => { const b = [...document.querySelectorAll('.blk[data-sid]')].find(x => /Mittag/.test(x.textContent)); return b && !b.querySelector('.orl'); }), 'Orte nur beim eigenen Eintrag');
  await p.click('[data-orok="2|0|1"]'); await p.waitForTimeout(200);
  ok((await p.evaluate(() => [plan[2][0].orte[1].ok, document.querySelector('#ov').hidden])).join() === '1,true', 'Abhaken ohne Fenster');
  ok(/1 von 2 gesehen/.test(await vis('.orl')), 'Zähler');
  await p.click('[data-orgo="2|0|0"]'); ok((await p.evaluate(() => window.__op)) === 'https://www.google.com/maps/search/?api=1&query=18.2,-68.9', 'Karte-Link');
  // Bearbeiten über „+ Ort“: aus Tipps, Suche, Google-Link, Notiz; Sortieren durch langes Drücken und Ziehen
  await p.click('[data-oradd="2|0"]'); await p.waitForTimeout(500);
  await p.click('[data-orm="t"]'); await p.click('[data-ort="0"]'); await p.waitForTimeout(150);
  await p.click('[data-orm="s"]'); await p.fill('#orq', 'Teststrand'); await p.click('#ors'); await p.waitForTimeout(600); await p.click('[data-orx="0"]'); await p.waitForTimeout(150);
  await p.click('[data-orm="g"]'); await p.fill('#org', 'Aussicht https://www.google.com/maps/place/Aussicht/@18.1,-68.8,17z'); await p.fill('#orgn', 'Aussichtspunkt'); await p.click('#orgo'); await p.waitForTimeout(200);
  await p.fill('[data-ornote="1"]', 'Mo zu');
  const names = () => p.evaluate(() => [...document.querySelectorAll('#apo .orr b')].map(b => b.textContent));
  const before = await names(); ok(before.length === 5, 'Editor: ' + before);
  const box = async i => p.evaluate(i => { const r = document.querySelectorAll('#apo .orr b')[i].getBoundingClientRect(); return [r.left + 10, r.top + r.height / 2]; }, i);
  const a = await box(4), z = await box(0); await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.waitForTimeout(650);
  for (let k = 1; k <= 8; k++) await p.mouse.move(a[0], a[1] + (z[1] - 6 - a[1]) * k / 8); await p.mouse.up(); await p.waitForTimeout(300);
  const after = await names(); ok(after[0] === before[4] && after.length === 5, 'Sortieren: ' + before + ' → ' + after);
  await p.click('#apf button[type=submit]'); await p.waitForTimeout(400);
  const O = await p.evaluate(() => plan[2].find(x => x.id === 'v1').orte);
  ok(O.length === 5 && O[0].n === 'Aussichtspunkt' && O[0].lat === 18.1 && /maps\/place/.test(O[0].gurl) && O.find(o => o.n === 'Markt').note === 'Mo zu' && O.find(o => o.n === 'Markt').ok === 1 && O.some(o => o.ti), 'Gespeichert: ' + JSON.stringify(O).slice(0, 400));
  ok((await p.evaluate(() => plan[2].find(x => x.id === 'v1').note)) === 'Notiz bleibt', 'Notiz bleibt');
  ok(await p.evaluate(() => { const D = piDoc({ ...plan[2][0] }, 2, 0); return Array.isArray(D.orte) && D.orte.length === 5; }), 'im Dokument (planitems)');
  // Karte des Tages: Orte mit Lage als Punkte
  ok(await p.evaluate(() => { const it = []; mapPins(it); return it.filter(x => /Ort in „Altstadt“/.test(x.aria || '')).length; }) === 4, 'Punkte auf der Karte');
  await H.go(p, base, '#plan'); const sh = await vis('.ors'); ok(/📍 Aussichtspunkt · .* \+2 · 1\/5 gesehen/.test(sh), 'Reiseplan: ' + sh);
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('orte im eintrag: am Handy lange drücken und ziehen sortiert im Fenster (kein Fenster-Wischen)', async ({ browser, base }) => {
  const c = await H.context(browser), p = await H.open(c, base, H.trip('kreuzfahrt'), '#tag-2'), cdp = await c.newCDPSession(p);
  await p.evaluate(() => { plan[2] = [{ id: 'v1', x: 1, n: 'Altstadt', s: 240, t: 0, at: '10:00', note: '', orte: ['A', 'B', 'C', 'D'].map((n, i) => ({ id: 'o' + i, n })) }]; savePlan(); renderPanel(); addPointDlg(2, null, { day: 2, pi: 0, ori: true }); });
  await p.waitForTimeout(800);
  const nm = () => p.evaluate(() => [...document.querySelectorAll('#apo .orr b')].map(b => b.textContent).join(''));
  const bx = i => p.evaluate(i => { const r = document.querySelectorAll('#apo .orr b')[i].getBoundingClientRect(); return [r.left + 10, r.top + r.height / 2]; }, i);
  const a = await bx(3), z = await bx(0);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a[0], y: a[1] }] }); await p.waitForTimeout(700);
  for (let k = 1; k <= 10; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a[0], y: a[1] + (z[1] - 8 - a[1]) * k / 10 }] }); await p.waitForTimeout(30); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(400);
  ok((await nm()) === 'DABC' && await p.evaluate(() => !document.querySelector('#ov').hidden), 'Touch-Sortieren: ' + await nm());
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('check: Liste mit Frage, Ja hakt ab (mit Zeitpunkt), Nein nimmt den Haken weg, Ergebnis, Fehlende nochmal, letzter Check', async ({ browser, base }) => {
  const c = await H.context(browser), p = await H.open(c, base, H.trip('kreuzfahrt'), '#todos');
  await p.evaluate(() => listDlg()); await p.waitForTimeout(300); await p.fill('#lf [name=n]', 'Packliste Test');
  ok((await p.evaluate(() => document.querySelector('#lf [name=cq]').value)) === 'Eingepackt?', 'Frage für Packliste vorgeschlagen');
  await p.click('#lf button[type=submit]'); await p.waitForTimeout(300);
  ok((await p.evaluate(() => TS.lists.find(l => l.id === tdList).cq)) === 'Eingepackt?', 'Frage gespeichert');
  await p.evaluate(() => { ['Pass', 'Kabel', 'Maske'].forEach((t, i) => tsPutTask({ id: 'k' + i, list: tdList, text: t, done: i === 0, ...(i === 0 ? { doneAt: Date.parse('2099-04-30T16:40:00Z'), doneBy: 'x' } : {}), ord: i * 10, ts: i })); renderPanel(); });
  await p.waitForTimeout(300); ok(/1 von 3 eingepackt/.test(await p.evaluate(() => document.querySelector('.chkbar').innerText)), 'Leiste');
  await p.click('.chkbar [data-chkgo]'); await p.waitForTimeout(400);
  const txt = () => p.evaluate(() => document.querySelector('#chkroot').innerText.replace(/\s+/g, ' '));
  let t = await txt(); ok(/Eingepackt\? Pass ✓ eingepackt am .*30\.04\./.test(t), 'Karte 1: ' + t);
  await p.click('[data-chka="n"]'); await p.waitForTimeout(200); t = await txt(); ok(/Kabel ○ noch nicht eingepackt/.test(t), 'Karte 2: ' + t);
  await p.click('[data-chka="y"]'); await p.waitForTimeout(200); await p.click('[data-chks]'); await p.waitForTimeout(300);
  t = await txt(); ok(/1 von 3 eingepackt · 1 übersprungen/.test(t) && /Fehlt noch \(1\) ✗ Pass/.test(t), 'Ergebnis: ' + t);
  const L = await p.evaluate(() => TS.tasks.filter(t => t.list === tdList).map(t => [t.text, !!t.done, !!t.doneAt, t.doneBy || '']));
  ok(JSON.stringify(L) === JSON.stringify([['Pass', false, false, ''], ['Kabel', true, true, ''], ['Maske', false, false, '']]), 'Liste: ' + JSON.stringify(L));
  ok((await p.evaluate(() => TS.lists.find(l => l.id === tdList).chk.miss)) === 1, 'letzter Check gemerkt');
  await p.click('[data-chkre]'); await p.waitForTimeout(500); t = await txt(); ok(/Punkt 1 von 1 .* Pass/.test(t), 'Fehlende nochmal: ' + t);
  await p.click('[data-chka="y"]'); await p.waitForTimeout(300); ok(/Alles dabei/.test(await txt()), 'Alles dabei');
  ok(await p.evaluate(() => TS.tasks.find(t => t.id === 'k0').done && !!TS.tasks.find(t => t.id === 'k0').doneAt), 'nachgeholt abgehakt');
  await p.evaluate(() => closeDlg()); await p.waitForTimeout(200);
  // Abhaken direkt in der Liste merkt den Zeitpunkt; Abwählen entfernt ihn
  await p.evaluate(() => { const x = document.querySelector('[data-tdone="k2"]'); x.checked = true; x.dispatchEvent(new Event('change')); });
  ok(await p.evaluate(() => !!TS.tasks.find(t => t.id === 'k2').doneAt), 'Zeitpunkt beim Abhaken');
  // Eigene Frage
  await p.evaluate(() => listDlg(tdList)); await p.waitForTimeout(300); await p.selectOption('#lf [name=cq]', '*'); await p.fill('#lf [name=cqo]', 'Dabei?'); await p.click('#lf button[type=submit]'); await p.waitForTimeout(300);
  ok((await p.evaluate(() => [cqOf(TS.lists.find(l => l.id === tdList)), cqPart(TS.lists.find(l => l.id === tdList))].join())) === 'Dabei?,abgehakt', 'eigene Frage');
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});
test('check: Erinnerung am Abreisetag, Rückreise-Check an den letzten Tagen ändert die Liste nicht', async ({ browser, base }) => {
  const t = H.trip('kreuzfahrt'), at = d => `localStorage.setItem('rp-sim', JSON.stringify({ off: Date.parse('${d}T09:00:00Z') - Date.now() }));`;
  const setup = () => { tsPutList({ id: 'P', name: 'Packliste', cq: 'Eingepackt?' }); tsPutTask({ id: 'a', list: 'P', text: 'Pass', done: true, ts: 1 }); tsPutTask({ id: 'b', list: 'P', text: 'Kabel', done: false, ts: 2 }); renderPanel(); };
  const c = await H.context(browser); let p = await H.open(c, base, t, '#heute', at(t.trip.start));
  await p.evaluate(setup); await p.waitForTimeout(300);
  ok(/Pack-Check/i.test(await p.evaluate(() => document.querySelector('#panel').innerText)), 'Erinnerung am Abreisetag');
  await p.close(); p = await H.open(c, base, t, '#heute', at(t.trip.end)); await p.evaluate(setup); await p.waitForTimeout(300);
  ok(/Rückreise-Check/i.test(await p.evaluate(() => document.querySelector('#panel').innerText)), 'Rückreise-Erinnerung');
  await p.click('[data-chkgo="P|back"]'); await p.waitForTimeout(400);
  ok(/Wieder eingepackt\?/.test(await p.evaluate(() => document.querySelector('#chkroot').innerText)), 'Rückreise-Frage');
  await p.evaluate(() => document.querySelector('[data-chka="n"]').click()); await p.waitForTimeout(150); await p.evaluate(() => document.querySelector('[data-chka="y"]').click()); await p.waitForTimeout(300);   // Knöpfe per Skript: das Band der Zeit-Simulation liegt darüber
  ok(await p.evaluate(() => TS.tasks.find(x => x.id === 'a').done === true && TS.tasks.find(x => x.id === 'b').done === false), 'Rückreise-Check ändert die Liste nicht');
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

test('fenster: Wischen im Inhalt vergrößert zuerst das Fenster, dann scrollt der Inhalt; nach unten schließt', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2'), cdp = await c.newCDPSession(p), H0 = await p.evaluate(() => innerHeight);
  const swipe = async (x, y, dy) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + dy * i / 6 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(400); };
  const st = () => p.evaluate(() => { const d = document.getElementById('dlg'); return { h: $('#ov').hidden ? 0 : Math.round(d.getBoundingClientRect().height), top: Math.round(d.getBoundingClientRect().top), sc: d.scrollTop }; });
  // kleines Fenster (Inhalt passt): Wisch nach oben im Inhalt → fast oben, ohne zu scrollen
  await p.evaluate(() => exPhotoDlg(2, byDay(2).ex[0].c)); await p.waitForTimeout(300);
  let a = await st(); await swipe(200, a.top + Math.round(a.h * .6), -80); let b = await st();
  ok(Math.abs(b.h - Math.round(H0 * .92)) <= 3 && b.sc === 0, 'kleines Fenster: ' + JSON.stringify({ a, b }));
  // Wisch nach unten im Inhalt (ganz oben) → zurück auf Standard, nochmal → schließen
  await swipe(200, b.top + 200, 80); const c1 = await st(); ok(Math.abs(c1.h - a.h) <= 3, 'zurück: ' + JSON.stringify(c1));
  await swipe(200, c1.top + 120, 200); ok((await st()).h === 0, 'nach unten schließt nicht');
  // großes Fenster: auf Mitte ziehen; Wisch nach oben vergrößert statt zu scrollen; ganz groß → Inhalt scrollt
  await p.evaluate(() => exEditDlg(2, byDay(2).ex[0].c)); await p.waitForTimeout(300);
  a = await st(); const g = await p.$('#dlg .grab'), gb = await g.boundingBox();
  await p.mouse.move(gb.x + 100, gb.y + 10); await p.mouse.down(); await p.mouse.move(gb.x + 100, gb.y + 10 + (a.h - H0 * .5), { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(400);
  b = await st(); ok(Math.abs(b.h - Math.round(H0 * .5)) <= 3, 'Mitte: ' + b.h);
  await swipe(200, b.top + Math.round(b.h * .6), -60); const c2 = await st(); ok(c2.h > b.h + 100 && c2.sc === 0, 'Mitte → größer ohne Scrollen: ' + JSON.stringify(c2));
  // langer Inhalt in voller Größe: jetzt scrollt der Inhalt, das Fenster bleibt
  await p.evaluate(() => { closeDlg(); byDay(2).ex[0].prog = 'Langes Programm (erfunden). '.repeat(35); }); await p.waitForTimeout(150);
  await p.evaluate(() => exEditDlg(2, byDay(2).ex[0].c)); await p.waitForTimeout(400);
  const big = await st(); ok(Math.abs(big.h - Math.round(H0 * .92)) <= 3, 'langer Inhalt öffnet groß: ' + big.h);
  await swipe(200, big.top + Math.round(big.h * .7), -150); const c4 = await st();
  ok(Math.abs(c4.h - big.h) <= 3 && c4.sc > 0, 'oben: Inhalt sollte scrollen: ' + JSON.stringify({ big, c4 }));
  await c.close(); ok(!p.errs.length, p.errs.join(' | '));
});

/* ---------- Tagesplan ---------- */
test('tagesplan: Eintrag hinzufügen und Reihenfolge Ab Schiff → … → Zurück an Bord', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt'), p = await H.open(c, base, t, '#tag-2');
  await p.evaluate(() => addPointDlg(2)); await p.fill('#apf [name=n]', 'Kaffee'); await p.fill('#apf [name=at]', '10:00'); await p.click('#apf button[type=submit]'); await p.waitForTimeout(500);
  const txt = await p.evaluate(() => document.querySelector('.tl').innerText);
  await c.close(); ok(/Ab Schiff[\s\S]*Kaffee[\s\S]*Zurück an Bord/.test(txt), 'Reihenfolge falsch: ' + txt.slice(0, 200)); ok(!p.errs.length, p.errs.join(' | '));
});
test('tagesplan: Mehrfacheintrag über mehrere Tage, Überschneidung auslassen', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt');
  const p = await H.open(c, base, t, '#tag-2', `localStorage.setItem('rp-${t.id}-plan-v1',JSON.stringify({4:[{x:1,n:'Yoga',s:60,at:'07:30'}]}))`);
  await p.evaluate(() => addPointDlg(2)); await p.fill('#apf [name=n]', 'Frühstück'); await p.fill('#apf [name=at]', '07:00');
  await p.selectOption('#apf [name=rep]', '5'); await p.click('#apf button[type=submit]'); await p.waitForTimeout(400);
  const warn = await p.evaluate(() => !!document.querySelector('#aprep .repw')); await p.click('[data-rep="skip"]'); await p.waitForTimeout(500);
  const r = await p.evaluate(() => [2, 3, 4, 5].map(d => (plan[d] || []).filter(x => x.n === 'Frühstück').length).join(''));
  await c.close(); ok(warn, 'keine Warnung'); ok(r === '1101', 'Tage: ' + r); ok(!p.errs.length, p.errs.join(' | '));
});

/* ---------- Reise bearbeiten ---------- */
test('bearbeiten: Station verschieben – Einträge und Ausflüge wandern mit', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt');
  const p = await H.open(c, base, t, '#tag-2', `localStorage.setItem('rp-${t.id}-plan-v1',JSON.stringify({2:[{id:'e1',x:1,n:'Testeintrag',s:60,t:0,at:'',note:''}]}));localStorage.setItem('rp-${t.id}-picks-v1',JSON.stringify({'2:B12':true}))`);
  p.on('dialog', d => d.accept());
  await p.evaluate(() => editOpen()); await p.waitForTimeout(700);
  await p.click('[data-st="1"]'); await p.waitForTimeout(300); await p.selectOption('[name=pos]', '3'); await p.click('#edok'); await p.waitForTimeout(300);
  await p.click('#edsave'); await p.waitForTimeout(1500);
  const r = await p.evaluate(() => ({ name: window.__SAVED.data.ports[3].name, plan: Object.keys(plan), picks: Object.keys(picks) }));
  await c.close(); ok(r.name === 'Inselort Beta' && r.plan.includes('4') && r.picks.includes('4:B12'), JSON.stringify(r)); ok(!p.errs.length, p.errs.join(' | '));
});

/* ---------- Assistent ---------- */
test('assistent: neue Reise anlegen (Ortssuche, Wie Vortag)', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt');
  const p = await H.open(c, base, t, '#tag-2', `window.__createTrip=async o=>{window.__CREATED=o;return 'ok'};window.__listTrips=async()=>[];`);
  await p.evaluate(() => wizOpen()); await p.waitForTimeout(600);
  await p.fill('[name=title]', 'Testreise'); await p.click('[data-k=roadtrip]'); await p.fill('[name=start]', '2099-01-01'); await p.fill('[name=end]', '2099-01-02');
  await p.click('#wz1 button[type=submit]'); await p.waitForTimeout(400);
  await p.click('[data-d="0"]'); await p.waitForTimeout(300); await p.fill('#wzq', 'Testort'); await p.waitForTimeout(1200); await p.click('[data-r="0"]'); await p.click('#wzd button[type=submit]'); await p.waitForTimeout(300);
  await p.click('[data-d="1"]'); await p.waitForTimeout(300); await p.click('[data-kk=same]'); await p.click('#wzd button[type=submit]'); await p.waitForTimeout(300);
  await p.click('#wznx'); await p.waitForTimeout(1200); await p.click('#wzopen'); await p.click('#wzgo'); await p.waitForTimeout(1500);
  const o = await p.evaluate(() => window.__CREATED);
  await c.close(); ok(o && o.data.ports.length === 2 && o.data.ports[1].name === o.data.ports[0].name && H_ok(o), 'Reise nicht korrekt angelegt'); ok(!p.errs.length, p.errs.join(' | '));
});
global.H_ok = o => H.tripCheck(o).ok;

/* ---------- An- und Abreise ---------- */
test('anreise: Flug + Mietwagen, Zeitumstellung', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('roadtrip'), p = await H.open(c, base, t, '#plan');
  await p.click('[data-tv=out]'); await p.waitForTimeout(400);
  const pick = async (sel, q, i = 0) => { await p.click(sel); await p.waitForTimeout(300); await p.fill('#tvq', q); await p.waitForTimeout(1200); await p.click(`#tvr [data-r="${i}"]`); await p.waitForTimeout(300); };
  await pick('[data-pl="0|f"]', 'FRA'); await pick('[data-pl="0|t"]', 'TFS');
  await p.fill('[data-s="0|dd"]', '2099-08-10'); await p.fill('[data-s="0|dt"]', '06:00'); await p.fill('[data-s="0|ad"]', '2099-08-10'); await p.fill('[data-s="0|at"]', '09:30');
  await p.click('#tvadd'); await p.waitForTimeout(300); await p.click('[data-sm="1|car"]'); await p.waitForTimeout(200); await pick('[data-pl="1|t"]', 'Musterstadt'); await p.fill('[data-s="1|dt"]', '11:00');
  await p.click('#tvf button[type=submit]'); await p.waitForTimeout(2500);
  await p.click('.tvb summary'); await p.waitForTimeout(300); const s = await p.locator('.tvb').first().innerText();
  await c.close(); ok(/Uhr −1 Std\./.test(s) && /⏱/.test(s) && /🔁|📍/.test(s), s.replace(/\n/g, ' | ')); ok(!p.errs.length, p.errs.join(' | '));
});

/* ---------- Gemeinsame Tageslogik: Node (Server) rechnet wie die App ---------- */
test('tageslogik: app.js enthält dayplan.js unverändert (sonst: node tools/dayplan-sync.js)', async () => {
  const S = require(path.join(H.ROOT, 'tools/dayplan-sync.js')), b = S.block(fs.readFileSync(path.join(H.ROOT, 'app.js'), 'utf8'));
  ok(fs.readFileSync(path.join(H.ROOT, 'functions/dayplan.js'), 'utf8') === fs.readFileSync(path.join(H.ROOT, 'dayplan.js'), 'utf8'), 'functions/dayplan.js veraltet – node tools/dayplan-sync.js');
  ok(b !== null, 'Markierungen in app.js fehlen'); ok(b === fs.readFileSync(path.join(H.ROOT, 'dayplan.js'), 'utf8').replace(/\r\n/g, '\n').replace(/\s*$/, '\n'), 'app.js und dayplan.js weichen ab');
});
// Projektion der Ergebnisse (gleicher Code in Browser und Node)
const DP_PROJ = `P.map(p=>{const c=dp.calc(p);return {day:p.day,today:dp.todayStr(),W:c.W,back:c.back,slack:c.slack,fee:c.fee,cost:c.cost,u:c.u,ret:c.ret,
  rows:c.rows.map(r=>[r.a,r.b,r.st,r.q.n,!!r.tour,!!r.board,!!r.dinner,!!r.skip,r.pi,r.lg&&r.lg.t]),emb:dp.embList(p),aab:dp.aabInfo(p),din:dp.dinRow(p)&&dp.dinRow(p).q.n,
  nn:(n=>n&&[n.now,n.cur&&n.cur.q.n,n.nx&&n.nx.q.n])(dp.nowNext(p)),live:c.rows.map(r=>dp.rowLive(p,r)),now:dp.portNow(p)}})`;
for (const name of ['kreuzfahrt', 'roadtrip'])
  test(`tageslogik: Node rechnet wie die App (${name})`, async ({ browser, base }) => {
    const RPDP = require(path.join(H.ROOT, 'dayplan.js')), t = H.trip(name), P = t.data.ports, plan = {};
    P.forEach(p => { plan[p.day] = [...(p.pois || []).slice(0, 2).filter(q => q.g).map((q, i) => ({ i, ti: q.id })), { x: 1, n: 'Kaffee', s: 30, t: 10 }, { x: 1, n: 'Fix', s: 60, at: '13:15' }, { x: 1, n: 'Bord', s: 30, at: '21:00', dk: 9, dv: 0 }]; });
    const din = { at: '18:30', s: 90, table: '7', skip: [3], ov: { 2: '19:45' } }, c = await H.context(browser), pg = await c.newPage();
    await pg.clock.setFixedTime(new Date(t.trip.start + 'T09:40:00Z').getTime() + 864e5);   // Tag 2, vormittags
    await pg.addInitScript(`window.__TEST_TRIP=${JSON.stringify(t)};localStorage.setItem('rp-${t.id}-plan-v1',${JSON.stringify(JSON.stringify(plan))});localStorage.setItem('rp-${t.id}-dinner',${JSON.stringify(JSON.stringify(din))})`);
    const errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.goto(base + '/index.html#plan'); await pg.waitForTimeout(1500);
    const r = await pg.evaluate(PROJ => ({ app: new Function('dp', 'P', 'return ' + PROJ)(DP, D.ports), data: JSON.parse(JSON.stringify({ trip: TRIP, ports: D.ports, plan, picks, din: DIN, ship: SHIP, cruise: CRUISE, now: nowMs() })) }), DP_PROJ);
    const d = r.data, dp = RPDP.make({ trip: d.trip, ports: d.ports, plan: d.plan, picks: d.picks, din: d.din, ship: d.ship, cruise: d.cruise, now: () => d.now });
    const node = new Function('dp', 'P', 'return ' + DP_PROJ)(dp, d.ports), a = JSON.stringify(r.app), b = JSON.stringify(node);
    await c.close(); ok(!errs.length, errs.join(' | ')); ok(r.app.some(x => x.rows.length > 2) && r.app.some(x => x.din), 'zu wenig geprüft');
    ok(a === b, 'Unterschied App/Node: ' + (() => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a.slice(Math.max(0, i - 80), i + 80) + ' ≠ ' + b.slice(Math.max(0, i - 80), i + 80); })());
  });

/* ---------- Server für den Claude-Konnektor (functions/test/mcp.test.js) ---------- */
test('mcp-server: Anmeldung, Werkzeuge, Angriffsfälle (functions/test/mcp.test.js)', async () => {
  if (!fs.existsSync(path.join(H.ROOT, 'functions/node_modules/@modelcontextprotocol/sdk'))) { console.log('      (übersprungen: erst „npm install“ im Ordner functions)'); return; }
  const r = require('child_process').spawnSync(process.execPath, [path.join(H.ROOT, 'functions/test/mcp.test.js')], { encoding: 'utf8', timeout: 120000 });
  ok(r.status === 0, (r.stdout || '').split('\n').filter(l => /FAIL|Fehler|Error/.test(l)).slice(0, 6).join(' | ') || (r.stderr || '').slice(0, 300));
});

/* ---------- Teilen aus Google Maps ---------- */
test('teilen: Google-Maps-Link setzt den Pin', async ({ browser, base }) => {
  const c = await H.context(browser), t = H.trip('kreuzfahrt');
  const p = await H.open(c, base, t, '?text=' + encodeURIComponent('Testort\nhttps://maps.app.goo.gl/abc') + '#heute'); await p.waitForTimeout(1000);
  const s = await p.locator('#apl').innerText();
  await c.close(); ok(/auf der Karte/.test(s), s); ok(!p.errs.length, p.errs.join(' | '));
});

/* ---------- Ablauf ---------- */
(async () => {
  const { srv, url } = await H.serve(), browser = await H.chromium.launch();
  let fail = 0; const t0 = Date.now();
  for (const x of T) {
    if (only && !x.name.toLowerCase().includes(only)) continue;
    try { await x.fn({ browser, base: url }); console.log('PASS  ' + x.name); }
    catch (e) { fail++; console.log('FAIL  ' + x.name + '\n      ' + String(e.message || e).slice(0, 400)); }
  }
  await browser.close(); srv.close();
  console.log(`\n${fail ? fail + ' Test(s) fehlgeschlagen' : 'Alle Tests bestanden'} · ${Math.round((Date.now() - t0) / 1000)} s`);
  process.exit(fail ? 1 : 0);
})();
