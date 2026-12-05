# ZeroStock V6: leerer und abgesicherter Produktivstart

## Beschluss und Abgrenzung

- Der Lagerbestand wird neu erfasst. Keine Übernahme von Pilotdaten, alten Aufträgen oder Testbewegungen und kein Löschen der alten Umgebung.
- Eigenes Produktivprojekt mit getrennten Daten, Konfigurationen und serverseitigen Zugangsdaten. Der freigegebene Pilot bleibt unverändert.
- Direkt installierbare signierte APK, kein Store-Zwang. Das Rollout darf kein kostenpflichtiges Upgrade oder neue Pflichtabos voraussetzen.
- Kein Produktivstart durch blossen Wechsel der Serveradresse. In Beta.16 sind Aus- und Einbuchung aus Container Track ausdrücklich nur im Pilot eingebunden.

## Geräte im Alltag

1. Der Admin legt ein persönliches Konto mit passender Rolle an. Keine automatische Freigabe für neu erstellte oder unbekannte Konten.
2. Ein Mitarbeiter installiert die APK und meldet sich mit E-Mail und Passwort an. Das Android-Gerät erzeugt seinen privaten Schlüssel im Android Keystore. Kein Schlüssel und keine Serveradresse muss von Hand auf dem Handy eingetragen werden.
3. Ein bereits berechtigter Admin prüft die Person und das angezeigte Gerät und lässt dieses einmalig zu. Geplant: einfache Freigabe mit einem kurzlebigen, einzeln einlösbaren Code, gebunden an das Konto und seinen Geräteschlüssel. Kein automatischer Zugriff allein aufgrund des Codes oder des Passworts.
4. Weitere Logins auf demselben Gerät benötigen keine neue Genehmigung, solange Schlüssel und Freigabe gültig sind. Neue Geräte oder verlorene App-Schlüssel benötigen eine neue Freigabe. Verlorene Geräte lassen sich unabhängig vom Konto sperren.
5. Die Produktionsadministration braucht eine dokumentierte Erstfreigabe und einen Wiederherstellungsweg. GitHub-, Cloudflare- und Google-Administrationskonten mit zweitem Faktor schützen. Fotos bleiben lokal; bei Geräteverlust sind lokale Fotos nicht per Serversperre löschbar.

## Grenzen und Freigabekriterien

- Die pilotseitige Geräteprüfung für Container Track schützt nicht automatisch den direkten ZeroStock-Zugriff auf Firebase. Die PWA soll ebenfalls buchen können, mit demselben Benutzerkonto und separater erstmaliger Browserfreigabe. Beide Clients müssen vor der Umstellung über den freigegebenen Buchungsdienst schreiben. Die Produktivregeln sollen direkte Lager-Schreibzugriffe sperren.
- Wir unterscheiden Anmeldung, aktive Rolle und Gerätefreigabe. Der Server prüft jede Container-Track-Anfrage unabhängig vom Client. Kein Admin-Schlüssel in APK, Webseite oder Test-Workflow. Start nur mit eindeutigem Produktionsprojekt, festen erlaubten Endpunkten und minimalen Serverberechtigungen.
- Im isolierten Staging prüfen: korrektes Passwort auf unbekanntem Gerät, abgelaufene und widerrufene Freigabe, Rechtewechsel, direkter Datenbankzugriff, Wiederholung einer Buchung, Offline-Verhalten und Android-Installation ohne Play Store. Bei einer Offline-Sitzung können bereits auf dem Gerät gespeicherte Daten nicht sofort über das Netz gesperrt werden.
- Nach Sicherheitschecks: zwei freigegebene Testgeräte, ein nicht freigegebenes Gerät, leere Startdaten und genau eine Ein- und Ausbuchung je Vorgang prüfen. Danach Freigabe zum Umstellen einholen.
- Der GitHub-Preflight führt die vorhandenen Gateway-Tests und Firebase-Regeltests mit lokalen Testdaten aus. Er enthält keine Produktivverbindung, keinen QR-/Code-Freigabedienst und keinen automatischen Rollout. Ein grüner Lauf ersetzt nicht die Auslieferungsfreigabe.

## Stand Browserbuchung

Im Vorbereitungszweig gibt es einen Prüfer für einen aktiven Mitarbeiter mit freigegebenem Browser sowie eine einmalige, zeitlich begrenzte Freigabe für die exakten Buchungsdaten. Separat gibt es einen Entwurf der Regeln, die Lagerbuchungen ausschliesslich über den Server zulassen. Beides wird mit Testdaten geprüft. Noch offen: Anmelde- und Freigabeoberfläche, Ausgabe und atomarer Verbrauch der Freigabe im Buchungsdienst, Umstellung der tatsächlichen PWA- und Android-Schreibpfade und Prüfung im Staging. Bis dahin die Kandidatenregeln weder im bestehenden noch im neuen Firebase-Projekt aktivieren.
