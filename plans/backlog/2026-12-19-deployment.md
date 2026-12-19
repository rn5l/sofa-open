---
id: 2026-12-19-deployment
status: backlog
owner: unassigned
areas: [web, mobile, tools]
touches: [.github/workflows/receiver.yml, .github/workflows/mobile.yml, Dockerfile, .dockerignore, deploy/nginx.conf, deploy/compose.yml, docs/deployment.md, README.md, apps/mobile/android/app/build.gradle.kts, apps/mobile/ios/Runner/Info.plist, apps/mobile/ios/Runner.xcodeproj/project.pbxproj, apps/mobile/lib/cast_game_bridge.dart, apps/mobile/lib/cast_display.dart]
depends_on: []
---

# SwingClub bei den Eltern spielen

## Ziel & Motivation
Beim Besuch reicht zunächst ein installiertes Handy. Der Fernseher lädt das Spiel vom Server, das Handy steuert es im WLAN der Eltern. Der Entwicklungsrechner bleibt aus. Danach sollen die Eltern selbst Updates installieren können.

## Scope / Nicht-Scope
Zuerst Receiver und Pilot mit einem vorhandenen Controller. Danach unabhängige Android- und iOS-Betas, zuletzt öffentliche Cast-Freigabe. Kein Internet-Multiplayer, kein neues Spielbackend. Vor Umsetzung je Phase einen eigenen Claim mit den tatsächlich betroffenen Dateien abgrenzen. Externe Änderungen, Kosten und Veröffentlichungen separat abstimmen.

## Schnittstellen & Protokoll
Bestehende Cast-Nachrichten gemäß [Vertrag](../../contracts/cast-game-protocol.md) beibehalten. Receiver wird schneller aktualisiert als installierte Apps. Je Release auch den letzten verteilten Controller prüfen. Bei inkompatiblen Änderungen zuerst abwärtskompatiblen Receiver ausliefern.

## Arbeitsschritte

### 1 · Receiver automatisiert bereitstellen
- [ ] Mit [love-daily/deploy.yml](https://github.com/rn5l/love-daily/blob/main/.github/workflows/deploy.yml) abgleichen. Serverarchitektur, eigene Subdomain, Reverse Proxy, Registry-Zugriff und separaten Portainer-Stack samt eigenem Webhook klären. Keine Ressourcen des anderen Projekts wiederverwenden.
- [x] Aus Repository-Root mit Node und Lockfile bauen. Nur statische Dateien aus apps/web/dist in schlankem Webserver ausliefern. Build-Kontext auf Web und nötige Workspaces begrenzen. Editoren ausschließen. Kein Vite-Dev-Server. README korrigieren, der Einstieg ist /index.html und kein /cast/-Verzeichnis.
- [ ] Unter https://<host>/index.html ohne Login ausliefern. receiver.js und golf-cast.js laden, gleiches Origin für eingebettetes play.html und Assets erhalten. Kein DENY für das Spiel-Frame. HTML und unversionierte Skripte revalidieren, nur gehashte Assets langfristig cachen.
- [ ] PRs nur testen. Auf main nach grünen Tests per Buildx nach ghcr.io/<owner>/<repo> pushen, Tags latest und sha-<vollständiger Commit>, GHA-Cache. Nur Publish-Job mit packages:write. Deployments serialisieren. Privates Image mit reinem Lesezugriff in Portainer abrufen.
- [ ] Eigenes PORTAINER_WEBHOOK_URL als geschütztes Secret per HTTPS POST mit Timeout und 2xx-Prüfung nutzen. Fehlende Konfiguration klar melden. Danach öffentlich ausgelieferte version.json mit Soll-SHA vergleichen, begrenzt wiederholen. Keine Webhook-URL protokollieren.
- [ ] Rollback üben. Automatik pausieren, Stack auf letztes gutes SHA-Image setzen, neu ziehen, Version und Kaltstart prüfen. Nach Korrektur wieder auf latest umstellen.

### 2 · Erster Besuch ohne Store-Release
- [ ] Google-Cast-Unterstützung des Fernsehers oder Dongles prüfen. In der Cast Console Eigentümer, Status und bisherige URL von 8BF2C0C8 dokumentieren. Bei privater Test-ID und abgestimmter Umstellung HTTPS-URL setzen, alte URL für Rückkehr aufheben. Sonst separate Test-ID nutzen und Pilot-App neu bauen.
- [ ] Bei unveröffentlichtem Receiver Cast-Seriennummer des Zielgeräts privat registrieren, Aktivierung prüfen und Gerät neu starten. Android TV braucht die Cast-Software-Seriennummer. Vor Ort Handy und TV ins gleiche WLAN ohne Client-Isolation bringen. Internetzugriff und lokale Netzwerkberechtigung prüfen.
- [ ] Falls ID wechselt, cast_game_bridge.dart, cast_display.dart, Bonjour-Eintrag in Info.plist und Vorschautools gemeinsam prüfen. Receiver-ID je Umgebung konsistent konfigurieren. Bei unveränderter ID zuerst vorhandenen Controller testen.

### 3 · Mobile Builds unabhängig ausliefern
- [ ] Flutter-Version passend zu Dart ^3.14.0 festlegen. Vollständigen Checkout für ../../packages/swing verwenden. PRs ohne Signierschlüssel prüfen. Signierte Betas über geschützte Tags oder workflow_dispatch starten. Plattformen einzeln auswählbar machen, Buildnummern monoton erhöhen und Commit dokumentieren.
- [ ] Vor erster Verteilung Verfügbarkeit und langfristige Nutzung von de.swingclub.swingclub für beide Plattformen klären. Anzeigename darf später wechseln. Zugänge zu den Entwicklerkonten prüfen. Keine privaten Schlüssel in Repository, Cache, Artefakten oder Logs.
- [ ] Android auf Ubuntu mit passendem JDK und SDK. Debug-Signatur im Release-Build ersetzen, Upload-Key sicher sichern und nur temporär im Job bereitstellen. Für direkten Pilot ggf. flutter build apk --release, für Familienupdates flutter build appbundle --release und interner Play-Test. Signaturwechsel zwischen APK und Play vorab klären.
- [ ] iOS auf macOS mit kompatiblem Xcode. Erst flutter build ios --release --no-codesign zur Integrationsprüfung. Native Cast-Abhängigkeiten, Bonjour, Bewegung und Netzwerkrechte prüfen. Dann Apple-Team, Zertifikat, Profil und temporären Schlüsselbund konfigurieren. flutter build ipa --release, Upload mit App Store Connect API-Key. Externe TestFlight-Gruppe mit erster Beta-Prüfung vorsehen. Ablaufdatum der Beta verfolgen.
- [ ] Je Plattform Erstinstallation und Update mit erhaltener Kalibrierung testen. Fehlerhafte Beta durch korrigierten Build mit höherer Nummer ersetzen.

### 4 · Markenentscheidung und Cast-Freigabe
- [ ] Optionen unten mit Nutzer bewerten. Namenskollisionen, Domains, Store-Einträge und Nutzungsrechte an Platz-/Markenmaterial vor Veröffentlichung prüfen.
- [ ] Gewählten Entwurf als Vektor, monochrom und als App-Icon ausarbeiten. In 32 px und auf dem TV aus Sofadistanz prüfen. Aktuelle Anforderungen der Cast Console für Name, Grafik, URLs und Metadaten direkt abgleichen. Handy, Ladebild und TV vereinheitlichen.
- [ ] Nach Freigabe Receiver veröffentlichen und auf einem bislang unregistrierten Gerät testen. Kein automatischer öffentlicher Store-Release.

## Verifikation
- [ ] Root: npm ci, npm run test:golf und npm run build. Container starten, HTTP-Status und MIME-Typen für beide HTML-Seiten, Skripte und referenzierte Assets prüfen. Editoren und /__dev/save-course dürfen nicht erreichbar sein.
- [ ] In apps/mobile flutter analyze und flutter test. Signierte Builds auf echten Geräten installieren. PR darf weder deployen noch signieren.
- [ ] Mit ausgeschaltetem Entwicklungsrechner im zweiten Haushalt Dortmund, Sunlit Resort und Tour-Avatar starten. Abschlag, Putt, Lochwechsel und Wiederverbinden ohne Doppelschlag testen. 540p/30-fps-Cap beibehalten. Messungen mit [Geräteabnahme](2026-12-18-abnahme.md) bündeln.
- [ ] Versionen, Gerätetyp, Startprobleme und Rollback-Ergebnis ohne Seriennummern dokumentieren. CHANGELOG aktualisieren, offene Hardwareprüfung nach review, nach Abnahme nach done.

## Übergabe-Notizen
SwingClub bleibt Arbeitsname. Vorschläge sind ungeprüft. Für alle Varianten eine ruhige, statische Silhouette ohne feine Details vorsehen.

| Name | Logoidee | Wirkung |
| --- | --- | --- |
| SwingClub | Ein weißer Schwungbogen formt ein S, der Punkt am oberen Ende ist der Ball. Dunkelgrün und Limette. | Vertraut, betont das gemeinsame Spiel |
| Schwungzeit | Ein Schläger bildet mit seinem Schwungbogen eine kleine Uhr. Petrol und Apricot. | Deutsch, spielerisch, gemeinsamer Abend |
| Sofa Open | Zwei Sofakissen bilden ein Fairway mit kleiner Fahne in der Mitte. Nachtblau und Gelb. | Wohnzimmerturnier mit Augenzwinkern |
| Loftline | Eine einzige ansteigende Flugkurve geht in einen Fahnenmast über. Tannengrün und Creme. | Ruhig, sportlich, reduziert |

Quellen für die Umsetzung: [Cast-Registrierung](https://developers.google.com/cast/docs/registration), [Runner](https://docs.github.com/en/actions/concepts/runners/github-hosted-runners), [Flutter Android](https://docs.flutter.dev/deployment/android), [Flutter iOS](https://docs.flutter.dev/deployment/ios), [interner Play-Test](https://support.google.com/googleplay/android-developer/answer/9845334), [TestFlight](https://developer.apple.com/testflight/).
