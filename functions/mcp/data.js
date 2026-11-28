/* Einziger Lesebaustein für Reisedaten (das Admin SDK umgeht die Firestore-Regeln – deshalb feste Positivliste):
 *   trips (alle Reisen, Kopfdaten für die Auswahl) · trips/<id> · ships/<id> (Deckplan, Getränkekarte) · trips/<id>/{planitems, picks, plandays/meta, plandays/d<N> (alt),
 *   travel, stays, files, lists + tasks (nur gemeinsame), members/<uid> (nur Vorname n, für „Person“ bei Aufgaben)}
 * NIE: users/…, config/user_*, plandays/quiz_*, backups, photos, lists, tasks.
 * Bereinigt wird beim Lesen (keine Sitzplätze, Buchungsnummern, Kabine, Namen). Aufbereitung wie in der App (index.html/app.js). */
'use strict';
const TRIP_RE = /^[\w-]{1,80}$/;
const TYPES = ['sight', 'beach', 'nature', 'factory', 'town'];

function reader(S) {
  const cache = new Map();   // je Reise 30 s, spart Lesezugriffe bei mehreren Werkzeug-Aufrufen hintereinander
  async function load(trip, fresh) {
    if (!TRIP_RE.test(String(trip || ''))) throw new Error('Reise ungültig');
    const c = cache.get(trip); if (!fresh && c && Date.now() - c.at < 30e3) return c.v;
    const t = await S.get('trips/' + trip); if (!t) throw new Error('Reise nicht gefunden');
    let j = {}; try { j = JSON.parse(t.json || '{}'); } catch (e) { j = {}; }
    const meta = { title: t.title || '', kind: t.kind || '', start: t.start, end: t.end, tz: t.tz, operator: t.operator || '', ship: t.ship || null };
    const ports = Array.isArray(j.ports) ? j.ports : [];
    // wie die App: unbekannte Tipp-Typen → Sehenswertes, feste Kennung je Tipp
    ports.forEach(p => (p.pois || []).forEach((q, i) => { if (!TYPES.includes(q.t)) q.t = 'sight'; if (!q.id) q.id = 't' + p.day + '_' + i; }));
    let ship = null;
    if (meta.ship && TRIP_RE.test(meta.ship)) { const s = await S.get('ships/' + meta.ship); if (s) { try { const d = JSON.parse(s.json || '{}'); ship = { dk: Array.isArray(d.dk) ? d.dk : [], drinks: null }; try { const g = JSON.parse(s.drinks || 'null'); if (g && Array.isArray(g.groups)) ship.drinks = g; } catch (e) {} } catch (e) { ship = { dk: [] }; } } }
    const base = 'trips/' + trip + '/';
    const [items, pk, m, tv, st, fl, ls, tk, mb] = await Promise.all([S.list(base + 'planitems'), S.list(base + 'picks'), S.get(base + 'plandays/meta'), S.list(base + 'travel'), S.list(base + 'stays'), S.list(base + 'files'), S.list(base + 'lists'), S.list(base + 'tasks'), S.list(base + 'members')]);
    // Tagesplan: je Tag nach o, dann Kennung sortieren (wie planMigrate in app.js)
    const plan = {}; let legacy = false;
    if (items.length || (m && m.planV2)) {
      items.forEach(({ id, data }) => { const { d, o, ...r } = data || {}; if (!(+d >= 1)) return; (plan[+d] = plan[+d] || []).push({ ...r, id, _o: typeof o === 'number' ? o : 0 }); });
      // _o bleibt erhalten (Reihenfolge für neue Einträge), wird bei der Ausgabe nicht gezeigt
      Object.values(plan).forEach(a => a.sort((p, q) => p._o - q._o || String(p.id).localeCompare(q.id)));
    } else {  // Altbestand vor planV2
      for (const p of ports) { const d = await S.get(base + 'plandays/d' + p.day); if (d && Array.isArray(d.items)) { plan[p.day] = d.items; legacy = true; } }
    }
    // Tipp-Einträge: Position i aus der festen Kennung ti (planTipFix)
    Object.entries(plan).forEach(([d, a]) => { const L = ((ports.find(p => p.day === +d) || {}).pois) || []; a.forEach(s => { if (!s || s.x) return; if (s.ti) { const k = L.findIndex(q => q.id === s.ti); if (k >= 0) s.i = k; } }); });
    const picks = {}; pk.forEach(({ data }) => { if (data && typeof data.k === 'string') picks[data.k] = !!data.v; });
    const dn = (m && m.dinner) || {};
    const din = { at: dn.at || '', dk: dn.dk ?? null, dv: dn.dv ?? null, s: dn.s || 90, table: '', skip: Array.isArray(dn.skip) ? dn.skip : [], ov: dn.ov || {} };   // Tischnummer bewusst weggelassen
    // An-/Abreise: ohne Sitzplatz, Buchungsnummer, Notiz; Adressen nur als Ort (ohne Straße, PLZ, Koordinaten)
    const place = x => { if (!x) return null; const o = { tz: x.tz }; if (x.c) { o.c = x.c; o.n = x.n; } else { const a = String(x.a || '').replace(/^\s*\d{4,5}\s+/, '').trim(); o.n = a || (/\d/.test(x.n || '') ? 'Adresse' : (x.n || 'Ort')); } return o; };
    const travel = {}; tv.forEach(({ id, data }) => { if (id === 'out' || id === 'back') travel[id] = { mode: data.mode, segs: (data.segs || []).map(s => ({ m: s.m, f: place(s.f), t: place(s.t), dd: s.dd, dt: s.dt, ad: s.ad, at: s.at, no: s.no, km: s.km, min: s.min, calc: s.calc })) }; });
    const stays = st.map(({ id, data }) => ({ id, n: data.n, d1: data.d1, d2: data.d2, ci: data.ci, co: data.co }));   // ohne Adresse, Buchungsnummer
    const files = fl.map(({ data }) => ({ title: data.title, days: data.days || [], tv: data.tv || [], ts: data.ts || 0 }));
    // ToDos: nur gemeinsame Listen (private liegen unter users/<uid>/ und werden nie gelesen)
    const lists = ls.filter(x => x.data && !x.data.priv).map(({ id, data }) => ({ id, name: data.name || 'Liste', ord: data.ord || 0 }));
    const tasks = tk.filter(x => x.data && lists.some(l => l.id === x.data.list)).map(({ id, data }) => ({ id, text: data.text || '', done: !!data.done, due: data.due || '', list: data.list, note: data.note || '', who: data.who || '', subs: Array.isArray(data.subs) ? data.subs.filter(x => x && x.text).map(x => ({ id: x.id, text: String(x.text), done: !!x.done })) : [], ts: data.ts || 0, ki: data.ki || null }));
    // Mitreisende: nur die Vornamen, wie sie in der App bei „Person“ stehen (für Aufgaben)
    const people = mb.map(x => x.data && x.data.n).filter(n => typeof n === 'string' && n.trim()).map(n => n.trim().slice(0, 20));
    const v = { trip, meta, ports, ship, plan, picks, din, travel, stays, files, lists, tasks, people, planV2: !!(m && m.planV2) || items.length > 0 || !legacy, metaV2: !!(m && m.planV2) };   // neue Reise ohne alten Tagesplan: gleich im neuen Format
    cache.set(trip, { at: Date.now(), v }); if (cache.size > 10) cache.delete(cache.keys().next().value);
    return v;
  }
  // Alle Reisen (nur Kopfdaten), 60 s zwischengespeichert – für das Werkzeug „reisen“ und die Auswahl ohne Angabe
  let tl = null;
  async function trips(fresh) {
    if (!fresh && tl && Date.now() - tl.at < 60e3) return tl.L;
    const L = (await S.listFields('trips', ['title', 'kind', 'start', 'end'])).filter(x => TRIP_RE.test(x.id) && x.data).map(({ id, data }) => ({ id, title: String(data.title || id), kind: String(data.kind || ''), start: String(data.start || ''), end: String(data.end || '') }))
      .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
    tl = { at: Date.now(), L }; return L;
  }
  return { load, trips, drop: trip => { cache.delete(trip); tl = null; } };
}
module.exports = { reader, TRIP_RE };
