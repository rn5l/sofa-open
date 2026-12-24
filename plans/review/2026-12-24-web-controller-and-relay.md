---
id: 2026-12-24-web-controller-and-relay
status: review
owner: antigravity
areas: [web, mobile, tools, meta]
touches: [deploy/package.json, deploy/package-lock.json, deploy/server.mjs, deploy/controller-web/.gitkeep, deploy/verify-container.sh, Dockerfile, .dockerignore, .gitignore, .github/workflows/receiver.yml, apps/web/start.html, apps/web/index.html, apps/web/vite.config.ts, apps/web/test/relay.test.mjs, apps/mobile/pubspec.yaml, apps/mobile/pubspec.lock, apps/mobile/analysis_options.yaml, apps/mobile/web/index.html, apps/mobile/web/manifest.json, apps/mobile/web/favicon.png, apps/mobile/web/icons/Icon-192.png, apps/mobile/web/icons/Icon-512.png, apps/mobile/lib/cast_transport.dart, apps/mobile/lib/cast_transport_io.dart, apps/mobile/lib/cast_transport_web.dart, apps/mobile/lib/cast_game_bridge.dart, apps/mobile/lib/cast_display.dart, apps/mobile/lib/examples.dart, apps/mobile/lib/examples_io.dart, apps/mobile/lib/examples_web.dart, apps/mobile/lib/app_updater.dart, apps/mobile/lib/app_updater_io.dart, apps/mobile/lib/app_updater_web.dart, apps/mobile/lib/motion_permission.dart, apps/mobile/lib/motion_permission_stub.dart, apps/mobile/lib/motion_permission_web.dart, apps/mobile/lib/home_shell.dart, apps/mobile/lib/play_controller_page.dart, apps/mobile/test/play_controller_test.dart, docs/deployment.md, README.md, CHANGELOG.md]
depends_on: []
---

# Web-Controller (Flutter Web), Chrome-Cast-Starter & WebSocket-Relay

## Ziel & Motivation
iPhones (und Android-Smartphones ohne App) sollen ohne App Store / \$99-Apple-Abo direkt per QR-Code im Browser steuern können — aus derselben `apps/mobile`-Codebase (`flutter build web`). MacBooks mit Desktop-Chrome können den TV-Receiver `235C7E4E` über `/start.html` starten. Das 3D-Spiel (`play.html`, `src/main.ts`, `golf-cast.js`) und `deploy/compose.yml` bleiben komplett unverändert.

## Scope / Nicht-Scope
- **Im Scope:** Node-Server `deploy/server.mjs` (statisches Hosting + `/ws`-Raumcode-Relay + QR-SVG), `apps/web/start.html`, dezentes QR-Pairing auf `apps/web/index.html#welcome`, Conditional-Import-Transportabstraktion in `apps/mobile`, `flutter build web` unter `/controller/`, Dockerfile-/CI-Update, Tests & Doku.
- **Nicht im Scope:** Änderungen an `play.html`, `src/main.ts`, `golf-cast.js`, `deploy/compose.yml` oder nativer Android-/iOS-Spiellogik.

## Schnittstellen & Protokoll
- Cast-Protokoll (`golfGame`/`golfPreview`/`revision`/`turnId`) unverändert; wird über `/ws` 1:1 durchgeleitet (`createRoom`/`roomCreated`/`join`/`joined`/`message`/`reply`/`hostDisconnected`).

## Arbeitsschritte
- [x] `deploy/package.json`, `deploy/server.mjs` und `apps/web/test/relay.test.mjs` anlegen
- [x] `apps/web/start.html`, `apps/web/vite.config.ts` und QR-/WebSocket-Pairing in `apps/web/index.html` ergänzen
- [x] Flutter-Web-Shell + Transport-Abstraktion + Web-sichere Conditional Imports in `apps/mobile` umsetzen + Tests
- [x] `Dockerfile`, `.dockerignore`, `.gitignore`, `deploy/verify-container.sh`, `.github/workflows/receiver.yml` und Doku aktualisieren
- [x] Alle lokalen Verifikations-Gates ausführen (inkl. `flutter build web --release --base-href /controller/`)
- [x] Plan nach `plans/review/`, `CHANGELOG.md` aktualisieren, committen und pushen

## Verifikation
- Automatisch:
  - [x] `npm run test:golf` (144 Carry-Fälle, 8/8 Cast-Tests)
  - [x] `node --test apps/web/test/relay.test.mjs` (2/2 Tests)
  - [x] `npm run build` & `RECEIVER_ONLY=1 npm run build` (inkl. `start.html`)
  - [x] `cd packages/swing && dart analyze` (0 Issues)
  - [x] `cd apps/mobile && flutter pub get && flutter analyze && flutter test` (0 Issues, 44/44 Tests)
  - [x] `cd apps/mobile && flutter build web --release --base-href /controller/` (inkl. erfolgreichem Wasm-Dry-Run)
  - [x] `cd apps/mobile/android && ./gradlew :app:compileDebugKotlin` (`BUILD SUCCESSFUL`)
  - [x] YAML-/Bash-Checks (`receiver.yml`, `mobile.yml`, `compose.yml`, `verify-container.sh`)
  - [ ] Live-Container-Verify + Live-Deploy auf `https://sofaopen.ludewig.us` (startet direkt nach Push; lokaler Docker-Daemon lief nicht)
- Manuell:
  - [ ] MacBook-Chrome `/start.html` + iPhone/Android QR-Scan auf `/controller/` + Swipe-/Sensortest im echten Wohnzimmer

## Übergabe-Notizen
- `play.html`, `apps/web/src/main.ts`, `apps/web/public/golf-cast.js` und `deploy/compose.yml` wurden nicht verändert.
- Auf iOS Safari erfordert `DeviceMotionEvent` eine einmalige Klick-Freigabe (`requestMotionPermissionIfNeeded()` wird direkt beim Starten des Schwung-Modus ausgelöst).
- Reverse Proxy muss WebSocket-Upgrades auf `/ws` durchlassen (bei Caddy automatisch aktiv).
