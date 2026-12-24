---
status: review
owner: antigravity
created: 2026-12-24
touches:
  - apps/mobile/lib/motion.dart
  - apps/mobile/lib/motion_codec.dart
  - apps/mobile/lib/motion_io.dart
  - apps/mobile/lib/motion_web.dart
  - apps/mobile/lib/motion_permission.dart
  - apps/mobile/lib/motion_permission_status.dart
  - apps/mobile/lib/motion_permission_stub.dart
  - apps/mobile/lib/motion_permission_web.dart
  - apps/mobile/lib/play_controller_page.dart
  - apps/mobile/lib/main.dart
  - apps/mobile/test/motion_web_codec_test.dart
---

# iOS Safari Web Motion Sensors (`DeviceMotionEvent`)

## Problem
`sensors_plus-7.1.1` nutzt im Web ausschließlich die W3C Generic Sensor API (`Accelerometer` / `Gyroscope`), die iOS Safari nicht implementiert. Nach Erteilung der Erlaubnis über `DeviceMotionEvent.requestPermission()` kommt deshalb kein gültiger Datenstrom an → Timeout → `Sensorfehler`. Zudem wird `requestPermission()` bei jedem `_startSensors()`-Aufruf erneut ausgelöst (ohne User-Gesture auf Loch 2+ scheitert das in Safari), und `SensorLab.start()` fragt im Web keine Erlaubnis an.

## Checklist
- [x] `motion.dart` per Conditional Import in `motion_codec.dart`, `motion_io.dart` (native unverändert) und `motion_web.dart` (W3C `devicemotion`) aufteilen
- [x] `motion_permission_status.dart` einführen, `granted` pro Tab cachen und `needsGesture` unterscheiden
- [x] `PlayControllerPage._startSensors()` und `SensorLab.start()` auf `MotionPermissionStatus` umstellen
- [x] Unit-Tests (`apps/mobile/test/motion_web_codec_test.dart`) inkl. 60-Hz-iOS-Safari-Simulation ergänzen
- [x] Alle Checks grün (`dart analyze`, `flutter analyze && flutter test`, `flutter build web --release --base-href /controller/`, `npm run test:golf`)
- [x] Changelog aktualisieren, committen, pushen und Live-Deployment prüfen
- [ ] Echttest auf iPhone Safari (durch Nutzer)

## Übergabe-Notizen
- `motion_web.dart` lauscht direkt auf `window.addEventListener('devicemotion', ...)` statt `sensors_plus` zu nutzen; `deg/s → rad/s` und Achsenmapping (`beta→x`, `gamma→y`, `alpha→z`) liegen testbar in `motion_codec.dart`.
- Native Android/iOS (`motion_io.dart`) bleibt unverändert.
- Timeout im Web auf `3 s` erhöht; Null-/NaN-/Nullvektor-Placeholder werden verworfen.
- `SensorLab.start()` bleibt auf Non-Web synchron, damit bestehende VM-Widgettests unverändert laufen.
