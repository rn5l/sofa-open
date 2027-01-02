# Cast Game Protocol (`urn:x-cast:us.ludewig.sofaopen.game`)

Verbindliche Spezifikation der Nachrichten zwischen Mobile Sender (`apps/mobile/lib/cast_game_bridge.dart`), Cast Receiver Host (`apps/web/public/golf-cast.js` / `apps/web/public/receiver.js`) und 3D-Spiel-Iframe (`apps/web/play.html` / `apps/web/src/main.ts`).

---

## 1. Transport & Architektur

- **Cast App ID:** Standard ist `235C7E4E` (`SofaOpen`, Live auf `https://sofaopen.ludewig.us/index.html`). In den Einstellungen stehen zusätzlich `8BF2C0C8` (`SwingClub`) und `FE776A46` (`SwingClubParents`) zur Auswahl.
- **Custom Namespace:** `urn:x-cast:us.ludewig.sofaopen.game` (der Receiver lauscht rückwärtskompatibel zusätzlich auf `urn:x-cast:com.swingclub.game` und antwortet jeweils auf dem empfangenen Namespace).
- **Nachrichtenfluss:**
  1. **Sender ↔ Receiver Host:** JSON-Payloads über den Google-Cast-Message-Channel.
  2. **Receiver Host ↔ 3D-Iframe (`./play.html?tv=1&...`):** Same-Origin `window.postMessage`.
     - Der Receiver Host puffert Nachrichten in `pendingQueue` und blendet während des Initial-Aufbaus einen Sofa-Open-Ladebildschirm ein (`opacity: 0` auf dem Iframe), bis das Iframe `{ source: 'swingclub-golf', type: 'ready' }` sendet (nach Preload der `.glb`-Bäume, Shader-Compile & Warm-up-Frames) und die initiale `start`/`reset`-Antwort vorliegt (Fallback-Timer 2 s). Neuere `state`-Updates in `pendingQueue` überschreiben ältere gepufferte `state`-Updates.
     - Das Iframe antwortet mit `{ source: 'swingclub-golf', engine: 'three', ... }`; der Receiver Host ergänzt `[mode]: revision` (bzw. `0` bei unaufgeforderten Broadcasts) und leitet an `senderId` zurück.

---

## 2. Modi & Befehle

### A) `golfGame` (Interaktiver Spielmodus — Mobile Controller)
Anfrage enthält `"golfGame": "<command>"` und `"revision": <non-negative safe int>`.

Erlaubte Befehle:
- `start` — Startet eine neue Runde (`hole`, `players`, `playerNames`, `tee`, `theme`, optional `roundLength`, `music`, `bench`, `res`, `shadows`, `fps`, `quality`, `aa`, `handicap`). Erzwingt ggf. Neuladen des Iframes bei geänderten Renderer-Optionen.
- `restore` lädt einen auf dem Handy pausierten Spielstand. Der Host übergibt ihn als `start` mit `checkpoint` an das Spiel. Ältere Hosts ignorieren diesen separaten Befehl.
- `resume` — Fordert aktuellen Zustand an (`snapshot` falls Iframe aktiv, sonst `idle`). Der Host leitet `activeRequest.senderId` laufender Anfragen (inkl. Timeout) auf die neue `senderId` um und quittiert `snapshot` mit der `revision` des `resume`-Aufrufs.
- `state` — Live-Update während des Zielens/Ausholens (Fire-and-forget; wird verworfen, solange ein `shot` aktiv ist).
- `shot` — Löst einen Schlag aus (`turnId`, `aimOffsetDeg`, `shot`).
- `selectHole` — Wechselt direkt zu `hole` (1–9).
- `nextHole` — Schaltet auf das nächste Loch weiter.
- `reset` — Setzt das aktuelle Loch zurück.
- `close` — Entfernt das Spiel-Iframe und meldet `closed`.
- `camera` — Wechselt Kameramodus (`cameraMode`: `'address' | 'green' | 'flyover'`, oder zyklisch ohne Feld).
- `greenGrid` — Schaltet Grün-Neigungsraster (`greenGrid`: boolean oder Toggle).
- `music` schaltet die Hintergrundmusik unabhängig von Effekten und Schlagsperre um. Keine Antwort.
- `scorecard` — Öffnet/schließt die TV-Scorekarte (`scorecard`: boolean oder Toggle).

### B) `golfPreview` (CLI-Smoketest — `tools/cast_golf_preview.py`)
Anfrage enthält `"golfPreview": "<command>"` und `"revision": <non-negative safe int>`.

Erlaubte Befehle: `reset`, `shot`, `close`.

### C) SensorLab Snapshot (`version: 1` — `apps/web/public/receiver.js`)
Unabhängig von `golfGame`/`golfPreview`:
- **Request:** `{ version: 1, revision, hint, livePower, shot: { club, power, deviationDeg, sideSpin } | null }` (im SensorLab ist `club` eine der 4 Kategorien `driver | iron | wedge | putter`).
- **Reply:** `{ ack: revision }`.

---

## 3. Request-Payload-Felder (`golfGame` / `golfPreview`)

| Feld | Typ | Beschreibung |
|---|---|---|
| `revision` | `number` | Pflichtfeld, `Number.isSafeInteger(revision) && revision >= 0` |
| `turnId` | `number` | Zug-Zähler für `state` und `shot` zur Verhinderung veralteter Pakete |
| `hole` | `number` | Ziel-Loch (1–9 Dortmund/Norderney, 1–18 Pebble Beach/Sylt/Morsum/Westerwinkel, 1–27 Castrop) bei `start`, `selectHole`, `reset` |
| `players` | `number` | Spielerzahl `1..8` |
| `course` | String | Optional bei `start` (sowie `golfPreview` `reset`), Standard `dortmund`. Werte: `dortmund` (9, Par 33), `castrop` (27, Par 107; `A1–C9`, Standardlänge 18), `pebble-beach` (18, Par 72), `sylt` (18, Par 73; `B1–B9`, `A1–A9`), `morsum` (18, Par 72), `norderney` (9, Par 36), `westerwinkel` (18, Par 72). Im Snapshot wird zusätzlich `courseId` mitgeliefert. Bei `restore` bestimmt der Spielstand den Platz. |
| `roundLength` | `3 / 6 / 9 / 18` | Bei `start` ab Startloch, zyklisch über das Platzende hinweg. Ohne Angabe bleibt die bisherige Platzfolge erhalten. |
| `music` | `boolean` | Hintergrundmusik bei `start`, `restore` oder `music` |
| `checkpoint` | `object` | Pflicht bei `restore`, Format unten |
| `playerNames` | `string[]` | Bis zu 8 Namen (je max. 18 Zeichen) bei `start` |
| `playerColors` | `string[]` | Optional bei `start`, je Spieler `#RRGGBB` in Namensreihenfolge |
| `playerHandicaps` | `number[]` | Optional bei `start`, ganzzahlig 0–54 je Spieler für Schlagweite und Netto-Stableford |
| `playerTees` | `('men' \| 'women')[]` | Optional bei `start`, Abschlag & Weitenprofil (`Gelb` / `Rot`) je Spieler (Fallback auf `tee`) |
| `tee` | `'men' \| 'women'` | Standard-Abschlag (`Gelb` / `Rot`), falls `playerTees` nicht gesetzt ist |
| `theme` | `'golden-hour' \| 'sunlit' \| 'nordic'` | Style Pack |
| `hud` | `'auto' \| 'clubhouse' \| 'sunlit' \| 'nordic'` | Legacy-Parameter; Desktop und TV verwenden das gemeinsame Sofa-Open-HUD. |
| `bench` | `boolean` | FPS-/Draw-Overlay (`?bench=1`) |
| `res` | `number` | Vertikales TV-Auflösungscap in px (Standard `1080` bei `medium`/`high`, `720` bei `low`/`tv`; min. `360`, max. `1080`) |
| `shadows` | `0 \| false \| '0' \| 'off' \| 'basic' \| 'vsm' \| 'soft'` | TV-Schattenmodus (Standard `'vsm'` bei `low`/`medium`, `'soft'` bei `high`) |
| `fps` | `30 \| 60` | TV-Framerate-Cap (Standard `60`, optional `30`) |
| `quality` | `'low' \| 'tv' \| 'medium' \| 'high'` | TV-Grafikpreset (Standard `'medium'`; `'low'`/`'tv'` nutzt `720p`, einfache Bäume und `vsm@1024`; `'medium'` nutzt `1080p`, aktive `.glb`-Bäume mit Lambert-Shading, statische Hintergrund-Silhouetten, gebackenes FBM-Terrain und `vsm@2048`; `'high'` aktiviert `1080p`-Desktop-Geometrie, AA, IBL, gebackenes Albedo + PBR-Maps und On-Demand-`soft@2048`-Schatten) |
| `aa` | `0 \| 1 \| boolean` | Optionales Überschreiben von WebGL-Antialiasing |
| `handicap` | `number` | Optionales Spieler-Handicap `0..54` |
| `clubId` | `string` | Schläger-ID (`driver`, `3w`, `4i`, `5i`, `6i`, `7i`, `8i`, `9i`, `pw`, `gw`, `sw`, `lw`, `chip`, `pt` bzw. `putter`) |
| `spinMode` | `'roll' \| 'normal' \| 'bite'` | Spin-Modus der Live-Schlagvorbereitung (`bite` wird bei Loft < 20° auf `normal` geklemmt; Putter stets `normal`) |
| `aimOffsetDeg` | `number` | Zielabweichung zur Fahne in Grad (Mobile klemmt auf `-60..+60`) |
| `liveBackswing` | `number \| null` | Live-Ausholfortschritt `0..1` (oder `null` zum Beenden der Vorschau) |
| `liveFaceDeg` | `number` | Live-Richtungsabweichung in Grad (`-25..+25`; Avatar klemmt auf `-18..+18`) |
| `liveSideSpin` | `number` | Optionale normierte Seitenspin-Vorschau `-1..1` |
| `practiceSwing` | `'active' \| 'result'` | Probeschwung; bei `result` enthalten Live-Felder die gemessene Endwertung. Nur Vorschau, kein Ballflug oder Schlagzähler. |
| `hint` | `string` | Status-Banner-Text auf dem TV |
| `cameraMode` | `'address' \| 'green' \| 'flyover'` | Ziel-Kameraperspektive |
| `greenGrid` | `boolean` | Sichtbarkeit des Grün-Grids |
| `scorecard` | `boolean` | Sichtbarkeit des TV-Scorecard-Dialogs |
| `shot` | `object` | `{ club: string, power: number, deviationDeg: number, sideSpin: number, spinMode?: "roll" \| "normal" \| "bite" }` (optionaler Spin-Modus des konkreten Schlags hat Vorrang vor Live-Setup; Putter/Loft-Einschränkungen gelten) |

---

## 4. Antwort-Typen & Telemetrie

### Pausieren und TV-Wechsel

Bei einem stabilen Stand enthalten Antworten auf `start`, `restore`, `resume`, Lochwechsel sowie `turn`, `complete` und `holeComplete` einen `checkpoint`. Live-Vorschauen übertragen ihn nicht. Das Handy speichert beim Pausieren erst lokal und trennt danach die Sitzung. Während des Ballflugs bleibt die Pause gesperrt.

- Version 1 enthält `{version: 1, course, hole, tee, wind, speed, players, balls}`. `course` ist die Kurs-ID, `hole` beginnt bei 1, Windwinkel in Radiant und Geschwindigkeit in m/s.
- Bei gewählter Rundenlänge kommen `roundStart` (Platzloch), `roundLength` und `roundHole` (Position ab 1) gemeinsam hinzu. Scores folgen der Spielfolge. Ältere Spielstände ohne diese Felder bleiben gültig.
- `players[]` enthält Name, Farbe, Handicap, optional den Abschlag `tee` (`'men' | 'women'`) und Scorekarte als `{name, color, handicap, tee?, scores}`. `balls[]` enthält in derselben Reihenfolge `{x, y, z, surface, strokes, holed}`.
- Der Receiver prüft Kurs, Werte und Längen vor dem Laden. Bei gleicher Distanz spielt zuerst, wer am Loch weniger Schläge hat. Bei erneutem Gleichstand gilt die Reihenfolge der Spieler. Das Ziel wird auf die Fahne zurückgesetzt. Der Receiver vergibt seine eigene `turnId`. Der Controller wartet auf die bestätigte Antwort.
- Beim Start wartet der Controller bis zu 60 Sekunden auf die Szene. Danach fordert er einmal per `resume` einen Snapshot an (15 Sekunden). Er wiederholt keinen Startbefehl.

### Antwort-Typen (`type`)
- `loading` bestätigt den Empfang von `start` oder `restore` mit gleicher Revision. Die Schlagsperre bleibt bestehen.
- `invalidSave` meldet einen inkompatiblen Spielstand. Die lokale Kopie bleibt erhalten.
- `idle` — Kein Spiel-Iframe aktiv (Antwort auf `resume`).
- `closed` — Spiel-Iframe geschlossen (Antwort auf `close`).
- `started` — Schlag entgegengenommen und gestartet (Zwischenantwort auf `shot`).
- `complete` — Schlag beendet, Ball liegt; enthält `frames`, `milliseconds`, optional `scoreLabel` / `hazard` + vollständige Telemetrie.
- `reset` — Loch zurückgesetzt + Telemetrie.
- `snapshot` — Vollständiger Zustand nach `resume` + Telemetrie.
- `state` — Antwort auf `start`, `selectHole`, `nextHole`, `camera`, `greenGrid`, `scorecard`, `state`.
- `turn` — Unaufgeforderter Broadcast (`revision: 0`) nach verzögertem Spielerwechsel / Strafschlag-Reset.
- `holeComplete` — Unaufgeforderter Broadcast (`revision: 0`), wenn alle Spieler das Loch beendet haben (`scoreLabel` + Telemetrie).
- `busy` — Schlag abgelehnt (`shotInProgress`, `holedOut` oder `turnId`-Mismatch).
- `invalid` — Ungültige `shot`-Payload.
- `timeout` — Receiver-Host-Timeout (28 s nach `shot` ohne `complete`).

### Telemetrie-Felder (von `getTelemetry()` in `apps/web/src/main.ts`)
- **Loch & Platz:** `hole` (Platzloch), `courseHoleCount` (Platzgröße), `roundStart`, `roundHole`, `holeCount` (Rundenlänge), `courseName`, `holeName`, `par`, `tee`
- **Ball & Zug:** `lie`, `distance` (m zur Fahne), `turnId`, `readyForShot`, `inFlight`, `strokes`, `holed`, `holeComplete`, `roundComplete`
- **Zielen & Marker:** `aimOffsetDeg`, `carryPower`, `totalPower`, `carryDistance`, `totalDistance`, `elevationDelta` (m), `windRelativeDeg`, `windSpeed`, `windDeg`
- Aus `lie` ergibt sich das Schwunglimit (Rough 75 %, Bunker 50 %, sonst 100 %). `power` bleibt der gemessene Wert auf der vollen Skala. Die Zielmarken beziehen sich auf dieselbe Skala, `effectiveMaxM` enthält den Lageabschlag bereits. Driver nur bei `tee` und null Schlägen, kein Holz im Bunker.
- **Schläger & Setup:** `clubId`, `clubName`, `effectiveMaxM`, `spinMode`, `handicap`
- **Zusatzwertung:** `stableford` summiert je beendetem Loch max(0, 2 + Par + Vorgabeschläge − Schläge). Pro vollen 18 HCP gibt es einen Schlag pro Loch, einen weiteren bei Stroke Index ≤ Rest. Golfrange Dortmund nutzt beim ersten Durchgang ungerade Indizes und beim zweiten jeweils den folgenden geraden Index. Keine Slope-Anpassung. Stroke Play bleibt Hauptwertung.
- **Multiplayer:** `playerIdx`, `playerCount`, `playerName`, `playerColor`, `playerRelPar`, `players[]` (`{ name, color, handicap, stableford, holeStrokes, holed, totalStrokes, scores, relPar }`)
- **UI & Renderer:** `cameraMode`, `greenGrid`, `scorecardOpen`, `bufW`, `bufH`, `cssW`, `cssH`, `dpr`, `quality`, `antialias`, `shadows`, `shadowMode`, `shadowRes`, `fpsCap`

---

## 5. Synchronisations- & Sicherheitsregeln

1. **Zug-Schutz (`turnId`):** `main.ts` erhöht `turnId` in `prepareNextTurn()`. Eingehende `state`- oder `shot`-Nachrichten mit abweichendem `turnId` werden verworfen bzw. mit `busy` beantwortet.
2. **Monotone Zug- & Revisionsprüfung im Sender:** `CastGameBridge` verwirft jede Nachricht mit kleinerem `turnId` als dem aktuellen Zug (inkl. `turn`, `state`, `complete`, `holeComplete` — auch mit `revision: 0` und nach Reconnect/`snapshot`). Bei `start`/`resume` ist ein expliziter Zug-Reset erlaubt; bei `nextHole`/`selectHole`/`reset` wird die Sperre erst durch einen neuen `turnId` (`> _syncFromTurnId`) gelöst. Innerhalb desselben Zugs werden ältere `state`-Antworten (`rev < _lastAppliedStateRev` oder `rev < _latestSentStateRev`) verworfen.
3. **Doppelschlag-Sperre:** `CastGameBridge` erlaubt `sendShot()` nur bei `canShoot === true` (`connected && gameActive && readyForShot && !syncing && !shotInFlight && !holeComplete && !scorecardOpen && !holed`) und prüft bei `complete` auf passende `_shotRevision`.
4. **Throttling & Recovery:** Live-`state`-Updates werden clientseitig auf 40 ms gedrosselt (mit Trailing-Flush). Bleibt eine Antwort aus, greifen im Mobile-Bridge-Layer Timeouts (15 s Sync-Timeout, 28 s Shot-Safety-Timer → automatisches `resumeGame()`).
