# V6: Daten nach Update und Rückfall

## Constitution
Nur synthetische Aufträge und Fotos, SQLite-Labordaten, kein Livekonto oder Zugriff auf Pilot/Produktion. Keine APK signieren, installieren oder veröffentlichen.

## Specify / Clarify
Die alte veröffentlichte V5.3.4 ist ein Startpunkt für ein APK-Update, aber kein Container-Track-Datenleser. Ein funktionsfähiger Rückfall muss auch Fotos und Aufträge lesen, die erst nach dem Update angelegt wurden. Getestet wird daher zusätzlich der lokale Export mit einem bekannten V6-Leser, ohne sein Netzwerk zu aktivieren.

## Plan / Tasks / Analyze
- [x] V5.3.4-Quelle und V6-Pilotquelle auf exakte Commits fixieren.
- [x] Alten V6-Leser → V6-Kandidat → alten V6-Leser über dieselbe neu geöffnete SQLite-Datei prüfen. Je ein echtes synthetisches JPG vor und nach dem Kandidaten schreiben; Nummern mit führenden Nullen, exportierte JPG-Bytes und Auftragsdatei vergleichen.
- [x] Zweites Demokonto darf weder die beiden Aufträge noch die Warteschlange sehen. Der Wiederholungsversuch nach simulierter unterbrochener Antwort behält Ereignis-ID und Inhalt; Testdienst wendet das Ereignis einmal an.
- [ ] Native Android-Dateiablage, Kamera, Android-Share und echte Installation auf einem isolierten Gerät nachprüfen. V5 allein ist kein geprüfter Rückfall für V6-Fotos. Keine neue produktive Rückfall-APK freigeben, bevor der native Export- und Datentest bestanden ist.

## Validate
Node mit SQLite; der native Dateizugriff und der Server sind Laborschnittstellen. Der Test bestätigt die Daten- und Archivmodule, aber keine produktive Firebase-Buchung, Gerätesignatur, APK-Installation oder UI-Abnahme.
