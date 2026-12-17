---
id: YYYY-MM-DD-kurzname
status: backlog # backlog | active | review | done
owner: unassigned
areas: [] # z. B. [golf-core, web, mobile, protocol, tools]
touches: [] # Erwartete geänderte Dateien zur Konflikterkennung
depends_on: []
---

# Kurztitel des Plans

## Ziel & Motivation
Kurze Beschreibung (2–3 Sätze), welches Problem gelöst oder welches Feature gebaut wird und warum.

## Scope / Nicht-Scope
- **Im Scope:** ...
- **Nicht im Scope:** ...

## Schnittstellen & Protokoll
- Änderungen an `contracts/cast-game-protocol.md` oder `contracts/swing-v*.schema.json`? (falls nein: `Keine.`)

## Arbeitsschritte
- [ ] Schritt 1
- [ ] Schritt 2
- [ ] Tests & Verifikation ausführen
- [ ] `CHANGELOG.md` ergänzen und Plan verschieben

## Verifikation
- Automatisch (betroffene Gates aus `AGENTS.md`):
  - [ ] `npm run test:golf`
  - [ ] `npm run build`
  - [ ] `cd apps/mobile && flutter analyze && flutter test`
- Manuell (falls Hardware/TV/Sensorik betroffen):
  - [ ] Beschreibung für TV-/Handy-Abnahme vor Verschiebung von `review/` nach `done/`

## Übergabe-Notizen
- Feststellungen, Risiken, offene Punkte für den nächsten Agenten oder Reviewer.
