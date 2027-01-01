# ZeroStock V6 – verbindliches CHF-0-Betriebsbudget

## CONSTITUTION
Firebase bleibt Spark; Cloudflare Workers bleibt Free. Keine automatische kostenpflichtige Erweiterung, keine echten Lasttests, keine produktive Umstellung ohne Abnahme. Spark stoppt bei Limitüberschreitung, auch wenn dadurch die App nicht mehr verfügbar ist.

## SPECIFY / CLARIFY
Die Kostenfreiheit allein genügt nicht. Lager und Container Track müssen auch unter realistischem Mehrgerätebetrieb verfügbar bleiben. Die bestehende atomare ETag-Wurzelprüfung ist sicherheitsrelevant (Rollen, Geräte, Bestand und Journal konsistent), aber eine vollständige Wurzelabfrage bei jedem Poll skaliert nicht gut.

Offizielle Grenzen (prüft vor Rollout erneut):
- Firebase RTDB Spark: 1 GB gespeichert, 10 GB Downloads pro Monat; Protokoll-Overhead wird berücksichtigt: https://firebase.google.com/docs/database/usage/billing
- Spark-Limitüberschreitung stoppt Nutzung statt automatisch Kosten zu erzeugen: https://firebase.google.com/docs/database/faq-and-troubleshooting
- Cloudflare Workers Free: 100'000 Requests/Tag, Konto-Limit: https://developers.cloudflare.com/workers/platform/limits/

## ANALYZE
Aktueller Android-Kandidat bei dauerhaft sichtbarer Lageransicht: zwei Snapshots pro Minute, je zwei atomare Anfragen (prepare/commit), dazu eine Geräteprüfung pro Minute. Ohne weitere Buchungen also ungefähr **5 vollständige Warehouse-Downloads pro Minute und aktivem Android-Gerät**. Profilabfrage, Track-Sync, echte Buchungen, Wiederholungen und TLS/Protokollkosten noch zusätzlich.

Beispiel (nicht tatsächliche Produktivdaten): 22 Arbeitstage × 8 Stunden = 10'560 Minuten. Bei 100'000 Bytes Wurzelgrösse verursacht ein aktives Gerät rund 5.28 GB Downloads/Monat für die Wurzel-GETs; zwei Geräte bereits 10.56 GB, ohne Zusatzverkehr. Bei 20'000 Bytes sind es rund 1.056 GB je Gerät. Historie und Seriennummern erhöhen die Wurzelgrösse. Selbst nach Optimierung der PUT-Antwort ist das derzeit **kein belastbar freigegebener Produktionsbetrieb**.

## PLAN / TASKS
- [x] Produktions-ETag-PUT mit print=silent: Firebase sendet keine ganze Datenecho-Antwort nach jedem erfolgreichen Schreibvorgang (204). Keine Änderung der atomaren Vergleiche; bei 412 weiterhin vollständiger exportierter GET für korrekten Erhalt aller Daten.
- [x] Kompakte gerätegebundene Lesegate-Projektion (projekt/UID/Device/Platform/aktive Rolle und Bestandsrevision). Aktualisierung atomar neben Rollen-/Geräte-/Lageränderungen; signierter Poll liest nur diese Projektion. Unbekannte Geräte laufen weiterhin über bestehende Registrierung; kein Admin-Ausnahmepfad. Kunden erhalten nur ihre erlaubte Kapazitätsprojektion.
- [x] Native/Browser-Host bei unveränderter Revision nur autorisierte eigene Session prüfen; volle Momentaufnahme nur bei Änderung, Start, manuellem Refresh oder nach eigener Buchung. Offline-Warteschlange darf dadurch nicht ausgebremst werden; bei Widerruf Anzeige unmittelbar beim nächsten Check sperren.
- [ ] Realistische Byte-/Anfragenmessung an synthetischer Wurzel ohne Live-Daten, tatsächliche geplante Anzahl Geräte/Schichtstunden/Buchungen vor Freigabe; konservatives Ziel <8 GB/Monat inklusive Reserve. Monitoring der Spark-Auslastung nach realem Pilot; keine automatische Hochstufung.
- [ ] Aufbewahrungs-/Archivkonzept für Bewegungen und Track-Metadaten, ohne Journal oder offene Buchungen unwiederbringlich zu löschen. Der bisherige Wurzel-Limitwert von 2 MB und Snapshot-Limit 250 Artikel bleiben explizite Skalierungsgrenzen bis geprüft und verbessert.

## VALIDATE
Synthetischer OAuth-/REST-Test verifiziert exakten Produktionspfad, format=export beim Lesen, If-Match und print=silent beim Schreiben, 204 ohne Body. Weitere Gates offen; keine tatsächlichen Firebase-Aufrufe.


## Implementierung des Lesegates (01.01.2027)
- Root-CAS aktualisiert serverseitig ware­houseVersion (zufällige UUID nur bei tatsächlich erfolgreicher Inventar-/Konfigurationsmutation) und getrennte readGate-Projektion pro bekannter Gerätekennung. Der Read-only-Endpunkt fordert aktuellen Firebase-Token, Gerätesignatur über exakte Anfrage, korrekte Plattform und 90-Sekunden-Fenster. Er liest zusätzlich das aktuelle kleine Profil und tatsächliche Gerätezeile, damit auch ein administrativer Notfall-Widerruf in der Firebase-Konsole nicht durch eine alte Projektion verdeckt wird. Die Antwort enthält ausschliesslich eigenen Status, Rolle und Revision; keine geheime Geräteidentität und keine interne Lagerinformation. Wiederholung des signierten Read-only-Polls innerhalb des Zeitfensters erteilt keinerlei Rechte; Buchungen/Freigaben behalten ihre atomaren Challenge/Nonce-Prüfungen.
- APK-/Browser-Kunden- und Lageransicht nutzt Speicher-Cache nur nach frischer Gate-Prüfung und exakter Projekt/Konto/Device/Rolle/Version-Bindung. Bei Änderung, neuer Sitzung oder abgelaufener/entzogener Berechtigung kein Alt-Snapshot. Die tatsächliche Vollantwort liefert ihre eigene atomare Version; eine Änderung zwischen Poll und Vollread wird nicht fälschlich als alter Stand gespeichert. Ausstehende native Lagerbuchungen laufen weiterhin vor dem Cache-Read über den expliziten Buchungsdienst.
- Android-Host vorläufig sichtbar: 3 Gate-Anfragen pro Minute (2 Lager-/Plan-Polls, 1 Gerätecheck) mit je maximal 3 kleinen Firebase-Reads, plus 1 Profilabfrage. Das sind 10 kleine Reads pro Minute, nicht mehr 5 vollständige Root-Reads. Beispiel mit konservativ 3 KB pro kleinem Read inkl. Protokoll: rund 0.317 GB pro Gerät/Monat bei 22×8 Stunden; bei 5 Geräten rund 1.58 GB. Zusätzlich echte Vollabfragen bei Änderungen. Bei 100 KB Wurzel und 50 Bestandsänderungen pro Arbeitstag insgesamt, maximal 2 Vollabfragen je Änderung und je 5 aktive Geräte: rund 1.1 GB. Weitere Buchungen, Track-/Auth-, Anlauf- und Konfliktverkehr zusätzlich. Nur Modell, keine tatsächliche Nutzung oder Garantie. Bei grosser Historie steigt der Aufwand; Produktionsabnahme muss reale Grösse, Anzahl Geräte und Last berücksichtigen.
- Worker-Fixture: 10 wiederholte Geräte-/Lagerprüfungen unverändert verursachen null weitere Root-GETs; tatsächliche Lagerbewegung erzwingt neuen Snapshot; Konto/Rolle/Key-Wechsel und Widerruf blockieren Cache. 221 vollständige lokale isolierte Regressionen und Source-Check/Inline-Syntax grün. Browser- und Android-Host-CI folgen.
- Direkte Lager-/Journaländerungen ausserhalb des Gateways verboten, da sie keine Inventarrevisionsänderung erzeugen. Notfall-Gerätesperre/Kontowiderruf wird trotzdem live gegen tatsächliche autoritative Zeile geprüft.
