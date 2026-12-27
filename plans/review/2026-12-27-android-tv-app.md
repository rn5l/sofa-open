---
status: review
owner: antigravity
created: 2026-12-27
touches:
  - deploy/server.mjs
  - apps/web/test/relay.test.mjs
  - apps/web/index.html
  - apps/tv/**
  - .github/workflows/tv.yml
---

# Android TV App (`apps/tv`) & HTTP-Caching (`ETag` / `304`)

## Ziel
Schlanke, Cast-freie Android-TV-Wrapper-APK (`us.ludewig.sofaopen.tv`, Variante A) für Google TV / Android TV / Fire TV erstellen, die `https://sofaopen.ludewig.us/?tvapp=1` im Vollbild-WebView mit QR-Code-Controller öffnet, das Cast-SDK lokal überspringt und durch HTTP-Disk-Cache + serverseitiges `ETag` / `Last-Modified` / `304 Not Modified` flott lädt.

## Checklist
- [x] `deploy/server.mjs`: `.m4a`-MIME sowie `ETag` / `Last-Modified` / `If-None-Match` / `If-Modified-Since` → `304 Not Modified` ergänzen
- [x] `apps/web/test/relay.test.mjs`: `ETag`/`304`- und `.m4a`-Tests ergänzen
- [x] `apps/web/index.html`: Bei `?tvapp=1` Desktop-Links ausblenden und QR-Hinweis ohne Cast-Verweis anzeigen
- [x] `apps/tv/`: Natives Kotlin-Android-TV-Projekt (`LEANBACK_LAUNCHER`, TV-Banner `320×180`, Vollbild, `FLAG_KEEP_SCREEN_ON`, WebView-Cache, Cast-SDK-Intercept, Offline-Retry-Overlay, Zurück-Dialog) anlegen
- [x] `.github/workflows/tv.yml`: Signierter APK-Build & GitHub Release (`sofa-open-tv.apk`, `tv-latest.json`) mit bestehenden Android-Signing-Secrets
- [x] Verifizieren (`relay.test.mjs`, `npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, lokaler `./gradlew :app:assembleDebug` → 986 KB APK, YAML-Syntax)
- [x] Changelog aktualisieren, committen, pushen, CI & Live-Deployment prüfen
- [ ] Echttest auf Google TV der Eltern (durch Nutzer)

## Übergabe-Notizen
- `tv-b<N>` nutzt `--latest=false`, damit `/releases/latest/download/sofa-open.apk` weiterhin exklusiv auf die Handy-App zeigt.
- Das Cast-SDK (`www.gstatic.com/cast/*`) wird im TV-WebView lokal per `shouldInterceptRequest` mit leerem JS beantwortet — Chromecast bleibt komplett unverändert.
- TV-Grafikqualität (`Niedrig`, `Mittel`, `Hoch`) wird weiterhin über **Einstellungen** im Handy-Controller gesteuert (Standard ist `Mittel`).
- `apps/tv/app/build.gradle.kts` braucht `buildFeatures { resValues = true }` für AGP 9.3.1.
- Die Android-TV-APK hat noch keinen In-App-Updater nötig, da sie das Spiel online lädt (Updates kommen automatisch beim Deployment).
