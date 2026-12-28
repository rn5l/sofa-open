---
status: review
owner: antigravity
created: 2026-12-28
touches:
  - apps/mobile/lib/play_controller_page.dart
  - apps/mobile/test/play_controller_test.dart
  - apps/tv/app/build.gradle.kts
  - apps/tv/app/src/main/AndroidManifest.xml
  - apps/tv/app/src/main/res/values/strings.xml
  - apps/tv/app/src/main/kotlin/us/ludewig/sofaopen/tv/MainActivity.kt
  - apps/tv/app/src/main/kotlin/us/ludewig/sofaopen/tv/UpdateApkProvider.kt
  - .github/workflows/tv.yml
---

# Automatische Update-Erkennung (Handy `1`-Badge & TV One-Click-Install)

## Ziel
1. **Handy-App (`apps/mobile`):** Beim Start (auf Android) im Hintergrund gegen `android-latest.json` prüfen, bei verfügbarem Update ein kleines `1`-Badge am `Mehr`-Tab in der `NavigationBar` zeigen und das Ergebnis direkt unter `Mehr → App-Update (Android)` anzeigen.
2. **Android-TV-App (`apps/tv`):** Beim Start im Hintergrund gegen das rollende Release `tv-latest/tv-latest.json` prüfen, bei verfügbarem Update ein dezentes D-Pad-taugliches Update-Banner mit **„Installieren“** / **„Später“** anzeigen und per One-Click herunterladen + über einen minimalen `UpdateApkProvider` an den Android-Paketinstaller übergeben.

## Checklist
- [x] Handy-App: Hintergrund-Update-Check in `initState()` + `1`-Badge am `Mehr`-Tab
- [x] Handy-App: Widget-Test für automatischen Check & `1`-Badge ergänzen
- [x] TV-App: `UpdateApkProvider`, `REQUEST_INSTALL_PACKAGES`, Download-Fortschritt, Berechtigungs-Weiterleitung und Update-Banner in `MainActivity.kt`
- [x] `.github/workflows/tv.yml`: Rollendes Tag `tv-latest` (`--latest=false`, `--clobber`) zusätzlich zu `tv-b<N>` veröffentlichen
- [x] Verifizieren (`flutter analyze && flutter test`, lokaler `apps/tv` Debug-Build, YAML-Syntax)
- [x] Changelog aktualisieren, committen, pushen, `tv.yml` + `mobile.yml` prüfen und `tv-latest` live verifizieren
- [ ] Echttest Update-Banner & Installation auf Google TV / Android-Handy (durch Nutzer)

## Übergabe-Notizen
- `UpdateApkProvider` ist ein minimaler read-only `ContentProvider` ohne AndroidX-Abhängigkeit (strict `mode == "r"`, nur `cacheDir/updates/sofa-open-tv.apk`).
- Das rollende Tag `tv-latest` nutzt `--latest=false`, sodass `/releases/latest/download/sofa-open.apk` weiterhin exklusiv für die Handy-App gilt.
- Bei `tv-b1` war der Updater noch nicht enthalten; ab `tv-b2` prüfen alle künftigen TV-APKs automatisch gegen `tv-latest/tv-latest.json`.
