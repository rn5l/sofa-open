---
status: done
owner: antigravity
created: 2026-12-22
completed: 2026-12-22
touches:
  - apps/web/vite.config.ts
  - apps/web/play.html
  - apps/web/src/styles/main.css
  - apps/web/src/main.ts
  - apps/web/src/input/SwingInputManager.ts
  - apps/web/course-editor.html
  - apps/web/src/editors/courseEditor.ts
  - apps/web/avatar-editor.html
  - apps/web/src/editors/avatarEditor.ts
  - CHANGELOG.md
---

# Desktop-Mehrspieler, Editor-Usability, Performance & Code-Aufräumen

## Ziel
1. Desktop-Modus um vollständige Mehrspieler-Einrichtung (1–8 Spieler im Wechsel mit Name, Farbe, Abschlag Mann/Frau und Handicap — analog zur Flutter-App inkl. `localStorage`-Persistenz) erweitern.
2. Desktop-HUD & Menü aufräumen, komplett auf Deutsch vereinheitlichen und Usability-Fehler beheben (sichtbare Schläger-Stepper, korrigierte Tastaturhinweise, größeres Drag-Pad).
3. Saubere Build-Trennung zwischen deploytem Gaming-UI (`RECEIVER_ONLY=1`) und lokalem Modus inkl. Editoren (`__LOCAL_TOOLS__`).
4. Course Editor und Avatar Editor visuell beruhigen, klar strukturieren, auf Deutsch vereinheitlichen und mit Tastaturkürzeln sowie besserem Feedback ausstatten.
5. Unnötige Dauer-Render-Last in beiden Editoren auf On-Demand-Rendering umstellen und im Spiel-Loop unnötige DOM-Queries reduzieren.

## Checkliste
- [x] Desktop-Mehrspieler-Editor im Menü (`play.html`, `main.ts`, `main.css`) mit `localStorage`-Persistenz und Rundenlänge
- [x] Deutsches Desktop-HUD, korrigierte Hints, sichtbare Schläger-Pfeile, größeres Drag-Pad & CSS-Bereinigung
- [x] Trennung Deploy vs. Lokal via `__LOCAL_TOOLS__` (`vite.config.ts`, `play.html`, `main.ts`)
- [x] Performance: cached Dialog-Refs in `main.ts`, On-Demand-3D-Rendering + `devicePixelRatio`-Cap in `courseEditor.ts` & `avatarEditor.ts`
- [x] Course Editor UI/UX neu strukturiert (`course-editor.html`, `courseEditor.ts`) inkl. Shortcuts (`Cmd/Ctrl+Z/Shift+Z/S`, `Esc`, `F`)
- [x] Avatar Editor UI/UX neu strukturiert (`avatar-editor.html`, `avatarEditor.ts`) inkl. 2-Spalten-Farbraster & aktiven Pose/Kamera-Zuständen
- [x] Verifikation (`npm run test:golf`, `RECEIVER_ONLY=1 npm run build`, `npm run build` + Browser-Check auf 941×939)
- [x] `CHANGELOG.md` aktualisieren, Plan abschließen, sauber committen

## Übergabe-Notizen
- Uncommittete Nutzeränderungen in `apps/web/src/avatar/avatarConfig.json`, `design_goal/`, `generated_images/` und `plans/review/2026-12-21-tour-pro-polish-default-deploy.md` blieben unangetastet.
- Cast-Protokoll (`golf-cast.js`, `receiver.js`, `cast_game_bridge.dart`, `contracts/`) blieb unverändert.
