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

## Android-Rehearsal
- Der reguläre Android-Lager-Sync kann im isolierten Test dieselbe Buchungslogik verwenden. Der Android-Testadapter verwendet den vorhandenen Geräte-Nachweis, übernimmt die ursprüngliche Offline-Buchungs-ID und verbindet die Serverbestätigung mit der lokalen SQLite-Warteschlange. Die Signatur ist an Konto, Projekt, Gerät, Inhalt und kurzlebige Server-Challenge gebunden.
- Geprüft: erneuter Verbindungsaufbau nach Offline-Erfassung, Antwortverlust nach erfolgreicher Buchung, App-Neustart, Fehler beim lokalen Bestätigen, mehrstufige Serienbuchung und Sperre. Bestehende Legacy-Buchungen werden bei eindeutiger Übereinstimmung bestätigt; unklare Altmarker werden nicht noch einmal gebucht.
- Keine Verbindung zu einem aktiven Worker: die Android-Staging-Auswahl ist nur für synthetische Projekte und die reservierte .invalid-Adresse vorgesehen. Reguläre APK und produktive PWA erhalten in diesem Schritt keinen anderen Schreibweg. Container-Track-Lieferungen und Retouren müssen als Nächstes mit ihren eigenen Berechtigungen und Auftragsreferenzen integriert werden. Für einen Feldtest braucht es einen eigenen Build und eine separate Testumgebung.

## Container Track im isolierten gemeinsamen Dienst
- Auswahl des Containerartikels und Synchronisation des Vorgangs ändern keinen Bestand. Ein expliziter Klick führt aus einem synchronisierten Vorgang mit bestätigter Lagerzuordnung zur Buchung.
- Der Dienst bestimmt Richtung, Artikel, Seriennummer, KT und Buchungs-ID aus dem gespeicherten Vorgang. Berechtigung, aktuelle Gerätefreigabe und Vorgangs-/Serienstand werden im selben bedingten Commit geprüft. Für Retouren wird nur die Abschlussmarke übertragen; Fotos bleiben auf dem Gerät.
- Lieferung erfordert einen vorhandenen Container im Lager. Retoure kann eine neue Seriennummer direkt einbuchen. Eine schon gebuchte Position bleibt gegen Umhängen/Umbenennen gesperrt; die separate Datumskorrektur bleibt möglich, ohne die Buchung zu wiederholen.
- Noch keine veröffentlichte APK oder Umstellung. Unklare alte Zwischenzustände werden nicht erneut gebucht. Vor dem Feldtest den getrennten Build, die Artikelverwaltung und die übrigen direkten Schreibwege in den gemeinsamen Dienst aufnehmen oder explizit sperren.


## Production-like Android rehearsal, still isolated
- Device-bound Android delivery, return, and date correction are exercised without a pilot project ID in the app configuration. The demo rehearsal cannot use the production or existing pilot hostname and has no fallback to a direct write.
- The Firebase emulator test uses real demo email/password sign-in, two separate device proofs and SQLite stores, the protected server, and the stock/journal commit. It checks duplicate protection, date propagation without a new stock movement, direct-write denial, revocation and keeping photos only on the originating device.
- The validated Beta.20 mail path remains in this branch. There is no deployment or new APK: the demo domains deliberately do not resolve. For a phone-to-phone test, provision a separate Spark project and free Worker, pin both IDs/endpoints, approve the test devices, and ship a separately identified signed APK. Direct inventory edits and import must remain blocked until server-backed.
