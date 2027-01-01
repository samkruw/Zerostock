# ZeroStock V6 geschützter Web-Workspace

## CONSTITUTION
Gleicher bestehender ZeroStock-Auftritt (Original workspace.css, Inter/Original-Warehouse-Foto/Icons). Browser-Gateway bleibt separat aktiviert und im Deployment gesperrt. Keine direkte RTDB-Schnittstelle, keine geheimen Schlüssel im Browser, keine echte Anmeldung/Produktivänderung. Sämtliche Lagerdaten werden erst nach freigegebener Browser-Identität und authentifizierter Rolle geladen. Kunden bekommen nur aggregierte Planung.

## SPECIFY / CLARIFY / PLAN / TASKS / ANALYZE
- [x] Vollständiger Mitarbeiter-Lese-Snapshot am vorhandenen signierten Browser-Warehouse-Endpoint, ausschliesslich im Produktionskandidaten. Aktive Artikel inkl. Serienstatus/Materialliste und letzte 200 Journalzeilen. Kunden auch mit gültigem Gerät ausgeschlossen. Atomare mutierende Browserbuchung unverändert.
- [x] Dashboard, Filter und Artikelbestand, Serienliste, QR-Regalschild drucken/PNG, manuelle Code-/Browserkamera-Suche (BarcodeDetector, wie bisher mit manueller Fallback-Suche), Konfigurationen, rechnerischer Planner, Journal, Bestandswarnungen und lokaler CSV-/Excel-Export mit führenden Nullen als String in Excel. UI-Feldnotizen/Gegenstelle/Referenz in der normalen signierten Lagerbuchung. Kein automatischer Upload oder E-Mail.
- [x] Originale CSS- und Bild-/Schriftdateien im festen Asset-Allowlist der Worker-Route. PWA-Manifest und Netzwerk-only Service Worker ohne private Cache-Daten; kein Offline-Web-Lagerzugriff nach Widerruf. Browser-Identität und günstiger Versions-Poll bleiben erhalten. Anmeldung inkl. expliziter Passwort-Reset-Aktion.
- [x] Lokale Regeln und Asset-Prüfungen, erweiterter Chromium-Test vorbereitet. qrcodejs 1.0.0 (MIT, bestehender alter ZeroStock-Provider), npm-Paket SHA512 sha512-67rj3mMBhSBepaD57qENnltO+r8rSYlqM7HGThks/BiyDAkc86sLvkKqjkqPS5v13f7tvnt6dbEf3qt7zq+BCg==, lokal eingebunden ohne CDNs, MIT-Lizenz mit ausgeliefert.
- [x] Browser-Stammdaten-/Konfigurationsbearbeitung/Archivierung und Snapshot-Backup für bereits freigegebenen Admin mit gleicher signierter Challenge, aktueller Rollen-/Geräteprüfung und Revisions-/Abhängigkeitsprüfung zurückgeführt. Mitarbeiter/Kunden dürfen nicht administrieren. Erstaufnahme und Geräte-/Benutzeradministration absichtlich zunächst Android-Admin (keine stillen Änderungen der bestehenden Freigabepolitik).
- [x] Zweisprachige Web-UI (DE/EN) mit Sprachumschalter, vorhandener ZeroStock-Terminologie, übersetzten Kernansichten, Buchungs-/Freigabemeldungen und lokal gespeicherter Sprachpräferenz; keine Übersetzung von Artikel-/Auftragsdaten. Native App unverändert zweisprachig.
- [ ] Reale PWA-Installation/Browserkamera und Upgrade auf Android mit echter Firebase-Anmeldung, Daten, Signatur und vollständiger Geräteabnahme. Container Track Fotos/Timer/manuelle Aufgaben bleiben lokal auf Android. Kostenlimit mit realistischer Projektgrösse und tatsächlicher Gerätenutzung prüfen.

## VALIDATE
Mitarbeiter-/Kunden-Chromium-Parität CI 53139339627 erfolgreich. Browser-Admin und Sprachumschaltung lokal geprüft; erweiterte Chromium-Prüfung folgt. Keine Änderung an Produktiv-Worker, Pilot oder Repository-Hauptzweig.
