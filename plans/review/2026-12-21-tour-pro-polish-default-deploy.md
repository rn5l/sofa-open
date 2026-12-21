---
id: 2026-12-21-tour-pro-polish-default-deploy
status: review
owner: Antigravity
areas: [web, mobile]
touches: [apps/web/src/avatar/tour/TourProGolfer.ts, apps/web/src/avatar/GolferAvatar.ts, apps/web/src/packs/stylePacks.ts, apps/web/src/main.ts, apps/web/play.html, apps/web/avatar-editor.html, apps/web/src/editors/avatarEditor.ts, CHANGELOG.md]
depends_on: []
---

# Tour Pro 360°-Feinschliff, Geschlechter-Outfits, Default-Umstellung, Handy-Install & Deploy

## Ziel & Motivation
Alle Befunde aus dem 360°-Review von `Tour Pro · Seamless Comic` beheben, eigenständige Standard-Outfits pro Geschlecht einführen, `Tour Pro` als Default aktivieren, die App auf dem Pixel 11 Pro aktualisieren und den aktuellen Stand per Push auf `main` deployen.

## Arbeitsschritte
- [x] 360°-Browser-Audit durchgeführt (14 Winkel/Posen)
- [x] `TourProGolfer.ts`: Haar-/Nacken-/Visor-/Cuff-/Skort-/Finish-/Ball-Feinschliff
- [x] Geschlechter-Standard-Outfits & `tour-pro` als Default (`GolferAvatar.ts`, `stylePacks.ts`, `main.ts`, `play.html`, `avatar-editor.html`, `avatarEditor.ts`)
- [x] Browser-Nachprüfung der korrigierten Winkel, Outfits, `Finish`-Pose & `play.html`
- [x] `npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, `npm run build`
- [x] `CHANGELOG.md` ergänzen, Plan nach `plans/review/`, sauber committen
- [ ] Profile-APK bauen & per `adb install -r` auf Pixel 11 Pro installieren
- [ ] `git push origin main` (Receiver-Deploy) und Workflow-Start prüfen

## Verifikation
- [x] `npm run test:golf` (108 Carry-Fälle, 0 m Fehler, 8/8 Webtests)
- [x] `RECEIVER_ONLY=1 npm run build` (`709,96 kB` gzip)
- [x] `npm run build` (inkl. `avatar-editor.html` & `course-editor.html`)
- [x] Browser-Sichtprüfung ohne Konsolenfehler
- [ ] TV-Cast-Sichtprüfung mit neuem Default-Avatar nach Deploy
