# MVP-Backlog und Budget

Eine Runde Stroke Play auf einem eigenen Loch ist der erste durchgehende Spieltest. Die Ziffer gibt die Umsetzungsreihenfolge vor. Aufwand in Personentagen ist eine erste Schätzung für jemanden mit Flutter- und nativer Mobile-Erfahrung, einschließlich Integration und Test. Nach dem Sensorversuch wird neu geschätzt.

| Nr. | Priorität und Ergebnis | Voraussetzung | Abnahme | Tage |
|---|---|---|---|---:|
| 1 | P0 · Machbarkeitsversuche | Testgeräte, Cast-ID und HTTPS | Je Plattform Messdaten mit Zeitstempeln aufzeichnen. Von beiden Plattformen denselben Receiver starten und einen Testpunkt per Nachricht bewegen. Matrix protokollieren. | 2–4 |
| 2 | P0 · Sensorlabor | 1, Sensorzugriff | Live-Kurven, Phasen, reale Rate, Kalibrierung, Handwechsel und Replay. Kontrollierte kurze Schwünge bestehen den Erkennungstest. | 5–9 |
| 3 | P0 · Ein Loch am Telefon | 2 | Abschlag, Annäherung, Putt, Wasserstrafe und Einlochen sind mit denselben Regeln reproduzierbar. Jeder Schläger hat eine unterscheidbare Wirkung. | 4–7 |
| 4 | P0 · Spielbares Loch am TV | 1 und 3 | Start per Cast-Schaltfläche, lesbare Bahn und Score. Trennung und Wiederanmeldung stellen die letzte Balllage wieder her. | 3–5 |
| 5 | P0 · Gemeinsame Runde | 3 und 4 | Zwei bis vier Spieler beenden das Loch abwechselnd im Pass-&-Play. Eingelochte Spieler werden übersprungen. Anschließend spielt eine gemischte Gruppe per QR und Raumcode auf eigenen Geräten. | 5–9 |
| 6 | P0 · Spielgefühl | 2–5 | Einsteiger können nach kurzer Einweisung dosieren. Messwerte, Spielbeobachtungen und freigegebene Geräte werden gemeinsam dokumentiert. | 3–6 |
| 7 | P1 · Mehr Inhalt | bestandene MVP-Abnahme | Zuerst drei eigene Löcher mit kumuliertem Stroke-Play-Ergebnis. Danach 6/9/18 Löcher, Nearest to the Pin, Longest Drive und anspruchsvollere Simulationswertung einzeln erproben. | später schätzen |
| 8 | P2 · Ausbau | stabiler Platzimport und lokaler Betrieb | Vor Import realer Plätze Quellen, Nutzungsrechte, Attribution und Geometriequalität prüfen. Online-Partien, Turniere und Herausforderungen separat planen. | später schätzen |

## Kostenannahmen

| Bereich | Ansatz |
|---|---|
| Entwicklung | P0 zusammen 22–40 Personentage. Beispiel bei 600 € pro Tag ergeben sich 13.200–24.000 € vor Steuern. Gerätebeschaffung und zusätzlicher Aufwand für fehlgeschlagene Hardwareversuche sind gesondert zu kalkulieren. |
| Betrieb | Spielleitung und Gastverbindungen laufen lokal. Für Receiver-Dateien ist statisches HTTPS-Hosting nötig. Für den Pilot sind 0 € zusätzliche Monatskosten bei vorhandenem Hosting mit ausreichendem Kontingent angesetzt. Traffic, Tarifgrenzen und optionale Domain vor Veröffentlichung prüfen. |
| Cast-Entwicklung | Google nennt 5 USD für die Registrierung des Entwicklerkontos. [Cast-Registrierung](https://developers.google.com/cast/docs/registration) |
| Veröffentlichung | Google Play nennt einmalig 25 USD. Apple nennt 99 USD pro Mitgliedsjahr oder den jeweiligen lokalen Betrag. Store-Provisionen bei Verkäufen sowie Steuern separat kalkulieren. [Play Console](https://support.google.com/googleplay/android-developer/answer/6112435) · [Apple Developer Program](https://developer.apple.com/programs/whats-included/) |
| Spieler | Kostenloser Pilot auf vorhandenen Geräten. Für die spätere Veröffentlichung gilt kostenlos oder höchstens 50 € einmalig. Lokale Spielerprofile benötigen kein SwingClub-Konto und kein Abo. |
