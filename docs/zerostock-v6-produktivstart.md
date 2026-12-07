# ZeroStock V6: leerer und abgesicherter Produktivstart

## Beschluss und Abgrenzung

- Der Lagerbestand wird neu erfasst. Keine Übernahme von Pilotdaten, alten Aufträgen oder Testbewegungen und kein Löschen der alten Umgebung.
- Eigenes Produktivprojekt mit getrennten Daten, Konfigurationen und serverseitigen Zugangsdaten. Der freigegebene Pilot bleibt unverändert.
- Direkt installierbare signierte APK, kein Store-Zwang. Das Rollout darf kein kostenpflichtiges Upgrade oder neue Pflichtabos voraussetzen.
- Kein Produktivstart durch blossen Wechsel der Serveradresse. In Beta.16 sind Aus- und Einbuchung aus Container Track ausdrücklich nur im Pilot eingebunden.

## Geräte im Alltag

1. Der Admin legt ein persönliches Konto mit passender Rolle an. Keine automatische Freigabe für neu erstellte oder unbekannte Konten.
2. Ein Mitarbeiter installiert die APK und meldet sich mit E-Mail und Passwort an. Das Android-Gerät erzeugt seinen privaten Schlüssel im Android Keystore. Kein Schlüssel und keine Serveradresse muss von Hand auf dem Handy eingetragen werden.
3. Ein bereits berechtigter Admin prüft die Person und das angezeigte Gerät und lässt dieses einmalig zu. Unter «Mehr → Benutzer & Geräte» sieht der Admin Konto, Gerät und kurzen Prüfcode. Der Mitarbeiter zeigt den identischen Code, der Admin bestätigt per Tipp. Anfragen laufen nach 15 Minuten ab. Der Code dient nur zum Abgleichen, nicht als Anmeldung oder Schlüssel.
4. Weitere Logins auf demselben Gerät benötigen keine neue Genehmigung, solange Schlüssel und Freigabe gültig sind. Neue Geräte oder verlorene App-Schlüssel benötigen eine neue Freigabe. Verlorene Geräte lassen sich unabhängig vom Konto sperren.
5. Die Produktionsadministration braucht eine dokumentierte Erstfreigabe und einen Wiederherstellungsweg. GitHub-, Cloudflare- und Google-Administrationskonten mit zweitem Faktor schützen. Fotos bleiben lokal; bei Geräteverlust sind lokale Fotos nicht per Serversperre löschbar.

## Grenzen und Freigabekriterien

- Die pilotseitige Geräteprüfung für Container Track schützt nicht automatisch den direkten ZeroStock-Zugriff auf Firebase. Die PWA soll ebenfalls buchen können, mit demselben Benutzerkonto und separater erstmaliger Browserfreigabe. Beide Clients müssen vor der Umstellung über den freigegebenen Buchungsdienst schreiben. Die Produktivregeln sollen direkte Lager-Schreibzugriffe sperren.
- Wir unterscheiden Anmeldung, aktive Rolle und Gerätefreigabe. Der Server prüft jede Container-Track-Anfrage unabhängig vom Client. Kein Admin-Schlüssel in APK, Webseite oder Test-Workflow. Start nur mit eindeutigem Produktionsprojekt, festen erlaubten Endpunkten und minimalen Serverberechtigungen.
- Im isolierten Staging prüfen: korrektes Passwort auf unbekanntem Gerät, abgelaufene und widerrufene Freigabe, Rechtewechsel, direkter Datenbankzugriff, Wiederholung einer Buchung, Offline-Verhalten und Android-Installation ohne Play Store. Bei einer Offline-Sitzung können bereits auf dem Gerät gespeicherte Daten nicht sofort über das Netz gesperrt werden.
- Nach Sicherheitschecks: zwei freigegebene Testgeräte, ein nicht freigegebenes Gerät, leere Startdaten und genau eine Ein- und Ausbuchung je Vorgang prüfen. Danach Freigabe zum Umstellen einholen.
- Der GitHub-Preflight führt die vorhandenen Gateway-Tests und Firebase-Regeltests mit lokalen Testdaten aus. Er enthält keine Produktivverbindung, keinen produktiv angebundenen Freigabedienst und keinen automatischen Rollout. Ein grüner Lauf ersetzt nicht die Auslieferungsfreigabe.

## Stand Browserbuchung

Im Vorbereitungszweig gibt es einen Prüfer für einen aktiven Mitarbeiter mit freigegebenem Browser sowie eine einmalige, zeitlich begrenzte Freigabe für die exakten Buchungsdaten. Separat gibt es einen Entwurf der Regeln, die Lagerbuchungen ausschliesslich über den Server zulassen. Beides wird mit Testdaten geprüft. Noch offen: Anmelde- und Freigabeoberfläche, Ausgabe und atomarer Verbrauch der Freigabe im Buchungsdienst, Umstellung der tatsächlichen PWA- und Android-Schreibpfade und Prüfung im Staging. Bis dahin die Kandidatenregeln weder im bestehenden noch im neuen Firebase-Projekt aktivieren.

## Stand Gerätefreigabe

Der Vorbereitungszweig enthält das Menü, die Antragssicht mit automatischer Statusabfrage, den konfigurierbaren HTTP-Adapter und den serverseitigen Ablauf. Nur ein aktives Admin-Konto auf einem bereits freigegebenen Gerät kann bestätigen oder sperren. Die Sperre nutzt denselben Gerätedatensatz wie der Prüfer für Browserbuchungen. Das letzte Admin-Gerät wird nicht versehentlich ausgesperrt. Die Tests verknüpfen Oberfläche, Client und Server gegen Testdaten. Die Anbindung an produktive Authentifizierung, Schlüsselverwaltung und Storage-Transaktion sowie die Aktivierung im gebauten Client stehen aus. Keine Produktivänderung, kein Piloten-Update.

Der Freigabedienst läuft nun für das isolierte Firebase-Demoprojekt mit echter E-Mail/Passwort-Anmeldung im Auth-Emulator und atomarer Speicherung im RTDB-Emulator. Dabei werden Freigabe, Mehrfachbestätigung, Sperre, gesperrtes Konto und verweigerter Direktzugriff geprüft. Ein Produktiv-Adapter, ein Test in einem signierten App-Build und das erste freigegebene reale Admin-Gerät sind noch nicht eingerichtet.

## Android-Update ohne Neuinstallation

- Die öffentlich veröffentlichte [ZeroStock 5.3.4](https://github.com/samkruw/Zerostock/releases/tag/v5.3.4) wurde als Referenz heruntergeladen und gegen die veröffentlichte Prüfsumme geprüft. APK-Identität: `ch.zerogen.zerostock`, `versionCode=63`, Produktionszertifikat mit SHA-256 `ea278794174af099e57faae01bc8c209a0fbc4fd95dfb3b702d8fa75a9436f8a`.
- Der Online-Pilot 6.0.0-beta.21 trägt eine andere App-ID (`ch.zerogen.zerostock.pilot`) und eine andere Signatur. Die Offline-Vorschau hat ebenfalls eine separate Identität (`ch.zerogen.zerostock.rehearsal`). Keine davon ist ein Update für die Arbeits-App. App-Daten und lokale Fotos sind zwischen diesen Identitäten nicht automatisch verfügbar.
- Vor Freigabe prüfen, welche APK auf den Arbeitsgeräten tatsächlich installiert ist. Für den künftigen signierten Kandidaten GitHub Actions mit dem vorhandenen Produktionszertifikat nutzen, nicht mit einem neuen Testschlüssel. Die Prüfroutine ist rein lesend und nutzt die Android SDK Build Tools auf dem Build-Rechner, kein Android Studio auf dem Benutzergerät:

  ```sh
  python3 .github/scripts/check-android-upgrade.py --build-tools /pfad/zu/build-tools \
    bisherige-installierte-version.apk neuer-kandidat.apk
  ```

- Für die Freigabe muss der Kandidat auch die höchste bereits verteilte Versionsnummer übertreffen. Dann separat auf einem isolierten Handy mit repräsentativen lokalen Daten über die alte APK installieren und prüfen, dass Daten und Fotos erhalten bleiben. Die Prüfroutine ersetzt diesen Gerätetest nicht.
- Nicht deinstallieren, um einen Versions- oder Signaturfehler zu umgehen. Rückfall vorab proben: Ist ein älterer App-Stand nötig, muss daraus ein kompatibles, produktiv signiertes Update mit höherer Versionsnummer gebaut werden. Vorab prüfen, ob dieser App-Stand das neuere lokale und serverseitige Datenformat lesen kann. Kein Zurücksetzen eines Bestands als impliziter Rückfall.

## Erstfreigabe im leeren Testbestand

- Der lokale Firebase-Abnahmetest legt nur das aktive Test-Admin-Konto an. Das erste Testhandy muss sich anmelden und selbst eine Gerätefreigabe anfragen. Bis zum Abgleich der sechsstelligen Nummer sind Administratoraktionen und Lagerbuchungen gesperrt.
- Der getrennte Test-Operator bestätigt die offene Android-Anfrage für das vorab bekannte Konto. Die Bestätigung und der Journaleintrag erfolgen atomar. Ein falscher oder abgelaufener Code, deaktivierte Konten und ein zweiter Start werden abgewiesen. Ein einziger erfolgreicher Versuch genügt, auch wenn zwei Bestätigungen gleichzeitig eintreffen. Danach gelten die normalen Freigaben in der App.
- Das ist kein öffentlich erreichbarer Freigabeweg. Die Prüfroutine akzeptiert nur das lokale Firebase-Demoprojekt mit beiden lokalen Emulatoren. Für den Produktivstart muss der separate, kontrollierte Operatorweg für das echte Projekt eingerichtet und mit einem zweiten vertrauenswürdigen Admin-Gerät als Ersatz getestet werden.

## Verifizierter Stand vor dem Produktiv-Build

Die veröffentlichten APKs 5.3.3 und 5.3.4 wurden anhand ihrer jeweiligen Prüfsumme und mit den Android-SDK-Tools geprüft. Beide verwenden die Produktions-App-ID und dasselbe Produktionszertifikat; die Android-Versionscodes sind 61 und 63. Der bisherige GitHub-Release-Bau für 5.3.4 hat erfolgreich mit diesem Zertifikat signiert. Das bestätigt den bisherigen Weg, nicht die aktuelle Verfügbarkeit des Signierschlüssels und nicht die Signatur eines V6-Builds.

Der [isolierte Emulatorlauf](https://github.com/samkruw/Zerostock/actions/runs/47899122076) bestätigt Update ohne Deinstallation, Start und den Erhalt einer lokalen Testdatei. Beide Test-APKs hatten eine separate App-ID und wurden mit einem temporären Testschlüssel signiert. Der Lauf hat weder Arbeitsdaten noch echte Fotos oder Online-Buchungen geprüft.

Den existierenden Online-Pilot nicht als Produktivserver umdeuten: Sein Gateway akzeptiert nur das Pilotprojekt. Die V6-Vorschau der geschützten Lagerbuchung ist weiterhin lokal gebunden. Eine Online-Probe muss Testdaten und Zugriffe vom Arbeitsbestand trennen. Kein Freigabe-Tag, keine produktive Regeländerung und kein Umhängen der bestehenden App allein zur Überprüfung der Signatur.

## Getrennter Online-Testablauf im lokalen Emulator

Die Testdaten liegen in einem festen, isolierten Teilbaum des Firebase-Demoprojekts. Die beiden simulierten Android-Clients und der Browser kommunizieren über einen lokalen HTTP-Server mit den geschützten Endpunkten. Der End-to-End-Test enthält Erstfreigabe, Ein- und Ausbuchung von Seriennummer 0401, Wiederholung ohne Doppelbuchung, Datumskorrektur, Sperren und abgewiesenen direkten Datenbankzugriff. Artikel 400 im nachgebildeten Nachbarbestand bleibt unverändert. Der Test ist weder ein öffentlicher Endpunkt noch eine Bereitstellung im laufenden Cloudflare/Firebase-Pilot; er benötigt keine neuen Cloud-Ressourcen.

## Warum der laufende Cloud-Pilot nicht als getrenntes Lager getestet wird

Ein zusätzlicher Test-Unterordner schützt vor vermischten Artikeln, isoliert aber den laufenden Pilot-Server nicht vollständig: Die Gerätefreigabe und Browserbuchungen lesen und schreiben für konsistente Berechtigungsprüfungen den gemeinsamen Firebase-Wurzelknoten. Im lokalen Test machte eine Änderung im benachbarten Test-Unterordner eine solche Transaktion ungültig und erzwang eine Wiederholung. Auch die 2-MiB-Grenze des bestehenden Adapters zählt beide Bereiche. Die Grenze betrifft den Adapter, nicht den Firebase-Speicherplan. Deshalb den bestehenden Worker nicht durch blosses Hinzufügen eines Unterordners für die neue Handy-Probe freigeben.

Ohne neuen Cloud-Dienst kommt ein Test mit einer separaten APK und einem lokalen Testserver im selben WLAN infrage. Das prüft echte Android-Geräte ohne Arbeitsbestand, aber nicht die Erreichbarkeit unterwegs. Eine zweite Realtime-Database-Instanz im selben Firebase-Projekt setzt laut Firebase den Blaze-Tarif voraus und ist keine Lösung für den vereinbarten Spark-Betrieb.
