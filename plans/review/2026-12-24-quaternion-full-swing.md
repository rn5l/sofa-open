---
id: 2026-12-24-quaternion-full-swing
status: review
owner: antigravity
areas: [mobile, swing, tools]
touches:
  - packages/swing/lib/swing.dart
  - apps/mobile/lib/main.dart
  - apps/mobile/test/swing_test.dart
  - tools/replay_swing.dart
  - CHANGELOG.md
depends_on: []
---

# 3D-Quaternion-Schwungdetektor (Voll-Schwung) & Pendel-Richtung für Chip/Putt

## Ziel & Motivation
Aus den 14 echten 100-Hz-Rohspuren in `swingclub-training.json` zeigt sich, dass der bisherige 1D-Detektor (`v0.4.0`) beim vollen Schwung den Treffpunkt um `+20..+110 ms` (Median `+60 ms`) zu spät auslöst und durch die `12,6°`-Kalibrierungsachse plus skalare `w.y`-Integration direkt in den natürlichen Handgelenks-Release läuft (`7/14` am Clamp `-25°`, `5/14` bei `sideSpin = ±1,0`). Ein leichtgewichtiger 3D-Quaternion-Pfad für volle Schwünge erkennt den echten Schaft-Umkehrpunkt, misst Richtung & Schwungpfad über Weltkoordinaten-Ebenen robust gegen Handgelenks-Rollover und behält für **Chippen & Putten** die Pendel-Richtungserkennung (ohne Spin) bei.

## Scope / Nicht-Scope
- **Im Scope:**
  - `packages/swing/lib/swing.dart` (`v0.5.0`): Reiner Dart-Quaternion-Tracker, 3D-Minimum-Kontakttrigger (`shaftAngle`), 3×3-Kovarianz-Hauptachse (Jacobi-Eigenlösung) für Aushol- & Abschwung-Ebene beim vollen Schwung, Pendel-Richtungserkennung (ohne `sideSpin`) für `putt` und `chip`.
  - `apps/mobile/lib/main.dart`: Chip-Modus im Schwunglabor bei ausgewähltem Wedge (ohne Änderung am Cast-Protokoll).
  - `tools/replay_swing.dart`: Bundle-Support (`examples`) und Ausgabe von `deviationDeg`, `sideSpin`, `backMs`, `downMs`, `backswingDeg`.
  - Neue Unit-Tests in `apps/mobile/test/swing_test.dart`.
- **Nicht im Scope:**
  - Änderungen an `golf-core`, `apps/web` oder `contracts/cast-game-protocol.md`.
  - Änderung an `play_controller_page.dart` (nutzt `Detector` bereits mit `chip: _isChip` und `_isShortGame ? 0 : hit.sideSpin`).

## Schnittstellen & Protokoll
- Keine Änderungen an `contracts/cast-game-protocol.md` oder `contracts/swing-v*.schema.json`.
- `Detector.forReplay` erhält optional `bool chip = false` (voll abwärtskompatibel).
- `detectorVersion` steigt auf `'0.5.0'`.

## Arbeitsschritte
- [x] Rohspuren in `swingclub-training.json` analysieren und 3D-Modell in Python gegen alle 14 Schwünge validieren
- [x] `packages/swing/lib/swing.dart` um Quaternion-Tracking, `min(shaftAngle)`-Kontakttrigger, Ebenen-Richtung/-Spin und Chip/Putt-Pendelmodus erweitern
- [x] Chip-Toggle im Schwunglabor (`apps/mobile/lib/main.dart`) ergänzen (Cast-Club bleibt `'wedge'`)
- [x] `tools/replay_swing.dart` sowie Unit-Tests (`swing_test.dart`) aktualisieren
- [x] Pflicht-Gates & Replay gegen die 14 echten Rohspuren prüfen
- [x] `CHANGELOG.md` ergänzen, Plan nach `plans/review/` verschieben und committen

## Verifikation
- Automatisch:
  - [x] `dart analyze` in `packages/swing` (`No issues found!`)
  - [x] `cd apps/mobile && flutter analyze && flutter test` (`No issues found!`, `48/48`)
  - [x] Replay der 14 Rohspuren aus `swingclub-training.json` über `tools/replay_swing.dart`
- Manuell (vor Verschiebung von `review/` nach `done/`):
  - [ ] Echter Smartphone-/TV-Test im Schwunglabor (volle Schwünge, bewusste Slices/Draws, Chip & Putt)

## Übergabe-Notizen
- Replay-Vergleich auf allen 14 Rohspuren (`swingclub-training.json`):
  - Alle `14/14` Spuren treffen das echte `shaftAngle`-Minimum (`1,1°–8,5°`).
  - `100 %`-Schwünge (`8` Spuren): `deviationDeg` von `-18,1°..-25,0°` (`6/8` geclippt) auf **`-7,4°..+4,5°`** (`3/8` exakt `0,0°`); `sideSpin` von `-0,46..-1,00` (`3/8` geclippt) auf **`0,00` bis `-0,48`** (`5/8` exakt `0,00`).
  - `75 %`-Schwünge (`2` Spuren): `-5,6° / 0,00` und `-3,6° / 0,00`.
  - Hinweis für den Handy-Test: Die `50 %`-Schwünge (`#13, #19, #24`) zeigten konsistent `-11,7°..-12,6°` (weil `cal_axis` mit einer `100 %`-Ausholebene gelernt wurde) und `power: 0,92..1,00` (weil der echte 3D-Ausholwinkel `124°–137°` statt der 1D-Projektion `101°–115°` ist). Ggf. `fullSwingDeg` im Profil etwas anheben oder nach dem echten Test feinjustieren.
