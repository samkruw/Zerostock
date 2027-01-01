# V6 Android-Integrationskandidat

## CONSTITUTION
Kein Live-Zugriff, keine Produktions- oder Pilotänderung, keine Signierschlüssel, keine kostenpflichtigen Ressourcen. Vorhandene Arbeits-App bleibt unverändert.

## SPECIFY / CLARIFY
Eine echte ZeroStock-Verbindung darf das eigene Profil nicht über alte direkte Firebase-RTDB-Pfade laden. Authentifizierte Konten lesen nur ihr minimales Profil vom festen Worker; Lager und Container Track bleiben serverseitig geräte- und rollenabhängig. Native Android-Verbindungen verwenden dieselbe Keystore-Identität, feste Ziele und dieselbe aktuelle Sitzung. Fotos, freie Feldnotizen und Timer bleiben lokal. Ein- und Ausbuchung aus Track nur explizit und genau einmal.

## PLAN / TASKS / ANALYZE
- [x] Read-only Profilpfad im Worker (nur `warehouseV6/users/<verifizierte UID>`; keine Client-UID, keine Berechtigungsvergabe).
- [x] Kandidaten-Client bindet Profilabfrage, Gerätefreigabe, Track- und Lagertransport an echte Auth-Instanz/UID/Sitzungsgeneration. Kein frei konfigurierbarer Zielserver.
- [x] Unbekanntes Gerät kann eigene Anfrage starten; Android-Admin genehmigt und widerruft; Track-Modulfreigabe bleibt zusätzlich erforderlich.
- [x] Produktiver Track-Server lehnt nicht geteilte Jobdaten und Timer ab. Isolierte Lieferungs-/Retourenprobe mit neuer Seriennummer, doppeltem Buchungsversuch und führenden Nullen.
- [ ] Den vollständigen Android-Host mit dem geprüften Kandidaten verbinden, alle verbleibenden direkten Firebase-Lese-/Schreibpfade (Benutzerverwaltung, Zusammenfassung, Lösch-/Archivfunktionen usw.) ersetzen; keine Funktionsverluste oder lokale Datenübernahme ohne Tests.
- [ ] Native Erstadmin-Bestätigung mit echter Firebase-Identität, produktiv signierte Kandidaten-APK und separater Handgerätetest; offline-Berechtigungen, Foto-Erhalt und Wiederholung testen.

## VALIDATE
Nur synthetische Konten, native Signaturen durch P-256-Fix­ture und lokaler Worker. Native Android-Bridge wurde zuvor separat kompiliert (53128184879), ist noch nicht registriert. Der neue Client arbeitet online; Offline-Grant-Verhalten des Produktionshosts bleibt zu implementieren. Kein Produktivstart.
