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

### Android blank-stock release rehearsal (no live deployment)

Build the usual web shell and run `npm run track:android -- --warehouse-rehearsal` in the restored source. The explicit test selector refuses to mix real backend variables with the fixture and leaves the web build byte-for-byte unchanged. The Android test bundle has only a reserved demo endpoint for a test harness, with native updates disconnected; it is not an installable release. Validate it with `node android-track/warehouse-asset-check.mjs rehearsal`. Verify that the normal build remains untouched by re-staging with `npm run track:android` and running the check with `regular`.

The protected rehearsal uses the existing approved-device booking protocol for stock movements and Android admin article creation or descriptive changes. New articles start at zero. Initial and later stock changes use journalled bookings; stale article edit forms cannot overwrite newer metadata. Direct writes to stock are denied under the test rules. Deletion, legacy serial assignment, publishing a customer summary and legacy direct stock import are outside this candidate. This is not ready for live use: the production-bound signer and endpoint, normal in-app enrollment against that service, remaining writes, browser UI, scale and install/update identity must be verified first.

The same rehearsal now uses the Android **Mehr → Benutzer & Geräte** menu. Status, requests, approval and revocation use the same signed device record as the stock gateway. A closed or expired dialog can safely reload status; the six-digit code is for the admin to compare, not a password. The new Android status handshake only runs in the exact rehearsal project; existing pilot behaviour is unchanged. The emulator test only seeds the first trusted admin; second Android and browser devices go through signed requests, approval and revocation without writing their rows directly. There is no public first-admin bootstrap.

For a local native configuration check, add the Android platform to the restored source after staging the rehearsal assets and run `node android-track/pilot-native/configure.mjs --warehouse-rehearsal`. The Gradle application ID and Keystore alias are separate from both existing apps. The normal build cannot select this variant without the rehearsal manifest. An unsigned or test-signed preview is not an in-place production update, and local endpoint/hardware validation is still required; the production deployment and first-admin handover are deliberately separate.

### Read protection in the Android rehearsal

The strict rehearsal rules additionally disable direct client reads of inventory, journal, packing instructions, summaries and the gateway ledger. Android reads a bounded projection of articles (including container serials), 200 journal rows and packing instructions through a signed request. The browser service still returns only its limited inventory list. This does not grant the browser access to Container Track. In the rehearsal, Android never loads the legacy offline stock cache. It clears the displayed inventory on logout/background/disconnect and on a denied or failed check. It revalidates on foreground and every 30 seconds in the foreground; the previous display expires after 45 seconds even if the gateway stalls. Server denials take effect on the next request. Previously exported copies cannot be recalled.

This isolated rehearsal is online-only for stock. Legacy offline stock booking, configuration writes and customer summaries must be redesigned or explicitly scoped out before any rollout; they are not silently moved into live production. The production endpoint, first-admin enrolment, APK signing, capacity and on-device checks remain separate.

### Packing and container planner during the rehearsal

The Android configuration form now creates, duplicates (via create), or edits Packing Instructions and container-and-plate configurations through the approved-device gateway. The server admits only active admins, validates live article references and material quantities, and rejects stale edits. The existing planner calculates from the protected stock snapshot and shows capacity and shortages; it does not post any stock movement. The client and emulator cases cover both configuration types, stale forms, missing components and restrictions. This supersedes the earlier note above that configuration writes were not supported; customer-facing summaries, offline scope and production wiring still need separate checks.

The `ZeroStock protected blank-start check` workflow on `feat/v6-protected-blank-start` repeats the asset/form and emulator checks. It does not sign or publish an APK, deploy Firebase rules or contact a live stock service. The existing pilot, Android release and Pages workflows are not triggered by this branch.

The native packaging check builds a real non-debuggable rehearsal APK, verifies the separate package name, signing format, packaged asset hashes, and compiled device/media bridges. It removes Android's Internet permission from the verification APK and deletes its one-run signer and the APK at the end; nothing is uploaded or released. This is packaging evidence, not a handset or online test.
