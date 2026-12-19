---
id: 2026-12-19-github-deployment-pipeline
status: review
owner: antigravity
areas: [web, mobile, tools]
touches: [.github/workflows/receiver.yml, .github/workflows/mobile.yml, Dockerfile, .dockerignore, deploy/nginx.conf, deploy/compose.yml, deploy/verify-container.sh, apps/web/vite.config.ts, apps/mobile/android/app/build.gradle.kts, apps/mobile/lib/cast_game_bridge.dart, apps/mobile/lib/cast_display.dart, tools/cast_golf_preview.py, docs/deployment.md, README.md, CHANGELOG.md, plans/backlog/2026-12-19-deployment.md]
depends_on: []
---

# GitHub Deployment-Pipelines für Receiver & Mobile

## Ziel & Motivation
Die Repository-seitige Automatisierung aus [2026-12-19-deployment](../backlog/2026-12-19-deployment.md) umsetzen: produktiven Cast-Receiver per Docker/Nginx/GHCR/Portainer ausliefern, unabhängige Android-/iOS-Builds über GitHub Actions bereitstellen, Cast-App-ID konfigurierbar machen und den Betrieb dokumentieren. Externe Konten, Secrets, Portainer-Stacks, Cast Console und Store-Freigaben werden nicht verändert.

## Scope / Nicht-Scope
- **Im Scope:** `RECEIVER_ONLY`-Vite-Build, `Dockerfile`, `.dockerignore`, `deploy/nginx.conf`, `deploy/compose.yml`, `deploy/verify-container.sh`, `.github/workflows/receiver.yml`, `.github/workflows/mobile.yml`, Android-Release-Signatur-Konfiguration, konfigurierbare `CAST_APP_ID`, `tools/cast_golf_preview.py`, `README.md`, `docs/deployment.md`.
- **Nicht im Scope:** GitHub-Repository/Secrets anlegen, Portainer/Reverse-Proxy umstellen, Cast Console bearbeiten, Keystores/Zertifikate erzeugen, Store-Uploads auslösen, Markenentscheidung.

## Schnittstellen & Protokoll
- Keine Änderungen an `contracts/cast-game-protocol.md` oder `contracts/swing-v*.schema.json`. Bestehende Cast-Nachrichten bleiben unverändert.

## Arbeitsschritte
- [x] Receiver-only Vite-Build (`RECEIVER_ONLY=1`) konfigurieren
- [x] `Dockerfile`, `.dockerignore`, `deploy/nginx.conf`, `deploy/compose.yml` und `deploy/verify-container.sh` anlegen
- [x] `.github/workflows/receiver.yml` anlegen
- [x] `CAST_APP_ID` konfigurierbar machen (`cast_game_bridge.dart`, `cast_display.dart`, `tools/cast_golf_preview.py`) und Android-Release-Signatur in `build.gradle.kts` absichern
- [x] `.github/workflows/mobile.yml` anlegen
- [x] `README.md` korrigieren und `docs/deployment.md` schreiben
- [x] Alle lokalen Verifikations-Gates ausführen
- [x] `plans/backlog/2026-12-19-deployment.md`, `CHANGELOG.md` aktualisieren und Plan nach `plans/review/` verschieben

## Verifikation
- Automatisch:
  - [x] `npm run test:golf` (54 Carry-Fälle bei 30/60 FPS, max. Fehler 0 m, 2/2 Cast-Tests)
  - [x] `npm run build` und `RECEIVER_ONLY=1 npm run build` (`course-editor.html`/`avatar-editor.html` ausgeschlossen)
  - [x] `docker build` + `./deploy/verify-container.sh` (`nginx -t`, HTTP 200/404, MIME inkl. `model/gltf-binary`, `Cache-Control`, `X-Frame-Options: SAMEORIGIN`, `version.json`-SHA)
  - [x] `cd packages/swing && dart analyze` (0 Issues)
  - [x] `cd apps/mobile && flutter analyze && flutter test` (0 Issues, 24/24 Tests)
  - [x] Gradle-Kotlin-DSL-Check (`./gradlew :app:help` ✓) & Fail-Closed-Release-Signaturprüfung (`./gradlew :app:assembleRelease` bricht ohne `key.properties` mit klarer `GradleException` ab)
  - [x] YAML-Syntaxprüfung (`.github/workflows/receiver.yml`, `.github/workflows/mobile.yml`, `deploy/compose.yml`), Bash-Syntaxprüfung (`deploy/verify-container.sh`) und Python-Syntaxprüfung (`tools/cast_golf_preview.py`)
- Manuell (offen vor `done/`):
  - [ ] GitHub-Remote & Secrets einrichten (`PORTAINER_WEBHOOK_URL`, `RECEIVER_PUBLIC_URL`, Android/iOS Signing Secrets)
  - [ ] GHCR-Image in Portainer testen, Reverse Proxy auf `https://<host>/index.html` prüfen und Rollback üben
  - [ ] Cast-Pilot im zweiten WLAN und Store-/TestFlight-Geräteabnahme durchführen

## Übergabe-Notizen
- In `deploy/nginx.conf` wurde der Regex-Location-Block für gehashte Vite-Bundles in Anführungszeichen gesetzt (`"^/assets/[^/]+-[A-Za-z0-9_-]{6,}\.(js|css)$"`), da Nginx unquotete `{6,}`-Quantifizierer sonst als Block-Anfang interpretiert.
- `deploy/verify-container.sh` nutzt `tr` statt Bash-4-Lowercase-Expansion (`${var,,}`), damit der Smoke-Test auch unter macOS Bash 3.2 läuft.
- Hinweis aus dem Gradle-Check: `flutter_chrome_cast` wendet unter AGP 9 weiterhin das ältere Kotlin-Gradle-Plugin an (künftige Flutter-Versionen erfordern ein Plugin-Update — nicht Teil dieses Plans).
- Offene externe Punkte: GitHub-Remote ist auf `https://github.com/rn5l/sofa-open.git` eingerichtet; Secrets, Portainer-Webhook, Cast Console und Store-Konten wurden gemäß Scope nicht verändert.
- Portainer-Fix (2026-12-19): Laufzeit-Image von `nginx:1.27-alpine` auf `nginx:1.27-bookworm` umgestellt, `ENTRYPOINT []` gesetzt (direkter `nginx`-Start ohne `/docker-entrypoint.sh`), Healthcheck auf `curl` umgestellt und `read_only`/`tmpfs`/`security_opt` in `deploy/compose.yml` an `love-daily` angeglichen, um `exec /docker-entrypoint.sh: operation not permitted` zu beheben.
