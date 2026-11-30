# Datenaufbau

## Firestore (Projekt `reiseplaner-accd8`)
```
trips/<trip-id>                    Stammdaten der Reise (siehe unten) + json: "<String>"
trips/<trip-id>/photos/<code>      { c: "<Ausflugscode>", d: "data:image/jpeg;base64,..." }
trips/<trip-id>/picks|planitems|lists|tasks|drinkfavs|backups   gemeinsame Einträge der Reisenden
trips/<trip-id>/plandays/meta     { dinner:{…}, cabin, planV2:true }  (alte Tagesdokumente d1…d15 und das Feld fx werden nicht mehr genutzt)
trips/<trip-id>/stays/<id>         { n, addr, lat, lon, d1 (Anreisetag), d2 (Abreisetag), ci, co, ref, note } – Unterkunft (nicht bei Kreuzfahrt)
trips/<trip-id>/travel/out|back    { mode: plane|train|car|bus, segs:[{f,t:{n,c,lat,lon,tz}, dd,dt,ad,at (Ortszeit), no, al, seat:{<uid>:"23A"} (Sitzplatz je Mitreisendem), km, min}], ref, note }
trips/<trip-id>/members/<uid>      { n: Name, l: Buchstabe, c: Farbnummer, ts } – Mitreisende, legt sich bei der ersten Anmeldung selbst an
trips/<trip-id>/users/<uid>/lists|tasks   private Listen/Aufgaben (Regel: nur die Person selbst)
  Liste: {name, ord, priv?, owner?, cq? (Frage beim Check, Standard „Erledigt?“), chk? {at, by, n, ok, miss, back?} (letzter Check)}
  Aufgabe: {…, done, doneAt?, doneBy? (Zeitpunkt/Person beim Abhaken – App und Konnektor)}
ships/<ship-id>                    { name, short, deckNote, json: "<Deckplan>", drinks: "<Getränkekarte>" }
config/kientwuerfe                 { list:[{k, id, title, kind, start, end, by, at}] } – Verzeichnis der Reise-Entwürfe von Claude
config/kientwurf_<trip-id>         { id, title, kind, start, end, days, by, at, json: "<geprüfte Import-Datei>", size, warn:[…], ttl }
```
Große/verschachtelte Teile liegen als **JSON-String** in einem Feld (`json`), weil Firestore
keine Arrays in Arrays erlaubt und ein Dokument höchstens 1 MB groß sein darf (Fotos deshalb einzeln).

Die App leitet alle Datenbank-Zugriffe automatisch auf `trips/<geöffnete Reise>/…` um
(`FBX.db.collection(name)` in `app.js`). Einträge beziehen sich auf Tag-Nummern,
Ausflugscodes und die **Reihenfolge** der Orte je Station – beim Ändern einer laufenden
Reise deshalb nichts umsortieren.

## Stammdaten `trips/<id>`
| Feld | Bedeutung |
|---|---|
| `title` | z. B. „Mittelmeer-Kreuzfahrt“ (Kopfzeile, Anmeldefenster) |
| `region` | z. B. „Mittelmeer“ („Danach 14 Nächte Mittelmeer“) |
| `kind` | `kreuzfahrt` · `staedtereise` · `roadtrip` (bisher nur `kreuzfahrt` umgesetzt) |
| `start`, `end` | `YYYY-MM-DD` |
| `people` | optional, nur Rückfall ohne Firebase. Die echten Mitreisenden kommen aus `members` (jede Anmeldung mit freigegebenem Konto). Name/Buchstabe änderbar unter Einstellungen → Konto. |
| `ship` | ID in `ships/…` oder `null` (ohne Schiff wird „An Bord“ ausgeblendet) |
| `tz` | Standard-Zeitzone der Reise in Stunden zu UTC (z. B. -4) |
| `operator` | Name des Veranstalters/der Reederei, z. B. für „…-Ausflug“ (Standard: „Veranstalter“) |
| `flight` | `true`: vor der Reise fliegt ein Flugzeug im Kopf statt des Schiffs |
| `look` | Farbwelt: `meer` (Standard bei Kreuzfahrt) · `stadt` · `roadtrip` · `natur` · `winter` |
| `arrival` | Symbol vor der Reise: `plane` (Standard) · `car` · `train` · `bus` · `none` |
| `vehicle` | Symbol während der Reise: `ship` (Standard bei Kreuzfahrt) · `car` · `camper` · `train` · `bus` · `suitcase` |
| `seasons` | Feiertags-Designs an/aus, z. B. `{advent:true, xmas:true, nye:false}` (Standard: alle an) |
| `special` | Besondere Tage: `[{date:"2026-12-30", title:"Alles Gute, …! 🎂", style:"party"\|"herz"\|"torte"}]` |
| `arrival`, `vehicle` | auch vom Assistenten gesetzt; `vehicle` leer = automatisch nach `kind` |

Diese Felder werden **nicht in der App** eingestellt, sondern direkt in der Reise
(Import-Datei oder Firebase-Konsole → `trips/<id>` → Feld hinzufügen). So mit dem Nutzer vereinbart.
Initialen auf Schiff/Fahrzeug kommen automatisch aus den Buchstaben der Mitreisenden.

## `json` der Reise
```
{ ports: [ … Stationen … ], maps: { … }, src: { … },
  kul:  { L: {Land: {g,p,k,e}}, P: {Station: [...]}, maskRe: "<Regex für Quiz>" },
  quiz: [ [kategorie, frage, richtig, [falsch1,falsch2,falsch3], erklärung], … ],
  info: { Länder-Stichwort: {cur, k, tz, plug, em} },
  notes: [ "Hinweis vor der Buchung", … ] }
```
### Station (`ports[i]`)
`sid` (feste Kennung, sonst „s<Tag>“), `emb` (nur Kreuzfahrt, Tag 1: `{ci1,ci2,ab,dep,pier}`, letzter Tag: `{arr,w1,w2,bag,grp}`), `day, date, kind (start|port|sea|end), name, land, times ("08:00–18:00"), tz, lat, lon,
walk, price, ort, verdikt, rec, recCodes, cur (ISO-Währung, sonst aus land), curNote, tips[], tr[], pois[], ex[], map, ox, oy, …` (früher auch `fact[]`/`data.src` – entfallen, werden ignoriert)
- `pois[]`: Tipps vor Ort `{id, n, t (Typ), lat, lon, km, w (zu Fuß), d (Text), g (Anfahrt), ex?}` – `id` fest
  (sonst „t<Tag>_<Index>“); Einträge im Tagesplan verweisen über `ti` darauf (`i` = Position, wird daraus neu bestimmt).
- `ox, oy, ompp` (Kartenposition): nur bei handgemachter Karte (`maps.ov`) gespeichert; fehlt `maps.ov`, erzeugt
  `mapgen.js` beim Laden Karte und Positionen aus `world.json` (Natural Earth 1:50m).
  - `t` = `sight` · `beach` · `nature` · `factory` · `town` (Symbol auf der Karte 🏛 🏖 🌴 🏭 🏘; Unbekanntes gilt als `sight`)
- `route` (optional, im `json`): Verlauf der Strecke auf der Karte, in Erdkoordinaten – für Schiff, Auto, Zug gleich:
  ```
  route: { legs: [ { a: 1, b: 2, c: [[lat,lon],[lat,lon],[lat,lon], …] },   // Bögen (Bézier, je 3 Punkte) – z. B. Seeweg
                   { a: 2, b: 3, p: [[lat,lon], …] } ],                       // Linie über Zwischenpunkte – z. B. Straße
           sea: { "4": [lat,lon] } }                                          // Lage der Seetage (optional)
  ```
  Roadtrip/Auto: `legs[]` bekommen zusätzlich `km`, `min`, `k` (Koordinaten-Schlüssel) – automatisch über OSRM berechnet.
  Fehlende Abschnitte verbindet die App selbst: bei Kreuzfahrt/Schiff mit sanftem Bogen (Seetage gleichmäßig darauf),
  sonst (Roadtrip, Städtereise) mit gerader Linie. Für Straßenverlauf `p` z. B. aus einem Routenplaner übernehmen.

### Karte (für jede Reise gleich)
- ★ **Unsere Orte**: alle Einträge im Tagesplan mit Ort (eigene, aus Google Maps, aus Tipps) – über die ganze Reise sichtbar.
- **Tipps** (`pois`): gefüllter Kreis mit Symbol, ab Hafen-Zoom. **Umgebung** (OpenStreetMap): weißer Kreis, ganz nah.
- Gemeinsamer Filter im 📍-Knopf. Die Karte wechselt beim Verschieben/Zoomen nicht den Tag.
- `ex[]`: Ausflüge `{c (Code), n, p (Preis p. P.), dur, lv, prog, note, rec, sold}`
- `kul`: Land & Leute (Geschichte, Politik, Kultur, Essen) – Schlüssel = `land` der Station
- Fotos der Ausflüge: `trips/<id>/photos/<Code>`

## Import-Datei `<id>.trip.json` (nie ins Repository!)
Vollständige Feldbeschreibung: **docs/IMPORT-FORMAT.md** (maßgeblich), Prüfung: `tripcheck.js`.
```
{ format: "reiseplaner-trip-1", id: "<trip-id>",
  trip: { …Stammdaten… }, data: { ports, maps, src, kul, quiz, info, notes },
  photos: { "<Code>": "data:image/…" },
  ship: { id, name, short, deckNote, data: <Deckplan>, drinks: <Getränkekarte> } | null }
```
Welche Reise ein Gerät zeigt, merkt es sich selbst (`rp-trip`). Beim ersten Start (oder wenn die gemerkte Reise fehlt)
zeigt der Lader alle Reisen zur Auswahl (`showPick`); gibt es nur eine, öffnet sie direkt, gibt es keine, fragt er nach
der Import-Datei. Eine gemeinsame „aktive Reise“ gibt es nicht mehr (früher `config/app.activeTrip`, wird ignoriert und
kann in der Konsole gelöscht werden). Import sonst unter Einstellungen → 🧳 Reisen.

## Zugang
Wer rein darf, steht **nur** in den Firestore-Regeln (`allowed()`, E-Mail-Liste in der Konsole).
So ist es mit dem Nutzer vereinbart: neue Personen trägt er selbst in der Firebase-Konsole ein.
Neue Person = E-Mail in die Regeln aufnehmen → Person meldet sich an → erscheint automatisch als Mitreisende.

## Quiz
`trips/<id>/plandays/quiz_<uid>`: `{ uid, name, l, pts, n, ok, best, cat:{l|g|s|r:{n,ok}}, daily:{ "YYYY-MM-DD": {ok, t (ms), done} } }`.
`trips/<id>/plandays/duel_<Datum>`: `{ qs:[{k,c,t,q,z,a,o,x}], date, ts }` – die 5 Duell-Fragen des Tages, beim ersten Spielen festgehalten (für alle gleich, auch wenn sich die Reisedaten ändern).
Fragen-Kennungen `k` kommen aus dem Inhalt (eigene Fragen: Frage + Antwort, Land & Leute: Land + Thema + Satz), nicht aus der Position.
- Rangliste, Live-Hinweise (überholt/Gleichstand), Abzeichen werden daraus in der App berechnet.
- Tages-Duell: 5 Fragen je Tag, für alle gleich (Zufall aus Reise-ID + Datum, `qzDailyQs`). Ein Versuch pro Tag.
  Tagessieg zählt, wenn mindestens 2 gespielt haben (heute erst, wenn alle Mitreisenden fertig sind); Gleichstand → schnellere Zeit.

## Reise-Mappe (Dateien)
- Dateien in **Firebase Storage** (Bucket `reiseplaner-accd8.firebasestorage.app`, Region europe-west3), Regeln in `storage.rules`:
  `trips/<id>/files/<fileId>-<name>` (gemeinsam), `trips/<id>/users/<uid>/files/…` (privat), max. 25 MB.
- Einträge in Firestore: `trips/<id>/files/<fileId>` bzw. `trips/<id>/users/<uid>/files/<fileId>`:
  `{ title, cat (plan|ticket|hotel|flight|doc|misc), days:[Tag-Nummern], tv?:["out"|"back"] (An-/Abreise), path, name, type, size, thumb (kleines Vorschaubild als data-URL), ts, by, priv?, owner? }`
- Große Bilder (> 1,2 MB) werden vor dem Hochladen auf 2400 px verkleinert (JPEG).
- Offline: Dateien mit Tag-Zuordnung landen automatisch im Cache Storage `rp-files` (bleibt bei App-Updates erhalten, `sw.js` `FILES`); Bilder öffnen im eigenen Betrachter, andere Dateien im Programm des Handys.
- Test ohne Firebase: `window.__TEST_STORAGE = {put(path,blob,meta,prog), url(path), del(path)}` setzen.
- Kosten: Blaze-Tarif (Budget-Warnung 1 €), Storage in der EU kostet Cent-Beträge.
- **CORS** am Bucket ist nötig, damit die App Dateien selbst laden/offline speichern kann (`storage-cors.json`).
  Einmalig in der Google Cloud Shell: `gcloud storage buckets update gs://reiseplaner-accd8.firebasestorage.app --cors-file=storage-cors.json`
- PDFs zeigt die App selbst an (pdf.js 3.11.174 von cdnjs, vom Service Worker zwischengespeichert).

## Offline & Synchronisation
- **Start ohne Warten:** Der Service Worker liefert index.html/app.js/firebase-config.js sofort aus dem Speicher
  und lädt im Hintergrund nach (geändert → Hinweis „Neue App-Version geladen · Neu laden“).
  Der Lader startet aus der Reise-Kopie in IndexedDB `rp-cache` (wenn `rp-uid` + Reise bekannt) und holt die Reise
  danach im Hintergrund vom Server (geändert → „Reisedaten wurden aktualisiert · Neu laden“).
- **Firestore-Persistenz** hält alle Daten offline; Schreibvorgänge werden automatisch übertragen.
- **Konflikte:** „wer zuletzt speichert, gewinnt“ – aber **feldgenau**: `fsWrite()` schreibt nur geänderte Felder
  per `update` (gelöschte Felder per `FieldValue.delete()`); ist das Dokument inzwischen gelöscht, gilt das Löschen (kein Rumpf).
  Ohne bekannten Stand (neues Dokument) wird es vollständig angelegt. Nach einem Neustart mit wartenden Änderungen dient
  der lokale Stand als Grundlage (`syncTake`). Wechselt ein Dokument zwischen gemeinsam und privat (Aufgabe in private Liste),
  wird das alte gelöscht und das neue vollständig angelegt (`putDoc`).
  Eintrag bearbeiten behält Kennung und alle nicht vom Formular verwalteten Felder (`EDIT_KEYS`); das offene Fenster sucht
  den Eintrag beim Speichern über die Kennung.
  Ausflugswahl und Abendessen: zuletzt bekannter Serverstand im Gerät (`rp-<trip>-picks-base`, `rp-<trip>-dinner-base`),
  damit nach einem Start ohne Netz nur Geändertes gesendet wird; ohne gemerkten Stand wird bis zum ersten Abgleich nichts gesendet.
  Reisedaten (`trips/<id>.json`) ohne Netz: `tripSaveOff` merkt nur den Unterschied (`tpDiff`: Felder je Tag, Ausflüge je `c`,
  Tipps je `id`; andere Tageszahl → Tage als Ganzes) in `rp-<trip>-tripq`; beim Start auf die Anzeige gelegt, mit Netz per
  Transaktion auf den dann aktuellen Server-Stand (`tpFlush`).
  Orte innerhalb eines Eintrags: Feld `orte: [{id, n, lat?, lon?, gurl?, a?, note?, ok?, ti?}]` im selben Dokument (ohne Uhrzeit, `ok` = gemeinsam abgehakt).
  Tagesplan: jeder Eintrag eigenes Dokument `planitems/<id>` `{d, o, om, …}` (`o` = Reihenfolge, `om` = Ortsangaben des Eintrags `it.o`;
  `piDoc`/`piItem`) (Übernahme aus alten `plandays/dN` einmalig,
  Flag `plandays/meta.planV2`). Offline vor dem ersten Abgleich gemachte Planänderungen werden über den gespeicherten
  Stand `rp-<trip>-planbase` erkannt und hochgeladen. Abendessen feldgenau (skip per arrayUnion/arrayRemove, ov je Tag).
- **Uploads:** Warteschlange in IndexedDB `rp-up`; Datei ist sofort lokal nutzbar (`pending:1`), Upload im Hintergrund.
- **Sync-Anzeige:** Symbol im Kopf nur bei „wird übertragen“/„offline“ (`#syncb`), sonst Status unten im Menü.
- Stationen bearbeiten (`dayRemap`): Unterkünfte behalten ihre verbliebenen Nächte (`stayRemap`), das KI-Protokoll wird
  mitnummeriert (`kiLogRemap`; Einträge zu gelöschten Tagen: `gone`). Der Editor bestimmt die Zeitzone geänderter Stationen neu.
- Sicherungen im gemeinsamen Bereich `backups` enthalten keine privaten Listen (`backupObj(true)`); beim Zurückspielen werden
  fremde private Listen nie angelegt, eigene nur angefasst, wenn die Sicherung sie enthält.
- Tests ohne Firebase: `tests/run.js` „abgleich: …“ mit Aufzeichner statt Firestore (welche Schreibvorgänge gesendet würden).

## Orte suchen / aus Google Maps teilen
- Ortssuche im Eintrag-Fenster: Photon (`photon.komoot.io`, OpenStreetMap, kostenlos, kein Schlüssel), nach Nähe zur Station.
- Teilen aus Google Maps (Android, installierte App): `share_target` im Manifest → `./?share&title&text&url`.
  `parseShare()` liest Name/Adresse/Link; Koordinaten aus langen Links (`@lat,lon`), Kurzlinks über die Cloud Function `mapLink`
  (`docs/CLOUD-FUNCTION.md`); erst wenn die nichts liefert, Photon-Suche nach dem Namen. Offline geteilte Einträge
  (`gurl` ohne `lat`) bekommen ihren Pin automatisch, sobald Netz da ist (`gResolveAll()`).
- Plan-Eintrag mit Ort: `{lat, lon, addr?, gurl?}` → Pin auf der Karte; „Google Maps ›“ nutzt `gurl`.
- Bewusst **keine** Google-Places-API (Kosten, Nutzungsbedingungen: keine Speicherung/fremde Karte).

## Persönliche Daten je Google-Konto
`config/user_<uid>`: `{ home:{n,a,lat,lon,tz} (Zuhause, Einstellungen → Konto), spider:{g:"<Spielstand als Text, ohne Rückgängig-Verlauf>",ts}, spst:{s:"<Statistik als Text>",ts} }`.

**Änderungen durch den Claude-Konnektor** (Stufe 2a, `functions/mcp/write.js`):
- Geänderte oder angelegte Einträge und Aufgaben tragen `ki:{uid, at, neu:1|0}` (`neu` = von Claude angelegt). Die App zeigt 🤖.
  Wird der Eintrag in der App neu gespeichert, fällt `ki` weg.
- Protokoll `trips/<id>/kilog/<id>`: `{uid, at, tool, col: planitems|tasks|picks|dinner, doc, before, after, txt, undone}`.
- Rückgängig in der App (`kiUndo`, Einstellungen → Konto → Änderungen durch KI). Schreibt über die normalen Speicherwege
  und setzt `undone:true`.

**Welche Reise der Konnektor nimmt:** Angabe `reise`, sonst laufende → nächste → zuletzt vergangene (docs/MCP.md, „Welche Reise?“).

**„Über den Ort“/„Tipps vor Ort“ vom Konnektor:** Tag `kiInfo:{uid,at}` (🤖 bei „Über den Ort“), Tipps `ki`; Protokoll col `portinfo` bzw. `poi` (doc `<Tag>:<id>`).
**Getränkekarte vom Konnektor:** `ships/<id>.drinks` (JSON) – Getränke können `ki` tragen; `paket {name, preis}` und je Getränk `pp` (Paketpreis) steuern Legende und Schild (kein fester Paketname im Code; Protokoll doc `§paket`); `drinksUpdated` (Zeitstempel) für den Hinweis „Neu laden“; Protokoll col `drink`.
Die Reise-Kopie auf dem Gerät (IndexedDB) trägt `shipStamp` (drinksUpdated + Längen von Deckplan/Karte); weicht das Schiff davon ab,
lädt der Lader neu, auch wenn sich das Reise-Dokument nicht geändert hat.
**Orte je Ausflug:** `ports[Tag].ex[].orte = [{n, lat, lon}]` (App: „📍 Orte ›“, Konnektor: Suche nahe dem Hafen).
**Ausflüge vom Konnektor:** `ports[Tag].ex[]` kann `ki:{uid, at, neu}` tragen (🤖); Protokoll `kilog` mit col `ex`, doc `<Tag>:<Code>`.
**Ausflugsfotos aus der App:** wie beim Import `trips/<id>/photos/<Code>` `{c, d:"data:image/jpeg;base64,…"}` (≤ 700 kB). Die App hört live auf `photos` (Fotos des anderen Handys); offline wird nicht auf die Bestätigung gewartet.

**Reise-Entwürfe von Claude** (Stufe 2b, `functions/mcp/draft.js`): nur nach bestandener Prüfung (`tripcheck.js`), ohne Fotos, nur dokumentierte `trip`-Felder, `kul.maskRe` ≤ 300 Zeichen, Entwurf eines anderen Mitreisenden nicht ersetzbar,
höchstens 900 kB, höchstens 3, nach 30 Tagen weg (`ttl` kann zusätzlich als Firestore-TTL-Feld eingerichtet werden).
„Übernehmen“ in der App: `__checkTrip` → `__importTrip(o, true)` (bricht ab, wenn die Reise schon existiert; vorhandenes Schiff
bleibt) → Entwurf löschen (`__kiDrafts.drop`). Keine Regeländerung nötig (`config/*`).
Neuerer Stand (`ts`) gewinnt; auf dem Gerät zusätzlich `rp-home`, `rp-spider`, `rp-spider-stats` (+ `-ts`).
Quiz-Duell: `plandays/quiz_<uid>.daily.<Datum> = {ok, t, done, res:[1|0 je Frage], ans:[gewählte Antwort je Frage]}`.
