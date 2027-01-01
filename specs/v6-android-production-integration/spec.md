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

## Host-Integrationsstand (2027-01-01)
Die neue, getrennte `production-host-entry.mjs` bindet bestehende native App-Oberfläche, geschützte Profil-/Geräteprüfung und Warehouse-/Track-Clients. Das Host-Testbundle wird in ein separates Verzeichnis gebaut, nicht in das Capacitor-Webverzeichnis. Es verwendet eine absichtlich ungültige öffentliche Firebase-Konfiguration; keine produktive APK. Die gewöhnliche Pilot-/Offline-Rehearsal-Entry bleibt ohne Produktionsziel.

- [x] Session-Controller akzeptiert aktuelles Konto und sperrt bei Gerätewiderruf, Offline-Zustand oder alter Antwort.
- [x] Geschützter Host lädt keine direkten Firebase-Profil-/Lager-Abonnements, entfernt die alte REST-Token-in-URL-Profilabfrage und exponiert keine RTDB-Funktionen an die Shell.
- [x] Host-Entry verbindet native Plugin-Schnittstelle, Lageranzeige, Buchungen, Geräteanfragen und lokalen Track-Store; synthetischer Host-Test prüft die Abfolge. Alte Rehearsal-Bundles bleiben isoliert.
- [ ] Noch nicht vollständig angebunden: native Offline-Lager-Queue und lokale Aufgaben (manuelle Einträge/Sync-Aufgaben), Datenübernahme, Erstadmin-Dialog. Die reine Source-Check-Hülle verhindert absichtlich das Erzeugen verwaister neuer Firebase-Konten. Diese Hülle ist kein auslieferbarer Ersatz.
- [ ] Echte Firebase-Anmeldung, Registrierung der geprüften Native-Bridge in einem korrekt signierten Kandidaten, echte Geräteprüfung und vollständige Funktionsparität.

Lokaler Stand: 186 Tests grün, Source-only Shell gebaut und Inline-JS syntaktisch geprüft. CI für Source-Check vorgesehen. Keine Kosten und kein Livezugriff.

## Benutzerverwaltung (weiterer isolierter Schritt)
- [x] Nur aktive, freigegebene Android-Admins können Benutzerliste, Rollen-/Aktivstatusänderungen und kontrollierte Profilanlage ausführen. Keine Selbständerung, veraltete Rollenstände werden abgewiesen.
- [x] Neue Profile werden erst nach unabhängiger Firebase-UID/E-Mail-Prüfung mit Viewer-Scope und erneuter atomarer Admin-/Geräteprüfung gespeichert. Wiederholung ist idempotent. Keine Gerätefreigabe durch Registrierung.
- [x] Android-Host nutzt signierte Clients für die bestehende Benutzerübersicht und die Benutzeranlage. Bei temporärem Profilfehler bleibt die UID im verschlüsselten lokalen Speicher; kein zweites Anlegen oder Mail vor Profilbestätigung. Unklare Firebase-Kontoanlage blockiert statt blind zu wiederholen.
- [ ] Reale Firebase-Erstellung und Einrichtungs-Mail in einer separat genehmigten Testumgebung abnehmen; unklare Kontoanlage mit verlorenem UID-Ergebnis erfordert kontrollierten Operator-Abgleich. Keine Änderung der bestehenden Viewer-Rechte, kein echter Mailversand in dieser Prüfung.


## Geschützte Artikelarchivierung (01.01.2027)
- [x] Die alte Löschen-Funktion wird ausschliesslich im Produktions-Host-Kandidaten durch bestätigte Archivierung ersetzt; bestehende Konfigurationen bleiben wie bisher über Aktivstatus deaktivierbar. Keine echte Löschung.
- [x] Nur freigegebene Android-Admins, erwartete Artikelrevision, genau null Bestand, keine Serienlebenszyklen, keine ungelösten Buchungsmarker, keine Konfigurationsreferenz (auch inaktiver Konfigurationen) oder Track-Referenz. Wiederholung derselben Anfrage liefert dieselbe Bestätigung; Artikel-ID und Journal bleiben erhalten.
- [x] Lokale HTTP- und Host-Sourcetests mit synthetischen Artikeln, verlorenem Antwortpaket, widerrufenem Gerät, falscher Plattform und nicht vorhandenen Referenzen. Keine Produktivdatenänderung.
- [ ] Archivwiederherstellung und grössere Bestandsgrenzen separat spezifizieren; bestehender Snapshot begrenzt weiterhin den gesamten Katalog auf 250 Artikel inklusive archivierter Einträge.
- [ ] Echte APK-Abnahme und Kundenplaner/Offline-/Aufgabenparität weiterhin offen.

## Kundenplaner (01.01.2027)
CONSTITUTION: Kund*innen erhalten keine internen Artikel, Serien, Bewegungen, Track-Aufträge oder Rollenverwaltung.
SPECIFY / CLARIFY: Bestehende Ansicht zeigt aktive Packing-/Container-Konfigurationen mit Name, Beschreibung, Version und aggregierter Kapazität. Berechnung serverseitig aus aktuellem Bestand; keine gespeicherte, vom Client geschriebene Summary. Android- und Browser-Kunden melden sich mit Standard-Firebase-Konto an, brauchen explizite Admin-Gerätefreigabe und können diese unter Mehr anfragen.
PLAN / TASKS / ANALYZE:
- [x] Produktionsspezifischer signierter Leseaufruf im Geräte-Gateway mit erneuter atomarer Kundenrollen-/Geräteprüfung; nur erlaubte Felder, keine Detaildaten. Nicht in Pilot aktivieren.
- [x] Separate Android-Leseprojektion und UI-Lebenszyklus, keine Track- oder Warehouse-Aufrufe für Kunden. Veraltete/entzogene/Offline-Ansicht sperren.
- [x] Tests für Anfrage, Freigabe, Rolle, Widerruf, Kapazitätsupdates, getrennte native Ansicht und keine Datenlecks. Browser-Kundenansicht verwendet dieselbe Freigabe; keine Lagerbuchungssteuerung, Online-/Sichtbarkeitsprüfung und Ablauf.
- [x] Chromium-Kundenfluss und Host-CI erfolgreich (53134285156, 53134285224). Echte Firebase-/Android-Geräteabnahme weiterhin offen.

## Offline-Lagerbuchungen (01.01.2027)
CONSTITUTION: Alte V5-Daten nicht umdeuten, keine automatisierte Datenmigration oder produktive Buchungen. Fotos/Lokaldaten unberührt.
SPECIFY / CLARIFY: Nach einer online bestätigten Geräte-/Rollenprüfung und einem autorisierten Snapshot für maximal 30 Minuten im selben laufenden App-Prozess buchen. Native monotone Zeit + Boot-ID statt Gerätewanduhr. App-Neustart, Kontowechsel oder explizite Abmeldung beenden Offline-Lesefreigabe; verschlüsselte, konten-/gerätespezifische Warteschlange bleibt erhalten. Keine Offline-Admin-/Kunden-/Track-Freigabe; offline nur normale Lagerbewegungen (auch Container-Serien). Ein späterer Online-Widerruf kann während Offline-Nutzung nicht erkannt werden; beim Wiederverbinden muss er sofort blockieren. Nach unklarem Ergebnis dieselbe Buchungs-ID wiederholen, nicht neue Bewegungen erzeugen.
PLAN / TASKS / ANALYZE:
- [x] Separater Ledger ohne alte V5-SQLite; verschlüsselt persistierte Pending-Buchungen, Snapshot ausschliesslich im Speicher. Einzelfehler/Konflikte sichtbar halten, Folgeoperationen nicht unkontrolliert anwenden.
- [x] Monotone Lease, exact auth/UID/device/project/epoch, Wiederherstellung nur nach neuem live Profil und Gerätefreigabe.
- [x] Test verlorener Server-/lokaler ACK, Netzwechsel, Neustart, Kontowechsel, Widerruf, Serienabhängigkeiten, Zeitablauf. Vorhandene UI benutzt Produktions-Ledger; alter V5-Schreibzweig im Buchungsdialog entfernt. Echter Worker mit synthetischer Seriennummer und verlorenem Commit-ACK, keine doppelte Bewegung. Konflikte separat erhalten und erst nach bestätigtem Journal-Abgleich online erneut folgende Buchungen prüfen.
- [ ] CI, echte native SecureStorage-Dauerhaftigkeit, Geräte-Neustart/Online-Freigabe, Fotoerhalt und APK-Upgrade auf realem Android prüfen. Offline-Lease nur im laufenden Prozess; keine Offline-Adminfunktionen. Max. 100 offene/überprüfte Konflikt- und Warteschlangeneinträge; Export/Archivierung bei Erreichen der Grenze separat lösen.
- [ ] Kosten-/Downloadbudget der atomaren Gateway-Abfragen vor Produktivstart validieren; keine unbegrenzten Lasttests.

## Lokale Aufgaben (01.01.2027)
- [x] Alte Bestandswarnungen und Sync-Aufgaben dynamisch aus dem autorisierten Lager-Snapshot und der neuen Warteschlange ableiten. Keine alten globalen SQLite-Tabellen lesen oder schreiben.
- [x] Manuelle Lieferung/Retoure im bestehenden Aufgabenbereich hinzufügen, erledigen und wieder öffnen. Verschlüsselte lokale Ablage mit Projekt/UID/Gerät, kein Server-/E-Mail-Aufruf; gleiche Aufgabe-ID idempotent. Wiederanzeige erst nach gleicher gültiger Live-/Offline-Freigabe.
- [x] Kontowechsel, Widerruf, Neustart, lokales Erledigen und UI-Quellpfad durch isolierte Tests geprüft; 214 lokale Tests und Source-Check grün. Produktive APK und echte Geräteprüfung ausstehend.
