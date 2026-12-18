# Firebase-Login und Android-Gerätenachweis

## Constitution
Kein Produktionszugang, kein neuer HTTP-Endpunkt, keine Rechtevergabe, keine Datenbankänderung. Tests nutzen ausschliesslich generierte Schlüssel und einen simulierten Firebase-Transport.

## Specify / Clarify
Der Gerätenachweis gilt online nur für eine aktuell verifizierte Firebase-Sitzung desselben Kontos und den separat beobachteten Gerätefingerabdruck. Eine E-Mail, UID oder ein lokaler Schalter allein ist kein Nachweis. Das Prüfresultat gewährt keine Rechte.

## Plan / Tasks / Analyse
- [x] Die bestehende Firebase-Tokenprüfung wiederverwenden: Google-Signatur, Projekt, Mandant, Ablauf, aktives Konto und Sperrzeitpunkt.
- [x] Für den ersten Admin zusätzlich bestätigte E-Mail sowohl im Token als auch im aktuellen Google-Kontoeintrag verlangen, frische Anmeldung und den ursprünglich ausgestellten Auftrag prüfen.
- [x] Nach dem Firebase-Netzwerkaufruf erneut die Frist prüfen; keine Anmeldung, Tokens oder Kontodaten ausgeben.
- [x] Client-Adapter prüft die aktive Sitzung während Dialog, Token-Aktualisierung und Online-Ergebnis. Firebase-Kontoabfrage erhält keinen Datenbank-Scope.
- [ ] Native Android-Oberfläche und vertrauenswürdigen Transport anschliessen. Bestehende Worker-Routen bleiben unverändert. Die native Bestätigung bleibt eine separate Prüfung und darf keine Rechte lokal ableiten.
- [ ] Auf einem separaten Android-Gerät den Kontowechsel vor/während der Bestätigung und lokale Fotos beim Update prüfen.

## Validate
Der Test nutzt echte RSA- und P-256-Signaturen mit Testschlüsseln, aber keine Netzwerkverbindung zu Firebase. Er ersetzt weder einen Handytest noch die separat zu genehmigende erste echte Admin-Freigabe.
