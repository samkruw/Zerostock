# ZeroStock: geschütztes Testlager im Browser
Nur isolierte CI-/Emulator-Umgebung. Der öffentliche Pilot zeigt weiterhin TEST-400, die produktive PWA und Android bleiben unverändert. Der Testserver stellt die zusätzliche Oberfläche und URL bereit; der Cloudflare-Worker stellt sie bewusst **nicht** bereit.

## Geprüfter Buchungsweg
- Browserfreigabe und aktives Mitarbeiter-/Admin-Konto werden bei jeder Buchung geprüft. Die bewilligte Sitzung ist kein Ersatz für den bei jeder Buchung signierten Nachweis.
- Kartons und Plates als ganze Mengen; Container mit genau einer Seriennummer je Stück. Führende Nullen bleiben erhalten. Neu registrierte Container sind bei Eingang zulässig; Abgang und Schwund brauchen im Lager vorhandene Serien.
- Eingangs-, Abgangs- und Schwundbuchung ändern Bestand und Journal in einem Commit. Eine technische Wiederholung zählt nicht doppelt. Eine zwischenzeitlich umgebuchte Container-Seriennummer führt zum Konflikt statt einer stillen Buchung.
- Die Kandidatenregeln sperren direkte Änderungen am Originalbestand. Das Journal zeigt serverseitigen Benutzer, Artikel, Zeit, Menge, Bestand und ggf. Seriennummern.
- Rehearsal auf einer kleinen, getrennten Datenbank. Der Root-ETag-Adapter hat die bestehende Volumengrenze; vor produktiver Nutzung muss der Schreibpfad auf die vorgesehenen Datenmengen ausgelegt sein.

## Vor einer Umschaltung
1. Browser-Pilot mit echtem Konto und Admin-Freigabe bestätigen (TEST-400).
2. Normale PWA, Android-Offline-Queue, Container-Track-Ausbuchung, Retouren, Artikelverwaltung und Import auf denselben geschützten Bestandsdienst umstellen. Keinen direkten Schreibweg belassen.
3. Separates, leeres System für die Ersterfassung bereitstellen; Altbestand und Fotos unangetastet lassen. Keine Migration und keine kostenpflichtigen Upgrades.
4. Zwei Geräte und konkurrierende Buchungen im Testsystem abnehmen; erst danach und nach ausdrücklicher Freigabe umschalten.
