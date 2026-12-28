---
status: review
owner: antigravity
created: 2026-12-28
touches:
  - apps/mobile/android/app/src/main/AndroidManifest.xml
  - apps/mobile/android/app/src/main/kotlin/us/ludewig/sofaopen/UpdateApkProvider.kt
  - apps/mobile/android/app/src/main/kotlin/us/ludewig/sofaopen/MainActivity.kt
  - apps/mobile/lib/app_updater.dart
  - apps/mobile/lib/play_controller_page.dart
  - apps/mobile/test/play_controller_test.dart
---

# Handy-App One-Click-Update (Download + Paketinstaller)

## Ziel
Den erprobten One-Click-Install-Mechanismus aus der TV-App (`UpdateApkProvider` + `REQUEST_INSTALL_PACKAGES` + HTTPS-Download mit Prozentanzeige + `PK\x03\x04`-Check + Paketinstaller-Start) in die Android-Handy-App übertragen und anschließend ein neues signiertes Android-Release bauen & veröffentlichen.

## Checklist
- [x] `UpdateApkProvider.kt`, Manifest-Permission/Provider & `downloadAndInstallApk` in `MainActivity.kt` ergänzen
- [x] `AppUpdater.installUpdate(...)` inkl. Fortschritts-Callback & `UpdateInstallStatus` implementieren
- [x] `Mehr → App-Update (Android)` auf **„Update installieren“** mit Fortschrittsbalken, Berechtigungs-Hinweis & Browser-Fallback umstellen
- [x] Widget-Tests anpassen/ergänzen (`flutter analyze && flutter test`)
- [x] `./gradlew :app:compileDebugKotlin` prüfen
- [x] Changelog aktualisieren, committen, pushen und signiertes Android-Release (`publish_android_release: true`) starten & verifizieren
- [ ] Echttest One-Click-Install auf Android-Handy (durch Nutzer)

## Übergabe-Notizen
- `UpdateApkProvider` liegt separat unter `us.ludewig.sofaopen` (read-only, nur `cacheDir/updates/sofa-open.apk`).
- `onUpdateProgress` überträgt Download-Prozentwerte über den bestehenden `MethodChannel` (`us.ludewig.sofaopen/updater`), auch nach Rückkehr aus der Android-Berechtigungs-Einstellung.
- `tv-b2` (`tv-latest`) ist unverändert aktuell, da `apps/tv/` nicht verändert wurde.
