# ZeroStock: isolierter Online-Feldtest

Status: vorbereitet, nicht bereitgestellt. Der bisherige Pilot und die produktive App werden nicht verändert. Nur synthetische Daten (TEST-400, 0400, 0401), keine Migration, kein Echtdaten-Import, kein Upgrade und keine Zahlungsmethode.

## Getrennte Ressourcen
- Firebase-Projekt `zerostock-v6-pilot-field26`, Spark, Realtime Database in Belgien, E-Mail/Passwort. Keine Analytics- oder Gemini-Funktion. Die Projekt-ID, Datenbank-URL und Worker-Origin stimmen exakt mit `warehouse-field.mjs` überein.
- Cloudflare Workers Free: eigener Worker `zerostock-v6-pilot-field26`, keine Preview-URLs und kein Logging. Bereitstellung nur anhand `wrangler.field.toml`, niemals anhand der Pilotdatei. Eigenes Dienstkonto nur aus dem Feldtestprojekt, keine Schlüssel in GitHub oder APK. `/healthz` prüft Routing und Konfiguration, aber keine Firebase-Anmeldung.
- Datenbankregeln `field-database.rules.json`: keine Client-Schreibrechte, auch nicht für Administratoren. Nur Lager- und Profil-Leseansichten für bekannte Testkonten. Gerätefreigabe, Vorgänge und Buchungen ausschliesslich über den signierenden Worker. Erstes Test-Adminkonto und sein öffentlicher Geräteschlüssel werden manuell in der neuen Umgebung eingetragen, keine offene Bootstrap-Route.

## Vor dem Handytest
1. Freigabe für neue Projektressourcen einholen; Spark und Workers Free verifizieren.
2. Datenbank gesperrt erstellen, Regeln veröffentlichen und synthetische Ausgangsdaten mit einem getrennten Adminzugang eintragen. Worker-Verbindung ohne Freigabe prüfen; keine produktiven Konto- oder Lagerschlüssel nutzen.
3. APK separat identifizieren und signieren; erst nach verifiziertem Firebase-Setup die neue Firebase-Konfiguration und die fest gebundenen Worker-Routen einsetzen. Für Gerätefreigabe den separaten Android-Keystore-Namensraum des Feldtestpakets nutzen. Direkte Lagerbearbeitung und Import im Feldtest ausblenden, nicht freischalten.
4. Anmeldung und einmalige Freigabe auf zwei Geräten. 0400 auf A ausbuchen und auf B prüfen, Retoure 0401 auf B einbuchen und auf A prüfen. Das Datum korrigieren und den gemeinsamen Bestand 1 → 0 → 1 sowie genau zwei Journaleinträge prüfen. Datei nur lokal; neuer Mailentwurf muss kleine JPG-Anhänge erhalten.
5. Rücknahme der Freigabe prüfen; bestehende APKs und Produktivdaten bleiben unverändert. Keine Produktionsumschaltung aus diesem Feldtest heraus.
