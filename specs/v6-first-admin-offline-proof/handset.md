# Physischer Offline-Handytest
- Eine separat signierte Vorschau mit eigener Paket-ID; keine produktive APK, Anmeldung, Freigabe, Datenübernahme oder Netzberechtigung.
- Ein Testknopf nutzt eine frische Zufallsanfrage, bestätigt nativ, prüft den Nachweis lokal gegen den angezeigten Gerätefingerabdruck und verifiziert die Ablehnung nach Ablauf. Keine Daten müssen kopiert oder gesendet werden.
- Eine positive Meldung weist einen auf diesem Gerät erzeugten hardwaregeschützten Keystore-Nachweis nach; sie ersetzt weder den unabhängigen Betreiberlauf noch die echte Admin-Freigabe.
- GitHub Actions baut, signiert und überprüft die separate Installationsdatei. Der Benutzer bekommt die APK privat in ChatGPT; der GitHub-Build aktualisiert keine App, keinen Worker und kein Firebase.
