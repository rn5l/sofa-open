---
id: 2026-12-24-android-apk-releases-and-updater
status: review
owner: antigravity
areas: [mobile, tools, meta]
touches: [apps/mobile/android/app/src/main/kotlin/us/ludewig/sofaopen/MainActivity.kt, apps/mobile/lib/app_updater.dart, apps/mobile/lib/play_controller_page.dart, apps/mobile/test/play_controller_test.dart, .github/workflows/mobile.yml, docs/deployment.md, CHANGELOG.md]
depends_on: []
---

# Kostenlose Android-APK-Releases & In-App-Updater

## Ziel & Motivation
Signierte Android-APKs ohne Google-Play-Gebühr (\$0) direkt über GitHub Actions bauen und als öffentliches GitHub Release veröffentlichen (`rn5l/sofa-open`). In der App unter **Einstellungen** prüft ein neuer Button **Nach Update suchen** gegen `android-latest.json` und öffnet den direkten APK-Download.

## Scope / Nicht-Scope
- **Im Scope:** Lokaler Release-Keystore (`~/.config/sofa-open/`), GitHub-Secrets, öffentliches Repo `rn5l/sofa-open`, `publish-android-release`-Job in `.github/workflows/mobile.yml`, nativer `MethodChannel` in `MainActivity.kt`, `AppUpdater`-Service, Update-Bereich in **Einstellungen**, Tests & Doku, erster Live-Release-Build.
- **Nicht im Scope:** Google Play Store, iOS TestFlight / Web-Controller (separater Folgeschritt).

## Schnittstellen & Protokoll
- Keine Änderungen am Cast-Protokoll.
- Neuer Android-MethodChannel `us.ludewig.sofaopen/updater` (`getInstalledVersion`, `openUrl`).
- Release-Metadaten-Datei: `https://github.com/rn5l/sofa-open/releases/latest/download/android-latest.json`.

## Arbeitsschritte
- [x] Lokalen Android-Keystore in `~/.config/sofa-open/` anlegen, die 4 Secrets in `rn5l/sofa-open` setzen und Repo auf `public` umstellen
- [x] Nativen Updater-Channel in `MainActivity.kt` und `apps/mobile/lib/app_updater.dart` umsetzen
- [x] Update-Bereich in `play_controller_page.dart` (**Einstellungen**) ergänzen + Unit-/Widget-Tests
- [x] `publish-android-release`-Job in `.github/workflows/mobile.yml` und Doku in `docs/deployment.md` aktualisieren
- [x] Lokale Verifikation (`dart analyze`, `flutter analyze && flutter test`, Gradle `:app:compileDebugKotlin`, YAML-Check)
- [x] Plan nach `plans/review/`, `CHANGELOG.md` ergänzen, committen und pushen

## Verifikation
- Automatisch:
  - [x] `cd packages/swing && dart analyze` (0 Issues)
  - [x] `cd apps/mobile && flutter analyze && flutter test` (0 Issues, 43/43 Tests)
  - [x] `cd apps/mobile/android && ./gradlew :app:compileDebugKotlin` (`BUILD SUCCESSFUL`)
  - [x] YAML-Syntaxprüfung `.github/workflows/mobile.yml`
  - [ ] Live-Release-Build in GitHub Actions + `curl` auf `android-latest.json` und `sofa-open.apk` (startet direkt nach Push)
- Manuell:
  - [ ] Erstinstallation und In-App-Update auf einem echten Android-Gerät testen

## Übergabe-Notizen
- `rn5l/sofa-open` wurde nach Secret-Prüfung auf `public` umgestellt, damit die Android-App `android-latest.json` und `sofa-open.apk` ohne Token direkt von GitHub Releases laden kann.
- Release-Keystore und Zugangsdaten liegen lokal unter `~/.config/sofa-open/` (`chmod 600`, außerhalb des Repos) und als Secrets in GitHub (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`).
