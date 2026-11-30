/* Ortssuche für den Konnektor (Einträge, Orte von Ausflügen): erst Photon (wie die App), bei Fehler Nominatim.
 * Beide: OpenStreetMap-Daten, kostenlos, ohne Schlüssel. Nominatim höchstens 1 Anfrage pro Sekunde (Nutzungsregeln).
 * Fehler werden protokolliert (Statuscode/Grund, ohne Suchtext), damit sie im Function-Log sichtbar sind.
 * fetch und log werden übergeben, damit sich alles ohne Netz testen lässt (functions/test/mcp.test.js). */
'use strict';
const UA = 'Reiseplaner-Konnektor/1.0 (private Reise-App; https://github.com/SnacTec/reiseplaner)';

function makeGeo({ fetch, log = () => {}, now = Date.now, sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
  let lastNom = 0;
  // box: Umkreis in km um near (Suche darauf begrenzt), sonst nur bevorzugt
  const bb = (near, km) => { const dLat = km / 111, dLon = km / (111 * Math.max(0.2, Math.cos(near.lat * Math.PI / 180))); return [near.lon - dLon, near.lat - dLat, near.lon + dLon, near.lat + dLat]; };
  async function photon(q, near, box) {
    const u = 'https://photon.komoot.io/api/?' + new URLSearchParams({ q, limit: '5', lang: 'de', ...(near ? { lat: String(near.lat), lon: String(near.lon), location_bias_scale: '0.5' } : {}), ...(near && box ? { bbox: bb(near, box).map(x => x.toFixed(4)).join(',') } : {}) });
    const r = await fetch(u, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error('Photon ' + r.status);
    const j = await r.json();
    return (j.features || []).map(f => { const p = f.properties || {}, [lon, lat] = (f.geometry && f.geometry.coordinates) || [], street = [p.street, p.housenumber].filter(Boolean).join(' ');
      return { name: p.name || street || p.city || q, addr: [p.name && street ? street : '', p.postcode && p.city ? p.postcode + ' ' + p.city : (p.city || p.town || p.village || ''), p.country].filter(Boolean).join(', '), lat: +lat, lon: +lon }; })
      .filter(x => isFinite(x.lat) && isFinite(x.lon));
  }
  async function nominatim(q, near, box) {
    const wait = lastNom + 1100 - now(); if (wait > 0) await sleep(wait); lastNom = now();
    const b = near && box ? bb(near, box) : null;
    const vb = b ? { viewbox: [b[0], b[3], b[2], b[1]].map(x => x.toFixed(4)).join(','), bounded: '1' } : near ? { viewbox: [near.lon - 1.5, near.lat + 1.5, near.lon + 1.5, near.lat - 1.5].join(','), bounded: '0' } : {};
    const u = 'https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q, format: 'jsonv2', limit: '5', 'accept-language': 'de', ...vb });
    const r = await fetch(u, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(7000) });
    if (!r.ok) throw new Error('Nominatim ' + r.status);
    const j = await r.json();
    return (Array.isArray(j) ? j : []).map(x => ({ name: x.name || String(x.display_name || q).split(',')[0], addr: String(x.display_name || '').split(',').slice(1, 4).map(s => s.trim()).join(', '), lat: +x.lat, lon: +x.lon }))
      .filter(x => isFinite(x.lat) && isFinite(x.lon));
  }
  // Fehler (nicht: leeres Ergebnis) einmal nach kurzer Pause wiederholen
  const retry = async (name, fn) => { try { return await fn(); } catch (e) { log('ortssuche', String(e && (e.name === 'TimeoutError' ? name + ' Zeitüberschreitung' : e.message)).slice(0, 80) + ' – neuer Versuch'); await sleep(700); return fn(); } };
  // liefert Treffer (evtl. leer); wirft nur, wenn beide Dienste nicht erreichbar sind. opt.box: Umkreis in km (begrenzt die Suche)
  return async function geo(q, near, opt) {
    const box = opt && opt.box;
    try { const r = await retry('Photon', () => photon(q, near, box)); if (r.length) return r; }
    catch (e) { log('ortssuche', String(e && (e.name === 'TimeoutError' ? 'Photon Zeitüberschreitung' : e.message)).slice(0, 80)); }
    try { return await retry('Nominatim', () => nominatim(q, near, box)); }
    catch (e) { log('ortssuche', String(e && (e.name === 'TimeoutError' ? 'Nominatim Zeitüberschreitung' : e.message)).slice(0, 80)); throw new Error('Ortssuche nicht erreichbar'); }
  };
}
module.exports = { makeGeo, UA };
