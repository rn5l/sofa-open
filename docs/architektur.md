# Architektur und Machbarkeit

## Welche Annahmen tragen?

Android stellt Zeitstempel und Bewegungsdaten über das Sensor-Framework bereit. Verfügbarkeit, Wertebereich, Auflösung und tatsächliche Abtastrate sind geräteabhängig. Der Adapter prüft beim Start Beschleunigungssensor, Gyroskop und verfügbare Fusionssensoren. Apple Core Motion liefert bei verfügbarer Gerätebewegung unter anderem Lage, Drehrate und von der Schwerkraft getrennte Beschleunigung. Das ermöglicht einen Gestendetektor auf beiden Plattformen. Die erreichbare Erkennungsqualität ist offen. [Android Sensors Overview](https://developer.android.com/develop/sensors-and-location/sensors/sensors_overview) · [Apple Core Motion](https://developer.apple.com/documentation/coremotion/getting-processed-device-motion-data)

Google dokumentiert native Sender für beide Plattformen, eigene Nachrichtenkanäle und einen HTML5-Receiver. Ein kompatibler Fernseher kann damit die Spielansicht laden, ohne dass Spieler eine TV-App installieren müssen. Voraussetzung für den Versuch sind eine registrierte Receiver-ID, ein registriertes Testgerät, erreichbares HTTPS-Hosting und ein WLAN mit Geräteerkennung. Unter iOS sind Bonjour-Einträge und die Freigabe für das lokale Netz einzuplanen. [Cast-Registrierung](https://developers.google.com/cast/docs/registration) · [Android-Kanal](https://developers.google.com/cast/docs/android_sender/advanced) · [iOS-Kanal](https://developers.google.com/cast/docs/ios_sender/advanced) · [iOS Discovery](https://developers.google.com/cast/docs/ios_sender/permissions_and_discovery) · [Web Receiver](https://developers.google.com/cast/docs/web_receiver/core_features)

## Vom Griff zum Schlag

1. Flutter zeigt Schlägerwahl, Zielpfeil, Händigkeit und Bereitschaft. Die Zielrichtung wird auf dem Bildschirm gewählt. Der Spieler hält das Gerät in einer bequemen Ansprechposition ruhig und führt einmal einen kurzen Probeschwung aus. Daraus entstehen Ruhelage, Rauschpegel, Bewegungsachse und Vorzeichen. Nach Griff- oder Spielerwechsel wird das persönliche Profil bestätigt.
2. Kotlin und Swift liefern zeitgestempelte Messblöcke über einen Flutter-Plattformkanal. Die gemeinsame Dart-Auswertung rechnet Einheiten in rad/s und m/s² um, dreht Messungen ins kalibrierte Bezugssystem und verwendet die gemessenen Zeitabstände. Startversuch bei 100 Hz. Das Labor zeigt reale Rate, Lücken, Achsensignale, Kalibrierstatus und erkannte Phase.
3. Nur im freigegebenen Zug lässt sich die Erkennung scharfschalten. Eine anhaltende Drehung auf der kalibrierten Achse beginnt das Ausholen. Die Umkehr mit ansteigender Gegenrotation beginnt den Abschwung. Die Rückkehr durch das kalibrierte Winkelfenster markiert den virtuellen Kontakt. Hysterese, Zeitfenster und eine Sperre bis zur nächsten Freigabe verhindern Mehrfachzählung. Abbruch, Datenlücke oder Sättigung ergeben sichtbares Feedback und einen neuen Versuch. Der Putter bekommt eigene Fenster für kleine Bewegungen.
4. Drehrate und Bewegungsumfang ergeben eine normierte Stärke. Verhältnis von Aushol- zu Abschwungzeit und relative Drehung am Kontakt beeinflussen Streuung und seitliche Abweichung. Händigkeit wird vor der Merkmalsbildung vereinheitlicht. Der Party-Modus begrenzt Richtungsfehler und erlaubt einen breiteren Tempobereich. Schlägerkopfgeschwindigkeit, reale Schlagflächenstellung und Ballkontakt bleiben unbekannt. Die Haptik setzt erst nach der Ereignisbildung ein.

## Wer führt die Partie?

Das eröffnende Smartphone ist die Spielleitung. Es hält Platz, Regeln, Balllagen, Schlagzahlen und Zugfolge und kann das Loch zunächst direkt in Flutter zeichnen. Im Pass-&-Play wechseln lediglich aktives Spielerprofil und Kalibrierung. Mit mehreren Telefonen sendet jeder Gast seine lokal ausgewerteten Schläge per WebSocket im WLAN an die Spielleitung. Nur diese hält die Cast-Verbindung. Dadurch hängt ein Spielerwechsel nicht vom Wechsel der Cast-Sitzung ab.

Für den Beitritt zeigt der Host einen QR-Code mit lokalem Endpunkt und zufälligem Sitzungsticket. Alternativ findet die App Hosts per Bonjour/mDNS und ordnet den eingegebenen kurzlebigen Raumcode einem gefundenen Raum zu. Ein Code allein löst keine Netzwerkadresse auf. Der Host begrenzt Fehlversuche und Teilnehmerzahl, bestätigt den Beitritt und vergibt ein getrenntes Wiederverbindungsticket. LAN-Transport und die plattformspezifischen Netzwerkfreigaben müssen auf beiden Betriebssystemen bereits im Beitrittsversuch funktionieren. Der Entwicklungsbetrieb setzt ein gemeinsames vertrauenswürdiges WLAN voraus.

Der Host prüft Schema, Sitzung, gebundene Spieleridentität, aktiven Zug und erlaubten Schläger. Für jede angenommene Ereignis-ID speichert er Ergebnis, aktualisierten Spielstand, nächste Zug-ID und aufsteigende Revision in einer lokalen Transaktion. Erst danach bestätigt er den Schlag. Eine Wiederholung derselben ID durch denselben Spieler erhält die gespeicherte Bestätigung, auch wenn inzwischen der nächste Spieler dran ist. Andere Ereignisse für einen verbrauchten Zug werden verworfen. Gäste halten ein unbestätigtes Ereignis bis zur Antwort. Bei Wiederbeitritt liefert der Host einen vollständigen Snapshot. Nach Host-Unterbrechung pausiert die Runde und wird aus dem letzten gespeicherten Stand auf diesem Gerät fortgesetzt.

## Ball und Bildschirm

Ein versionierter Platzdatensatz enthält Loch-ID, Par, Abschlag, Fahne, Lochradius, Begrenzung und Gelände-Polygone in lokalen Metern. Das erste Loch nutzt ein ebenes Höhenmodell. Der Platzvalidator prüft Koordinaten, überlappende Flächenprioritäten und gültige Startlagen. Die Engine bestimmt aus Schlägertabelle, Stärke und Zielwinkel die Startgeschwindigkeit. Sie integriert Gravitation und quadratischen Luftwiderstand mit festem Zeitschritt, optional relativ zum Wind. Beim Bodenkontakt bestimmen Oberfläche und Geschwindigkeit Rückprall und Rollreibung. Fairway und Grün lassen den Ball länger rollen als Rough oder Sand. Wasser kostet im Testregelwerk einen Strafschlag mit Rückkehr zur letzten spielbaren Lage. Beim Putten entfällt die Flugphase. Ein langsames Überqueren des Lochradius locht ein.

Die Engine berechnet Endlage und eine kompakte Folge zeitgestempelter Bahnpunkte. Der Receiver interpoliert sie lokal in Canvas 2D mit perspektivischer Projektion. Eine Zielmarke, ein Ballschatten und die Restdistanz machen Flug und Landung lesbar. Über den Kanal `urn:x-cast:com.swingclub.game` kommen versionierte Snapshots und Schlagresultate mit Revision, Spieler, Bahn und Endzustand. Der Receiver quittiert seine Revision, überspringt Duplikate und fordert bei einer Lücke den aktuellen Stand an. Nach Neustart genügt der Snapshot mit Balllage, Punktestand und aktivem Spieler. Die laufende Animation kann dabei entfallen. Der Host schaltet den nächsten Schlag nach der vorgesehenen Animationsdauer frei.

## Vorgesehene Projektstruktur

Die Verträge liegen bereits im Repository. Die folgenden Implementierungsmodule entstehen mit dem jeweiligen Backlog-Eintrag.

```text
apps/mobile/lib/          Flutter-Ansichten, Sensorlabor, Lobby, Zugsteuerung
apps/mobile/android/      Kotlin-Adapter für Sensoren, Cast und Discovery
apps/mobile/ios/          Swift-Adapter für Core Motion, Cast und Discovery
packages/swing/           Dart-Detektor, Kalibrierung, Replay
packages/game/            Dart-Physik, Regeln, Platzformat
packages/session/         Host, lokaler Transport, Persistenz, Wiederbeitritt
apps/receiver/            TypeScript, Cast Application Framework und Canvas
courses/                  eigene versionierte Löcher und Schlägertabellen
contracts/                Nachrichtenverträge und Beispielereignisse
tests/fixtures/           freigegebene Messreihen und erwartete Ereignisse
docs/                     Planung und spätere Messberichte
```

## Vertrag des Schwungereignisses

Version 1 beschreibt genau einen erkannten Kontakt. Alle Winkel sind Grad. Der Zielwinkel läuft von der positiven Platz-Längsachse im Uhrzeigersinn, positive Abweichung bedeutet rechts vom Ziel aus Sicht des Spielers. Die Stärke reicht von 0 bis 1 und bezieht sich auf den gewählten Schläger. Phasendauern stammen von derselben monotonen Sensoruhr. Eine UTC-Synchronisation zwischen Telefonen ist dafür entbehrlich. Die Detektorversion ermöglicht den Vergleich von Spieltests. Grenzwerte im Schema dienen der Eingabevalidierung. Die engere spielerische Kennlinie wird im Versuch festgelegt. Neue inkompatible Verträge erhalten eine neue Protokollversion.

Version 2 ergänzt `sideSpin` zwischen −1 (Linkskurve) und +1 (Rechtskurve). Im Sensorlabor bestimmt die über den Schwung aufsummierte Längsdrehung den Startwinkel. Für den Spin zählt die geglättete Drehrate im Abschwung nahe dem Kontakt. So kann eine Gegenbewegung den Startwinkel ausgleichen und trotzdem eine Kurve ergeben. Beim Putter ist der Seitenspin null. Die Kurve im Meter ist eine schematische Vorschau. Für frühere Ereignisse nach Version 1 entspricht die Vorschau einem neutralen Spin.
