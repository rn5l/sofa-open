# Deployment & CI/CD — SwingClub (`golf2`)

Betriebshandbuch für die automatisierte Bereitstellung des Cast-Receivers (GHCR + Portainer) sowie der unabhängigen Android- und iOS-Betas über GitHub Actions. Dieses Dokument ergänzt den Fahrplan in [2026-12-19-deployment.md](../plans/backlog/2026-12-19-deployment.md).

## Architektur-Überblick

- **Cast-Receiver (`apps/web`, `packages/golf-core`) + WebSocket-Relay (`deploy/server.mjs`):** Statischer Produktions-Build (`RECEIVER_ONLY=1`, Einstieg `/index.html` + Same-Origin-Iframe `/play.html` + Desktop-Chrome-Starter `/start.html` + Flutter-Web-Controller `/controller/`) in einem unprivilegierten `node:24-bookworm-slim`-Container auf Port `8080`. Der integrierte WebSocket-Relay (`/ws`) stellt flüchtige 4-stellige Raumcodes samt QR-SVG bereit, ohne `deploy/compose.yml` zu ändern.
- **Reverse-Proxy-Hinweis für `/ws`:** WebSocket-Upgrade auf `/ws` durchleiten (bei Caddy automatisch aktiv).
- **Getrennte Infrastruktur:** Eigene Subdomain, eigener Portainer-Stack, eigener Port (`127.0.0.1:3200:8080`), eigenes GHCR-Image (`ghcr.io/<owner>/<repo>`) und eigener Webhook — keine Ressourcen von `love-daily` mitbenutzen.
- **Mobile Controller (`apps/mobile`, `packages/swing`):** Unabhängige Workflows für PR-Checks (ohne Secrets/Signatur) sowie Tag-/Dispatch-gesteuerte Beta-Builds für Android und iOS.

---

## 1. Receiver-Deployment (GHCR + Portainer + Reverse Proxy)

Workflow: [`.github/workflows/receiver.yml`](../.github/workflows/receiver.yml)

### Verhalten nach Ereignis
- **Pull Request (`main`):** Führt `npm ci`, `npm run test:golf`, `npm run build`, lokalen `docker build` und `./deploy/verify-container.sh` aus. Kein Push nach GHCR, kein Deploy.
- **Push auf `main` / `workflow_dispatch`:** Nach grünem Test-Job baut der `publish`-Job (einziger Job mit `packages: write`) ein Multi-Arch-Image (`linux/amd64,linux/arm64`) mit den Tags `latest` und `sha-<vollständiger-commit>` nach `ghcr.io/<owner>/<repo>`. Anschließend triggert der `deploy`-Job (serialisiert) den Portainer-Webhook und prüft `https://<host>/version.json` gegen die erwartete Commit-SHA.

### Lokaler Container-Build & Smoke-Test
```sh
docker build \
  --build-arg GIT_SHA=localtest \
  --build-arg BUILD_TIME="$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  -t swingclub-receiver:local .

./deploy/verify-container.sh swingclub-receiver:local localtest
docker rmi swingclub-receiver:local
```

Der Test prüft u. a.:
- `HTTP 200` + erwartete MIME-Typen (`text/html`, `javascript`, `text/css`, `application/json`, `model/gltf-binary`)
- `Cache-Control: no-cache` für `/`, `/index.html`, `/play.html`, `/receiver.js`, `/golf-cast.js` und `.glb`
- `Cache-Control: no-store` für `/version.json` inkl. SHA-Vergleich
- `Cache-Control: public, max-age=31536000, immutable` für gehashte Vite-JS/CSS-Bundles
- `X-Frame-Options: SAMEORIGIN` (niemals `DENY`, da `index.html` das Spiel-Frame `./play.html` einbettet)
- `HTTP 404` für `/course-editor.html`, `/avatar-editor.html`, `/assets/reference/course_satelite.png`, `POST /__dev/save-course` und `POST /__dev/save-avatar`

### Portainer & Reverse Proxy einrichten
1. **GHCR-Lesezugriff in Portainer:** Bei privatem Repository ein separates GitHub-PAT mit ausschließlich `read:packages` in Portainer als Registry hinterlegen.
2. **Portainer-Stack anlegen:** Inhalt von [`deploy/compose.yml`](../deploy/compose.yml) als eigenen Stack verwenden (nicht mit `love-daily` mischen). Optionale Umgebungsvariablen:
   - `SWINGCLUB_RECEIVER_IMAGE` (Standard: `ghcr.io/rn5l/sofa-open:latest`)
   - `SWINGCLUB_RECEIVER_PORT` (Standard: `3200`)
3. **Webhook aktivieren:** In Portainer einen eigenen Webhook für diesen Stack erzeugen.
4. **Reverse Proxy (HTTPS):** Eigene Subdomain ohne Login auf `http://127.0.0.1:3200` weiterleiten. Sicherstellen, dass der Proxy `X-Frame-Options` nicht auf `DENY` überschreibt und `/index.html`, `/play.html`, `/receiver.js`, `/golf-cast.js` sowie `/version.json` nicht aggressiv cached.

### GitHub Secrets & Variables (Receiver)
| Name | Typ | Zweck |
| --- | --- | --- |
| `PORTAINER_WEBHOOK_URL` | Secret | HTTPS-Webhook-URL des eigenen Portainer-Stacks. Wird nie geloggt. Fehlt sie, wird der Redeploy sauber übersprungen (`::notice::`). |
| `RECEIVER_PUBLIC_URL` | Variable | Öffentliche HTTPS-Basis-URL (z. B. `https://golf.example.de`) für die automatische Prüfung von `/version.json` nach dem Webhook. |

### Rollback-Prozedur
1. Keine weiteren Merges nach `main` pushen (bzw. Deploy-Webhook pausieren).
2. In Portainer im Stack die Variable `SWINGCLUB_RECEIVER_IMAGE` auf das letzte bekannte gute Image setzen:
   `ghcr.io/<owner>/<repo>:sha-<vollständiger-guter-commit>`
3. Stack mit „Pull and redeploy“ neu starten.
4. `curl -fsS https://<host>/version.json` gegen die Ziel-SHA prüfen und Kaltstart am TV testen.
5. Nach dem Fix auf `main` die Variable wieder auf `:latest` (oder Standard) zurückstellen.

---

## 2. Cast-Pilot im zweiten Haushalt

1. In der Google Cast Developer Console für App-ID `235C7E4E` (`SofaOpen`) `https://sofaopen.ludewig.us/index.html` als Receiver-URL eintragen (App-Standard ist `235C7E4E`, die lokalen Receiver `8BF2C0C8` und `FE776A46` bei den Eltern sind in der App direkt unter **Einstellungen** umschaltbar).
2. Bei unveröffentlichtem Receiver die Cast-Seriennummer des Zielgeräts privat registrieren (bei Android TV die *Cast-Software-Seriennummer* in den Systeminformationen). Gerät danach neu starten.
3. Smartphone und TV ins gleiche WLAN ohne Client-Isolation bringen; auf iOS die lokale Netzwerkberechtigung erlauben.
4. **Cast-App-ID & Namespace:**
   - Primärer Namespace ist `urn:x-cast:us.ludewig.sofaopen.game`; der Web-Receiver lauscht rückwärtskompatibel zusätzlich auf `urn:x-cast:com.swingclub.game`.
   - Mobile Builds starten standardmäßig mit `--dart-define=CAST_APP_ID=235C7E4E` (bzw. gespeicherter Auswahl aus **Einstellungen**). Alle drei IDs (`235C7E4E`, `8BF2C0C8`, `FE776A46`) sind in `apps/mobile/ios/Runner/Info.plist` unter `NSBonjourServices` eingetragen.
   - Vorschau-Tool entsprechend starten: `python3 tools/cast_golf_preview.py <TV_NAME> --app-id <TEST_ID>` (oder `CAST_APP_ID=<TEST_ID>`, optional `--namespace urn:x-cast:com.swingclub.game`).

---

## 3. Mobile CI & Beta-Builds (Android & iOS)

Workflow: [`.github/workflows/mobile.yml`](../.github/workflows/mobile.yml)
Festgelegte Flutter-Version: `3.50.1` (passend zu Dart `^3.14.0` in `apps/mobile/pubspec.yaml`).

### Auslöser & Versionierung
- **PR / Push auf `main`:** Führt ausschließlich den Job `check` aus (`dart analyze` in `packages/swing`, `flutter analyze && flutter test` in `apps/mobile`). Keine Signierschlüssel, keine Store-Uploads.
- **Tag `mobile-v*`:** Führt `check` sowie signierte Builds für Android und iOS aus (ohne automatischen öffentlichen Store-Release).
- **`workflow_dispatch`:** Plattformen (`android`, `ios`, `both`), Android-Format (`aab`, `apk`, `both`), optionaler Play-Internal-Upload, iOS-Modus (`no-codesign`, `ipa`, `testflight`), optionaler `build_name`, `build_number` und `cast_app_id`.
- **Monotone Buildnummern:** Standard ist `GITHUB_RUN_NUMBER + MOBILE_BUILD_NUMBER_OFFSET`. Vor dem Umzug oder nach einem Repo-Reset den Offset als Repository-Variable erhöhen.

### Android Release-Signatur, kostenlose APK-Releases & Play Internal Testing
`apps/mobile/android/app/build.gradle.kts` fällt für Release-Builds **nicht** mehr auf den Debug-Key zurück. Fehlt `apps/mobile/android/key.properties`, bricht ein Release-Build sauber mit einer `GradleException` ab.

**Kostenlose Verteilung ohne Google Play (\$0):**
- Das Repository `rn5l/sofa-open` ist öffentlich, sodass signierte APKs direkt über GitHub Releases ausgeliefert werden können.
- Workflow starten unter **Actions → Mobile CI and Beta Builds → Run workflow**: `platforms: android`, `android_format: apk`, `publish_android_release: true`, `cast_app_id: 235C7E4E`.
- Dauerhafter Direktlink zur neuesten APK: `https://github.com/rn5l/sofa-open/releases/latest/download/sofa-open.apk`
- Update-Metadaten für die App: `https://github.com/rn5l/sofa-open/releases/latest/download/android-latest.json`
- In der Android-App prüft **Einstellungen → App-Update (Android) → Nach Update suchen** die `buildNumber` gegen die installierte Version und öffnet bei neuerem Stand den APK-Download im Browser.
- Lokales Keystore-Backup liegt außerhalb des Repositories unter `~/.config/sofa-open/` (`upload-keystore.jks`, `keystore-credentials.txt`, `key.properties`, jeweils `chmod 600`). **Unbedingt im Passwortmanager sichern**, sonst lassen sich künftige APKs nicht über bestehende Installationen updaten.

Lokales `apps/mobile/android/key.properties` (bereits in `.gitignore`!):
```properties
storePassword=<PASSWORT>
keyPassword=<PASSWORT>
keyAlias=<ALIAS>
storeFile=/absoluter/pfad/zum/upload-keystore.jks
```

> **Wichtig (Signaturwechsel):** Direkt installierte Sideload-APKs und Bundles über Google Play App Signing nutzen ggf. unterschiedliche End-Signaturen. Beim Wechsel zwischen Pilot-APK und Play-Internal-Testing auf Testgeräten ggf. eine Neuinstallation einplanen und die Schwung-Kalibrierung prüfen.

| Secret / Variable (Android) | Zweck |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Base64-codierter Upload-Keystore (`.jks`) |
| `ANDROID_KEYSTORE_PASSWORD` | Store-Passwort |
| `ANDROID_KEY_ALIAS` | Key-Alias |
| `ANDROID_KEY_PASSWORD` | Key-Passwort |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Nur für `upload_android_internal=true` (Track `internal`, Standard-Status `draft`) |
| `MOBILE_BUILD_NUMBER_OFFSET` (Variable) | Optionaler ganzzahliger Offset für monotone Buildnummern |

### iOS Release-Build & TestFlight
Das Projekt nutzt Flutter-SwiftPM-Integration (`FlutterGeneratedPluginSwiftPackage`), kein CocoaPods. Vor der ersten Signierung einmalig `ios_mode: no-codesign` starten, um Plugins und Compiler auf `macos-15` zu prüfen.

| Secret (iOS) | Zweck |
| --- | --- |
| `APPLE_TEAM_ID` | 10-stellige Apple Developer Team ID |
| `IOS_DIST_CERT_BASE64` | Base64-codiertes Apple-Distribution-Zertifikat (`.p12`) |
| `IOS_DIST_CERT_PASSWORD` | Passwort des `.p12` |
| `IOS_PROVISIONING_PROFILE_BASE64` | Base64-codiertes App-Store-Connect-Provisioning-Profile für `us.ludewig.sofaopen` |
| `IOS_PROVISIONING_PROFILE_NAME` | Exakter Profilname im Apple Developer Portal |
| `APP_STORE_CONNECT_API_KEY_ID` | Nur für `ios_mode: testflight` |
| `APP_STORE_CONNECT_ISSUER_ID` | Nur für `ios_mode: testflight` |
| `APP_STORE_CONNECT_API_KEY_BASE64` | Base64-codierter `.p8`-Schlüssel (nur `ios_mode: testflight`) |

Hinweise:
- Alle temporären Keystores, Keychains, Zertifikate, Provisioning Profiles und `.p8`-Keys werden in `if: always()`-Schritten gelöscht.
- TestFlight-Builds für externe Gruppen erfordern bei der ersten Beta eine Prüfung durch Apple und laufen nach 90 Tagen ab.

---

## 4. Markenentscheidung & öffentliche Cast-Freigabe

Markenoptionen, Domain-/Rechteprüfung und Veröffentlichung des Receivers auf unregistrierten Geräten werden separat in Phase 4 von [2026-12-19-deployment.md](../plans/backlog/2026-12-19-deployment.md) abgestimmt.
