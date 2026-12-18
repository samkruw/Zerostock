# Offline-Handytest für den Gerätenachweis

## Constitution
Eigene Android-App-ID und Einmalsignatur. Keine Internetberechtigung, echten Konten, Freigaben, Bestandsdaten oder Änderungen an Pilot und Produktion.

## Specify / Clarify
Ein einzelner nativer Signaturdialog bestätigt eine Demo-Herausforderung mit dem hardwaregeschützten Android-Schlüssel. Der Test prüft dieselbe Sitzungswache wie der Firebase-Adapter. Nach einem simulierten Wechsel des Kontos oder einer neuen Anmeldung für dieselbe UID wird ein sonst gültiges Ergebnis verworfen.

## Plan / Tasks / Analyse
- Gemeinsame Sitzungswache für Firebase-Adapter und Offline-Test, ohne Ausnahme für Demokonten im produktiven Adapter.
- Lokaler P-256-Test und Negativfälle für Sitzungswechsel, Ablauf und verlorenen App-Fokus.
- GitHub kompiliert separates nicht-debugbares APK, prüft Manifest, DEX und JS und stellt es kurzzeitig als internes Test-Artefakt bereit.
- Handgerät separat testen. Die echte Firebase-Verbindung, Originalsignatur und Datenübernahme sind nicht Teil dieses Tests.

## Validate
Node-Regressionen, Java-Interoperabilität und APK-Inspektion. Geräteprüfung: «Gerätenachweis testen» → «Handytest starten» → «Test signieren». Name: «ZeroStock Login-Test».
