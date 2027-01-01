# V6 Browser-Serverkandidat

## CONSTITUTION
Nur isolierte Quellen und synthetische Tests. Kein Deployment, keine Live-Konten, kein Produktionsbestand, keine Änderung an Pilot oder kostenpflichtigem Tarif.

## SPECIFY / CLARIFY
Der spätere Browser muss Lagerdaten aus demselben geschützten Warehouse-V6-Bestand wie Android lesen und buchen. Der Browser bleibt dem freigegebenen Android-Admin unterstellt. Keine Browser-Track-Funktionen; keine automatische Konto- oder Gerätefreigabe. Browserzugriff standardmässig gesperrt, zusätzlich nur auf die feste Worker-Origin begrenzt. Kein öffentlicher Pilotpfad und keine direkte RTDB-Schreibmöglichkeit.

## PLAN / TASKS / ANALYZE
1. Teste vor Implementierung die fehlende Browserroute mit einem lokalen simulierten atomaren RTDB-Repository und echten P-256-Signaturen.
2. Binde den bestehenden kontrollierten Browser-Buchungsdienst mit separatem Pfad und einem zusätzlichen, standardmässig gesperrten Schalter ein. Android-Admin-Freigabe und Widerruf bleiben gemeinsame Transaktionen. Android- und Browser-Protokolle sowie Origins dürfen sich nicht vermischen.
3. Prüfe unbekanntes Gerät, explizite Freigabe, Listen/Buchung, Rücklesung via Android, Widerruf zwischen Challenge und Commit, wiederholte Buchung, falsche Origin, falsche Plattform und gesperrte Umgebung.
4. Führe alle vorhandenen lokalen Offline-Regressionen erneut aus.

## VALIDATE
Der Test beweist nur die Serverkandidatenlogik mit Testdaten. UI/echte Firebase-Browseranmeldung, signierter Android-Build, native produktive Geräteidentität und getrennte reale Geräteabnahme bleiben offene Freigabekriterien. Der Worker bleibt gesperrt; keine Änderung an wrangler.production.toml.
