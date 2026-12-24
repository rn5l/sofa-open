# SwingClub × GolfRange Dortmund (`golf2`)

Unified golf motion-game project combining:
- **Flutter Mobile Controller & Swing Lab (`apps/mobile`, `packages/swing`):** Android + iOS 100 Hz IMU swing detection, calibration, dedicated Swing Lab recording/labeling, and Google Cast sender (default `235C7E4E`, channel `urn:x-cast:us.ludewig.sofaopen.game`; package `us.ludewig.sofaopen`). `8BF2C0C8` (`SwingClub`) and `FE776A46` (`SwingClubParents`) can be selected in app settings.
- **GolfRange Dortmund 3D & Cast TV Receiver (`packages/golf-core`, `apps/web`):** Full 9-hole Par 33 GolfRange Dortmund course (`dortmund.golfrange.de/anlage/platz`), 10-club bag, 3D aerodynamic physics, Wii/Switch Sports-style UI, and TV-safe Cast Receiver.

## Repository Layout

```text
golf2/
├── apps/
│   ├── mobile/          # Flutter Android + iOS controller, Swing Lab, Cast sender
│   └── web/             # Vite + Three.js 9-hole Dortmund game + Cast Receiver (/index.html, /play.html)
├── packages/
│   ├── swing/           # Dart IMU swing detector & calibration
│   └── golf-core/       # Shared TypeScript course, clubs, 3D physics & swing-v2 adapter
├── contracts/           # JSON schemas (swing-v1, swing-v2)
├── tools/               # pull_swings.py, replay_swing.dart, cast_golf_preview.py
├── captures/            # Recorded swing summaries & sensor traces
└── docs/                # Architecture, test plan, backlog
```

## Quick Start

### 1. Web Game & Cast Receiver
```sh
npm install
npm run dev          # Full 9-hole GolfRange Dortmund 3D in browser
npm run build        # Build apps/web/dist (all 4 HTML entries for local dev)
RECEIVER_ONLY=1 npm run build  # Build receiver-only dist (index.html + play.html, no editors)
npm run serve:cast   # Serve Cast receiver locally for App ID 8BF2C0C8 on 0.0.0.0:8765
```

### 2. Flutter Mobile Controller & Swing Lab (Android + iOS)
```sh
cd apps/mobile
flutter pub get
flutter run          # Or flutter run -d <DEVICE_ID>
flutter analyze && flutter test
```

### 3. Swing Logging & TV Preview Tools
```sh
python3 tools/pull_swings.py                       # Pull labeled swings via ADB into captures/
dart tools/replay_swing.dart captures/<file>.json  # Replay capture through packages/swing
python3 tools/cast_golf_preview.py <TV_NAME>       # Smoke-test Cast receiver on TV
```

## Deployment & CI/CD

Automatisierte Receiver- und Mobile-Pipelines (GitHub Actions, Docker/Nginx/GHCR, Portainer, Android/iOS-Betas und Rollback) sind in [docs/deployment.md](docs/deployment.md) dokumentiert.
- Der produktive Cast-Receiver-Einstieg ist `/index.html` (mit eingebettetem `/play.html` Same-Origin-Frame), **kein** `/cast/`-Verzeichnis.
- Browser-Workflow ohne App (z. B. iPhone / MacBook Chrome): TV über `/start.html` starten, QR-Code scannen → öffnet den Flutter-Web-Controller unter `/controller/?room=XXXX` über `/ws`.
- Editoren (`course-editor.html`, `avatar-editor.html`) und `/__dev/*` werden im Receiver-Container nicht ausgeliefert.
