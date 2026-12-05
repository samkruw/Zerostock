# ZeroStock: Browser-Freigabe im separaten Pilot
- Aktivierung nur im Worker des Projekts `zerostock-v6-pilot-sk26` über `TRACK_BROWSER_API_KEY` (öffentlicher Firebase-Web-Konfigurationswert desselben Pilotprojekts). Kein Dienstkonto-Schlüssel und keine Produktionskonfiguration im Browser. Ohne die Variable gibt es keine Login-Seite und keine Browser-Freigabe.
- Seite: `/browser-pilot/`. Pilotkonto mit E-Mail und Passwort anmelden. **Freigabe anfragen** auswählen. Auf dem freigegebenen Admin-Handy **Mehr → Benutzer & Geräte** öffnen, Browser-Prüfcode vergleichen und **Freigeben**. Die Seite prüft den Status automatisch.
- Der Schlüssel bleibt nicht-exportierbar im Browserprofil (IndexedDB), getrennt nach Konto und Projekt. Abmelden entfernt die Login-Sitzung, nicht den Geräteschlüssel. Löschen von Websitedaten oder Wechsel des Browserprofils erfordert gewöhnlich eine neue Freigabe.
- Gerät sperren über das Admin-Handy. Browser-Zugänge werden separat gespeichert und berechtigen nicht zu Container Track. Geschützte Buchungen betreffen ausschliesslich den Übungsartikel TEST-400. Die produktive PWA, Datenbankregeln, Bestände und Android-APK werden nicht ersetzt.
- Nächster technischer Schritt: Bestandsänderungen über einen Gateway mit serverseitig gebundener Browser-Freigabe statt direkten Firebase-Schreibzugriffen. Erst nach vollständigen Integrationstests und ausdrücklicher Produktivfreigabe umstellen.


## Geschützter Übungsbestand
- TEST-400 startet bei 0. Eingang, Abgang und Schwund laufen über einen eigenen Worker-Endpunkt. Es gibt keine Artikel-IDs oder Ziele aus dem produktiven Lager im Buchungsformular.
- Freigabe, aktive Rolle, kurzlebiger signierter Buchungsnachweis und Bestandsänderung werden im selben bedingten Firebase-Commit geprüft. Die gleiche Buchungskennung kann nur einmal zählen. Bei Verbindungsabbruch bleibt im Browser-Tab die ursprüngliche Buchung für die Prüfung gespeichert.
- Die Daten liegen ausschliesslich unter `browserStockPilot`, ohne direkten Firebase-Clientzugriff. Der separate Pilot benutzt weiter die bestehende Obergrenze für die Root-Transaktion. Kein Produktionsentwurf: Dafür müssen alle regulären Bestandswege und Zugriffsregeln gemeinsam umgestellt werden.
