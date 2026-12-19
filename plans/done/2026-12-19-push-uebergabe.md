---
id: 2026-12-19-push-uebergabe
status: done
owner: Codex
areas: [meta, web, mobile]
touches: [CHANGELOG.md]
depends_on: []
---

# Sofa Open auf GitHub veröffentlichen

## Ziel & Motivation
Das freigegebene Wappen und den Namen für den Cast-Receiver und die Smartphone-App veröffentlichen. Das Wappen ist final. Keine Neugestaltung nötig.

## Scope / Nicht-Scope
- Original unter `/Users/malte.ludewig/Development/antigravity/golf2`. Lokaler Git-Index war schreibgeschützt. Dort liegen die Änderungen weiterhin uncommitted. Kein Reset, Clean oder pauschales Staging.
- Separate, saubere Arbeitskopie unter `/tmp/sofa-publish.FE0Iyw`. Temporäres Verzeichnis, kann nach Neustart verschwinden.
- Vorbereiteter Commit `25c9a508aa2a7978e24ebd304050029f926bef6a` auf main. Enthält 36 Dateien mit Branding, SVG, PNGs, App-Texten, Widget-Test, Icon-Entwurfsblatt und Dokumentation. Keine Workflow- oder Serveränderungen. Andere Entwurfsblätter bleiben lokal.
- Beim letzten Abruf stand [GitHub main](https://github.com/rn5l/sofa-open/tree/main) auf dem direkten Elterncommit `518e9b92de115e33468796e7bf75c9fedb42f4c5`. Der Push wurde durch die automatische Freigabeprüfung wegen Umfang und möglichem Produktivdeployment abgelehnt. Kein Deployment dieses Commits gestartet. Diese Übergabe ist keine zusätzliche Freigabe.

## Schnittstellen & Protokoll
Cast-ID, Paketnamen und Protokoll bleiben unverändert. Push auf main löst Receiver-Workflow mit möglichem Portainer-Redeploy sowie Mobile-CI aus. Keine Beta-Tags oder Store-Releases.

## Arbeitsschritte
- [x] Arbeitskopie, Remote, Elterncommit und alle 36 Dateien gegen Original geprüft.
- [x] AGENTS.md und aktive Pläne lesen. Vor Veröffentlichung explizite Bestätigung für den konkreten Main-Push inklusive automatischem Deployment klären. Keine Sperren umgehen.
- [x] Arbeitskopie und aktuellen Remote-Stand erneut prüfen.

```sh
cd /tmp/sofa-publish.FE0Iyw || exit 1
git status -sb
git remote get-url origin
git log -1 --format='%H %P %s'
git diff --stat HEAD^ HEAD
git diff --check HEAD^ HEAD
git ls-remote origin refs/heads/main
```

- [x] Wenn bereits veröffentlicht, nur verifizieren. Bei abweichendem Stand Änderungen abgleichen. Kein Force-Push. Falls die temporäre Kopie fehlt, Änderungen im Original mit [Branding-Plan](2026-12-19-sofa-open.md) abgleichen. Nur das dort genannte Entwurfsblatt aufnehmen.
- [x] Bei passendem Stand und erteilter Freigabe ausschließlich den geprüften Commit regulär auf origin/main pushen.

## Verifikation
- [x] Voll- und Receiver-Build, Icongrößen, Flutter-Analyse und 24/24 Tests nach finalem Icon-Export sowie Golf-/Cast-Tests erfolgreich.
- [x] GitHub-SHA, [Actions](https://github.com/rn5l/sofa-open/actions) für Receiver und Mobile sowie Portainer-Schritt prüfen. Bei übersprungener Live-Prüfung unter der konfigurierten Receiver-URL version.json mit der veröffentlichten SHA vergleichen. Keine Secrets ausgeben.
- [ ] Sichtprüfung auf TV und Smartphone bleibt im Branding-Plan offen.

## Übergabe-Notizen
Der vorbereitete Commit enthält diese spätere Übergabe nicht. Nach Erfolg den weiterhin geänderten Original-Checkout separat und ohne Verlust lokaler Arbeit abgleichen. CHANGELOG aktualisieren und Plan abschließen.

- Push am 2026-12-19 erfolgreich: `518e9b9..25c9a50` auf `rn5l/sofa-open/main`. GitHub Actions: Receiver 50481247384, Mobile 50481247625.

- Beide Actions erfolgreich. Portainer HTTP 204; der Receiver-Workflow bestätigte `25c9a508aa2a7978e24ebd304050029f926bef6a` in `version.json` beim zweiten Versuch. Die spätere Live-Version `e05e6114f61b5b8154dedffe617100ee96953933` enthält den Branding-Commit. Original-Checkout wurde ohne Verlust lokaler Entwürfe abgeglichen.
