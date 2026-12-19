---
id: 2026-12-19-sofa-open-ids-and-settings
status: review
owner: antigravity
areas: [web, mobile, protocol, tools]
touches: [apps/web/public/receiver.js, apps/web/public/golf-cast.js, apps/web/index.html, apps/web/test/cast.test.cjs, contracts/cast-game-protocol.md, contracts/game-state-v1.schema.json, apps/mobile/android/app/build.gradle.kts, apps/mobile/android/app/src/main/kotlin/us/ludewig/sofaopen/MainActivity.kt, apps/mobile/android/app/src/main/kotlin/de/swingclub/swingclub/MainActivity.kt, apps/mobile/ios/Runner.xcodeproj/project.pbxproj, apps/mobile/ios/Runner/Info.plist, apps/mobile/pubspec.yaml, apps/mobile/test/play_controller_test.dart, apps/mobile/test/example_replay_test.dart, apps/mobile/test/widget_test.dart, apps/mobile/lib/cast_game_bridge.dart, apps/mobile/lib/cast_display.dart, apps/mobile/lib/home_shell.dart, apps/mobile/lib/play_controller_page.dart, .github/workflows/mobile.yml, tools/cast_golf_preview.py, tools/pull_swings.py, README.md, docs/deployment.md, CHANGELOG.md]
depends_on: []
---

# Sofa Open Paketnamen, Cast-App-ID-Auswahl & Dual-Namespace

## Ziel & Motivation
Alle technischen App-Bezeichner auf **Sofa Open** (`us.ludewig.sofaopen`, `sofa_open`, `urn:x-cast:us.ludewig.sofaopen.game`) umstellen, die Live-Cast-App-ID `235C7E4E` (`SofaOpen`) als Standard setzen und in den App-Einstellungen zwischen `235C7E4E`, `8BF2C0C8` und `FE776A46` (plus eigener ID) wechseln können. Der TV-Receiver unterstützt dabei rückwärtskompatibel beide Cast-Namespaces.

## Scope / Nicht-Scope
- **Im Scope:** Dual-Namespace im Web-Receiver + Protokolldoku, Paket-/Bundle-/Dart-Umbenennung, Cast-App-ID-Auswahl in der Lobby (`Einstellungen`), CI-/Tool-/Doku-Abgleich, lokale Verifikation.
- **Nicht im Scope:** Externe Cast-Console-/Store-Änderungen, Push auf `main` ohne Rücksprache.

## Schnittstellen & Protokoll
- Primärer Namespace neu: `urn:x-cast:us.ludewig.sofaopen.game`
- Legacy-Namespace weiterhin vom Receiver bedient: `urn:x-cast:com.swingclub.game`
- Standard-Cast-App-ID neu: `235C7E4E` (`SofaOpen`); lokale Dev-Presets: `8BF2C0C8` (`SwingClub`), `FE776A46` (`SwingClubParents`).

## Arbeitsschritte
- [x] Web-Receiver Dual-Namespace (`receiver.js`, `golf-cast.js`, `index.html`) + Cast-Tests + Protokoll-Doku
- [x] Mobile Paket-/Bundle-/Dart-IDs & iOS-Bonjour-Services umstellen
- [x] Cast-App-ID-Presets & `Einstellungen`-Sheet in der Flutter-App einbauen
- [x] CI-Workflow, Hilfsskripte, `README.md` & `docs/deployment.md` aktualisieren
- [x] Alle verfügbaren lokalen Verifikations-Gates ausführen
- [x] `CHANGELOG.md` ergänzen, Plan nach `plans/review/` verschieben und lokal committen

## Verifikation
- Automatisch:
  - [x] `npm run test:golf` (54 Carry-Fälle, max. Fehler 0 m, 3/3 Cast-Tests inkl. Dual-Namespace)
  - [x] `npm run build` & `RECEIVER_ONLY=1 npm run build`
  - [ ] `docker build` & `./deploy/verify-container.sh` (lokaler Docker-Daemon lief nicht; läuft automatisch im Receiver-Workflow nach Push)
  - [x] `cd packages/swing && dart analyze` (0 Issues)
  - [x] `cd apps/mobile && flutter pub get && flutter analyze && flutter test` (0 Issues, 25/25 Tests)
  - [x] Gradle Kotlin-DSL-Check (`:app:help` ✓) & Fail-Closed-Release-Signaturprüfung (`:app:assembleRelease` ✓)
  - [x] YAML-/Python-Syntaxprüfung & `git grep de.swingclub.swingclub` (nur historischer Backlog-Eintrag übrig)
- Manuell:
  - [ ] Cast-Verbindung über `235C7E4E` auf `sofaopen.ludewig.us` sowie ID-Wechsel auf echtem Smartphone prüfen

## Übergabe-Notizen
- Nach Push auf `main` baut `receiver.yml` das Dual-Namespace-Image und veröffentlicht es nach GHCR (Portainer-Update nötig, damit `235C7E4E` auf `sofaopen.ludewig.us` den neuen Namespace `urn:x-cast:us.ludewig.sofaopen.game` annimmt).
- Ein Wechsel der Cast-App-ID *nach* dem ersten Cast-Aufbau erfordert aufgrund des nativen Google-Cast-SDK-Singletons einen kurzen App-Neustart; die App weist in den Einstellungen und per SnackBar explizit darauf hin.
- Da Android `applicationId` von `de.swingclub.swingclub` auf `us.ludewig.sofaopen` gewechselt hat, wird eine neue App neben der alten installiert (Kalibrierung bei Bedarf einmal neu anlegen).
