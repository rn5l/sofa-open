---
id: 2026-12-20-rundenlaenge
status: review
owner: Codex
areas: [mobile, web, protocol, tools]
touches: [apps/web/course-editor.html, apps/web/avatar-editor.html, packages/golf-core/src/course/dortmundCourse.ts, apps/mobile/lib/course_banner.dart, apps/web/index.html, apps/web/play.html, apps/web/src/packs/stylePacks.ts, apps/web/src/avatar/GolferAvatar.ts, apps/web/src/avatar/tour/TourGolfer.ts, apps/web/src/avatar/tour/model.ts, packages/golf-core/src/course/dortmund.course.json, apps/mobile/lib/play_controller_page.dart, apps/mobile/lib/cast_game_bridge.dart, apps/mobile/test/play_controller_test.dart, apps/mobile/test/players_test.dart, apps/web/src/main.ts, apps/web/src/roundSave.ts, apps/web/src/ui/ScorecardView.ts, apps/web/src/audio/SoundEngine.ts, apps/web/public/abendrunde.m4a, apps/web/public/golf-cast.js, apps/web/test/cast.test.cjs, apps/web/src/styles/main.css, tools/abendrunde.py, contracts/cast-game-protocol.md, CHANGELOG.md]
depends_on: []
---
# Rundenlänge, Controller und Musik
## Ziel & Motivation
Freie Rundenlängen, entspannte TV-Musik und bessere Daumenbedienung.
## Scope / Nicht-Scope
Bestehende Plätze und Modi, keine neue Physik.
## Schnittstellen & Protokoll
Rundenposition, Länge und Startloch in Status und Spielstand. Musikschalter.
## Arbeitsschritte
- [x] Rundenfolge und Scorekarten
- [x] Controller und Startseite
- [x] Musik komponieren und integrieren
- [x] Kursname, Abendlicht, Avatar-Detail und Live-Takt (Erweiterung durch Nutzer)
## Verifikation
- [x] npm run build und npm run test:golf
- [x] flutter analyze und flutter test
- [ ] Ton, Spielstand und Bedienung am TV prüfen
## Übergabe-Notizen

Rundenposition und Platzloch bleiben getrennt. Alte Speicherstände nutzen die ursprüngliche Platzfolge. Tageslicht und neun Löcher bleiben Standard, Musik beginnt leise. Im beschleunigten lokalen Receiver ab Loch 8 über 18 Löcher inklusive Wiederaufnahme und über drei Löcher mit Golden Hour und Musikwechsel geprüft. Autoplay im isolierten Browser erlaubt. Am Gerät noch Licht, Ton, maximale Spielerzahl sowie tatsächliche Latenz und Bildrate prüfen.
