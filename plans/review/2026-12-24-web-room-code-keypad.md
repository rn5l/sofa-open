---
status: review
owner: antigravity
created: 2026-12-24
touches:
  - apps/mobile/lib/room_code_dialog.dart
  - apps/mobile/lib/cast_transport_web.dart
  - apps/mobile/lib/play_controller_page.dart
  - apps/mobile/test/room_code_dialog_test.dart
---

# Web Room-Code Keypad (Prevent iOS "Shake to Undo")

## Problem
Nach manueller Eingabe des 4-stelligen Raumcodes im Web-Controller legt iOS Safari über das native HTML-`<input>` des Flutter-`TextField` eine Rückgängig-Historie an. Jeder schnelle Golfschwung löst dann das System-Popup „Eingabe widerrufen / Eingabe wiederholen“ (*Shake to Undo*) aus.

## Checklist
- [x] Reines Flutter-Ziffernfeld `room_code_dialog.dart` (ohne `TextField`/`EditableText`) erstellen
- [x] `cast_transport_web.dart` auf `showRoomCodeDialog` umstellen und `?room=XXXX` per `history.replaceState` synchronisieren
- [x] In `PlayControllerPage._startSensors()` nach der Sensor-Freigabe `FocusManager.instance.primaryFocus?.unfocus()` aufrufen
- [x] Widget-Tests (`apps/mobile/test/room_code_dialog_test.dart`) inkl. kleinem Viewport ergänzen
- [x] Alle Checks grün (`flutter analyze && flutter test`, `flutter build web --release --base-href /controller/`, `npm run test:golf`)
- [x] Changelog aktualisieren, committen, pushen und Live-Deployment prüfen
- [ ] Echttest auf iPhone Safari in neuem Tab (durch Nutzer)

## Übergabe-Notizen
- `room_code_dialog.dart` nutzt flexible `Expanded`-Ziffernfelder und `insetPadding: horizontal 20`, sodass selbst bei `320x568` und Schriftgröße `1.2×` kein Überlauf entsteht.
- `FocusManager.instance.primaryFocus?.unfocus()` läuft bewusst *nach* `requestMotionPermissionIfNeeded()`, um Safaris User-Gesture-Token zu erhalten.
- Bestehender Hinweis: Wenn zuvor in einem Tab ein Spielername editiert wurde, kann iOS Safari weiterhin einen Tab-Undo-Verlauf halten; ein frischer Tab oder QR-Beitritt vermeidet ihn vollständig.
