# SwingClub Sensorlabor

Die Flutter-App liest Drehrate und Beschleunigung über das native Plugin sensors_plus. Die Auswertung läuft lokal. Das Diagramm zeigt die letzten 180 Gyroskop-Messungen in Geräteachsen. Die grüne Linie steht für X, die orange für Y und die blaue für Z. Der Detektor verwendet für die Schlagwertung die Richtung der Kalibrierbewegung.

## Ausführen

Aus diesem Ordner mit dem zur Projektdatei passenden Flutter Stable (Dart 3.14), eingerichtetem Android-SDK oder Xcode und einem verbundenen Smartphone:

```sh
flutter pub get
flutter devices
flutter run
```

Bei mehreren Zielen das Gerät mit `flutter run -d GERÄTE_ID` auswählen. Auf dem iPhone kann die Auswahl eines Entwicklungsteams für die Signierung in Xcode erforderlich sein.

1. Schläger und Händigkeit wählen. **Sensoren starten** antippen und das Telefon etwa eine Sekunde ruhig halten.
2. Nach der Aufforderung langsam ein Stück in Ausholrichtung drehen. Sobald die Anzeige wechselt, zur Grundhaltung zurückkehren.
3. **Probeschwung starten** antippen, kurz ausholen und kontrolliert zurückschwingen. Der Balken zeigt beim Ausholen die erreichbare Stärke. Der Pfeil zeigt die geschätzte Richtung relativ zur gestrichelten Ziellinie. Nach dem Kontakt bleiben die gewertete Stärke und die Richtung bis zum nächsten Versuch ablesbar. Die Phasendauern stehen unter dem letzten Schlag. Das Sensorfeld zeigt die drei Achsen direkt neben dem Meter. Eine Drehung um die Längsachse im Abschwung erzeugt geschätzten Seitenspin. Die Vorschau startet im ermittelten Winkel und krümmt sich in Spinrichtung. Beim Putten bleibt die Linie gerade. Die Zielrichtung des Labors ist fest auf 0° gesetzt.
4. Erneut freigeben oder bei geändertem Griff neu kalibrieren. **Ereignis kopieren** übernimmt das letzte SwingEvent als JSON in die Zwischenablage. Ein Wechsel in den Hintergrund beendet die Messung.

## Prüfungen

```sh
flutter analyze
flutter test
```

Die Tests speisen synthetische Messreihen in denselben Detektor wie die App ein. Für die Beurteilung von Griffen, Putterbewegungen und Dosierbarkeit gilt der [Gerätetestplan](../../docs/erprobung.md).

## Vollschwung einstellen und auswerten

Die Ruhephase schätzt den Gyroskop-Offset. Die folgende kurze Rotation legt die positive Ausholachse fest. Beim Probeschwung integriert der Detektor die Drehrate auf dieser Achse. Der höchste erreichte Winkel bestimmt die Ausholreserve relativ zur persönlichen Referenz. Die mittlere Abschwunggeschwindigkeit bestimmt, wie viel dieser Reserve als Schlagstärke ankommt.

Unter **Vollausschlag bei …°** lässt sich der Zielwinkel einstellen. Alternativ einen bequemen vollen Probeschwung ausführen und **Als meinen Vollschwung übernehmen** wählen. Die App speichert Referenzen je Händigkeit, getrennt für Putts und die übrigen Schläger. Startwerte für die Erprobung sind 110° und 23° beim Putter.

**Testprotokoll kopieren** exportiert die letzten 200 gültigen Schwünge als JSON. Jeder Eintrag enthält den ungekürzten Ausholwinkel, die beim Versuch aktive Referenz, das Ergebnis und die Markierung für bewusst übernommene Vollschwünge. Für die spätere Auswertung mehrere komfortable Vollschwünge pro Person markieren. Je Person und Schlägergruppe zuerst den Median der markierten Winkel bilden, anschließend die Verteilung dieser persönlichen Werte vergleichen. Gewöhnliche Probeschwünge dienen zum Prüfen der Dosierung.

## TV-Test und Trainingsbeispiele

Der Entwicklungsreceiver wird im WLAN vom Mac ausgeliefert. Im Projektstamm mit der in der Cast-Konsole eingetragenen LAN-Adresse starten:

```sh
python3 -m http.server 8765 --bind 192.168.3.50 --directory apps/receiver
```

Der Mac muss für den Test wach bleiben. Der BRAVIA benötigt Zugriff auf den Mac und das Google-Cast-Framework. Der unveröffentlichte Custom Receiver 8BF2C0C8 benötigt ein in der Cast-Konsole freigeschaltetes Testgerät. Für den lokalen Test in der App unter **Einstellungen** von **SofaOpen (Live)** auf **SwingClub (Lokal)** wechseln und **Fernseher verbinden** wählen. Nach dem Verbindungsaufbau zeigt der TV den aktuellen Bedienhinweis und den letzten Schlag. Während des Ausholens aktualisiert sich die Ausholreserve live. Beim Kontakt erscheinen gewertete Stärke, Richtung und Spin. **TV-Anzeige bestätigt** bedeutet, dass der Receiver die Nachricht verarbeitet und quittiert hat.

Vor dem Schwung die geplante Stärke wählen. Nach dem Kontakt eine Trainingsaufnahme unter **Guter Schwung · Anzeige passt**, **Guter Schwung · Anzeige weicht ab** oder **Eigener Schwung misslungen** speichern. Die Datei enthält Zeitstempel relativ zum Beginn, drei Gyro- und drei Beschleunigungsachsen bis zum erkannten Kontakt, Kalibrierung, Zielstärke, Ergebnis und Urteil. Unbemerkte oder verworfene Gesten werden in diesem Stand nicht als Beispiele erfasst. Alte Schlagprotokolle enthalten nur die Auswertung.

**Trainingsdaten als Datei teilen** öffnet die Systemfreigabe. Beim verbundenen Android-Debuggerät holt der Mac mit `python3 tools/pull_swings.py` aus dem Projektstamm die Daten direkt nach `captures/`. Ein erneuter Abruf aktualisiert vorhandene Ereignisse anhand ihrer ID. Eine gespeicherte Aufnahme kann mit `dart tools/replay_swing.dart captures/swing-example-….json` durch den aktuellen Detektor laufen.
