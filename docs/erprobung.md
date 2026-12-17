# Testplan und Risikoanalyse

Alle Zahlen in diesem Plan sind vorläufige Abnahmekriterien. Messergebnisse liegen noch aus.

## Durchführung und Entscheidung

| Versuch | Aufbau und Messung | Entscheidung |
|---|---|---|
| Sensorzugriff | Erst je ein Android und iPhone, dann mindestens zwei Android-Hersteller und zwei iPhone-Generationen. Modell, OS, Abtastrate, größte Zeitlücke, Messbereich und Ausfälle je Versuch aufschreiben. Fehlenden Sensor und unterbrochene App simulieren. | Beide Plattformen liefern auswertbare Phasen. Fehlen Pflichtsensoren, zeigt das Labor den Grund und bietet einen manuellen Testschlag. |
| Erkennung | Mindestens sechs Personen, beide Händigkeiten und alle vier Schläger. Pro getesteter Kombination zehn markierte Versuche. Ein Beobachter markiert gewollte Gesten und Abbrüche getrennt. Dazu je Gerät zehn Minuten typische Nebenbewegungen, einschließlich Weiterreichen bei aktiviertem und deaktiviertem Detektor. Kennlinien mit getrennten Personen entwickeln und abnehmen. | Je freigegebenem Modell, Hand und Schläger mindestens 90 % der beabsichtigten Gesten genau einmal erkannt. Höchstens eine Fehlauslösung pro zehn Minuten im scharfen Zustand, keine im gesperrten Zustand. Stichprobengröße mit angeben. |
| Dosierung und Spaß | Jede Person schlägt nach Einweisung fünfmal locker, mittel und kräftig mit demselben Eisen. Reihenfolge mischen. Danach ohne Hilfe putten, Hand wechseln und Wirkung einer Fehlbewegung erklären lassen. | Bei mindestens fünf von sechs Personen steigen die drei persönlichen Medianweiten der Reihe nach. Mindestens vier möchten freiwillig ein zweites Loch spielen. Gründe für Frust protokollieren. |
| Physik | Feste Eingaben und fester Wind. Grenzfälle über Polygonkanten, Wasser, Stillstand, Lochrand und schnellen Putt spielen. Dieselbe Eingabe zweimal durch die Engine laufen lassen. | Gleiche Endlage innerhalb 1 cm im selben Build, endliche Bahn, genau eine Strafe bei Wasser. Sand rollt bei identischem Eintritt langsamer aus als Fairway. |
| TV und Verzögerung | Beide Sender gegen je einen konkreten Android-TV- und Google-TV-Empfänger testen. Je Kombination 30 Schläge nach Kaltstart und Wiederverbindung. Mit einer gemeinsamen Videoaufnahme den lokalen Kontaktindikator und das erste bewegte TV-Bild auswerten. Separat Erkennungsverzug anhand synchron gefilmter Geste und lokalem Indikator abschätzen. | Ziel p95 vom lokalen Indikator zum sichtbaren Ballstart höchstens 250 ms, während des Flugs mindestens 30 Bilder/s auf dem schwächsten freigegebenen TV. Modell, Firmware, Bildmodus, Stichprobe und Zeitauflösung mitveröffentlichen. |
| Zugfolge und Ausfälle | Zwei und vier Profile am selben Telefon, danach iOS- und Android-Hosts mit gemischten Gästen. QR und Code testen. Falschen Spieler, doppeltes Ereignis, verspäteten Schlag, verlorene Bestätigung, Receiver-Neustart und Host-Neustart nach Verbuchung erzwingen. | Pro gültigem Schlag genau eine Buchung. Nach Wiederbeitritt identische Revision, Balllagen, Zug und Score auf allen Geräten. Ein Fremdspieler kann keine Punkte für einen anderen eintragen. |
| Nutzbarkeit | Mit abgelehntem iOS-Lokalnetzzugriff, isoliertem Gast-WLAN, abgelaufenem Code und ausgelastetem Netz spielen. 30 Minuten mit vier Personen testen. | Handlungsfähige Fehlermeldung, lokales Pass-&-Play bleibt erreichbar. Temperatur, Akkuverbrauch und Erkennungsrate vor und nach der Runde protokollieren. |

Vor jedem Versuch ausreichend seitlichen Abstand schaffen, Gerät fest greifen und mit kleiner Bewegung beginnen. Die Kalibrierung soll auch im Sitzen möglich sein. Rohmessreihen für Replay nur mit Einwilligung lokal exportieren und mit Modell, Händigkeit und Detektorversion kennzeichnen.

## Risiken und Reaktionen

| Risiko | Eintritt / Auswirkung (Schätzung) | Frühes Signal und Reaktion |
|---|---|---|
| Achsenabweichung, Drift oder Sensor-Clipping | hoch / hoch | Gespiegelte Schläge, sprunghafte Signale oder Sättigung im Labor. Rahmenumrechnung per bekannten Bewegungen prüfen, neutral neu kalibrieren, verkürzte Gesten und relative Merkmale testen. |
| Putt wird übersehen, Weiterreichen zählt als Schlag | hoch / hoch | Verwechslungen getrennt nach Schläger und Phase auswerten. Explizite Bereitschaft, Putterprofil und Sperrphase zuerst verbessern. Bei verfehlter Abnahme die Inhaltserweiterung verschieben. |
| Telefon rutscht bei kräftigen Gesten | mittel / hoch | Beobachtete Griffkorrekturen oder Ausholen über Schulterhöhe. Maximale Spielstärke früh sättigen, ruhige Einhand- oder Zweihandbewegung erproben, Versuch bei unsicherem Griff abbrechen. |
| Cast-Start, Leerlauf oder langsamer TV | mittel / hoch | Kaltstartfehler, beendete Sitzung oder ruckelnder Flug. Receiver-Protokoll und Bildzeiten prüfen, Bahnpunkte und Szene vereinfachen. Native TV-App erst bei reproduzierbarem, ungelöstem Receiver-Limit bewerten. |
| WLAN verhindert Discovery oder Gastbeitritt | mittel / hoch | QR erreicht Host, Code-Suche findet ihn nicht, oder beide scheitern. Lokale Berechtigung, Bonjour und Client-Isolation getrennt prüfen. Bei isoliertem WLAN auf Pass-&-Play am Host wechseln. |
| Host wird unterbrochen oder beendet | mittel / hoch | ACK fehlt oder Teilnehmer sehen verschiedene Züge. Transaktionswiederholung testen, Runde pausieren, letzten Snapshot laden. Ein dauerhafter Hostverlust beendet die Runde auf den Gästen. |
| Laborwerte überzeugen, Spielgefühl enttäuscht | mittel / hoch | Gute Trefferquote bei schlechter Dosierung oder geringer Wiederholungsbereitschaft. Distanzkennlinie und Rückmeldung mit Einsteigern abstimmen, anschließend erneut mit anderen Personen testen. |
