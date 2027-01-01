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
- [ ] Kompakte gerätegebundene Lesegate-Projektion (projekt/UID/Device/Platform/aktive Rolle und Bestandsrevision). Aktualisierung atomar neben Rollen-/Geräte-/Lageränderungen; signierter Poll liest nur diese Projektion. Unbekannte Geräte laufen weiterhin über bestehende Registrierung; kein Admin-Ausnahmepfad. Kunden erhalten nur ihre erlaubte Kapazitätsprojektion.
- [ ] Native/Browser-Host bei unveränderter Revision nur autorisierte eigene Session prüfen; volle Momentaufnahme nur bei Änderung, Start, manuellem Refresh oder nach eigener Buchung. Offline-Warteschlange darf dadurch nicht ausgebremst werden; bei Widerruf Anzeige unmittelbar beim nächsten Check sperren.
- [ ] Realistische Byte-/Anfragenmessung an synthetischer Wurzel ohne Live-Daten, tatsächliche geplante Anzahl Geräte/Schichtstunden/Buchungen vor Freigabe; konservatives Ziel <8 GB/Monat inklusive Reserve. Monitoring der Spark-Auslastung nach realem Pilot; keine automatische Hochstufung.
- [ ] Aufbewahrungs-/Archivkonzept für Bewegungen und Track-Metadaten, ohne Journal oder offene Buchungen unwiederbringlich zu löschen. Der bisherige Wurzel-Limitwert von 2 MB und Snapshot-Limit 250 Artikel bleiben explizite Skalierungsgrenzen bis geprüft und verbessert.

## VALIDATE
Synthetischer OAuth-/REST-Test verifiziert exakten Produktionspfad, format=export beim Lesen, If-Match und print=silent beim Schreiben, 204 ohne Body. Weitere Gates offen; keine tatsächlichen Firebase-Aufrufe.
