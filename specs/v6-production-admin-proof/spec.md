# ZeroStock: produktionsgebundener Gerätenachweis

## Constitution / Scope
Kein Live-Zugriff, kein Deployment, keine Rechtevergabe, keine Verwendung des Release-Signaturschlüssels. Nur Quellcode und synthetische Tests. Die bisherige Arbeits-App sowie der Pilot bleiben unverändert.

## Specify / Clarify
Die Produktiv-Erstfreigabe benötigt die signierte Herausforderung des Android-Geräts mit eigenem Schlüssel, nicht den Nachweis der Demo. Die Nutzlast bindet die Version des Nachweisprotokolls, Produktivprojekt, App-Paket, Konto, beobachteten Fingerabdruck und Ablaufzeit. Der Verifier akzeptiert nur den unveränderten, Betreiber-seitig ausgestellten Auftrag. Identität und E-Mail-Bestätigung bleiben vom Betreiber unabhängig in Firebase zu prüfen; der Client ist dafür keine vertrauenswürdige Quelle. Ein P-256-Nachweis ist ein Besitznachweis, keine Remote-App- oder Hardware-Attestierung.

## Plan / Tasks / Analyse
- Kleiner Client-Controller: eigene Produktionskonfiguration, unverändertes angemeldetes Konto vor und nach der nativen Bestätigung und keine Tokens im austauschbaren Nachweis.
- Offline-Verifier: prüft die erwartete Kennung und eine kanonische P-256-Signatur. Kein Transport, Datenbankzugriff oder automatisches Eintragen. Andere Projekte, Pakete und abgelaufene Anfragen werden abgewiesen.
- Noch nicht aktiv: native Bridge für genau das erwartete Paket und den Release-Zertifikat-Pin; dieselbe geschützte Keystore-Identität für diesen Nachweis und normalen Betrieb. Dann den gesperrten Android-Anmeldefluss mit der richtigen Firebase-Umgebung verbinden und separat testen.
- Update-Gates: Arbeits-APK 5.3.4 hat Paket `ch.zerogen.zerostock` und den im Repository gepinnten Signer. Eine spätere V6-APK muss denselben Signer, einen höheren versionCode und geprüfte lokale Datenübernahme haben. Testlabor und Pilot bleiben getrennte Pakete.
- Erst nach Live-Leseprüfung und separater Genehmigung: atomare einmalige Profil-, Geräte- und Audit-Änderung. Der Server bleibt bis dahin gesperrt.

## Validate
`node --test specs/v6-production-admin-proof/proof.test.mjs`. Der Test nutzt ephemere P-256-Software-Schlüssel, keine echte Android-Keystore- oder Firebase-Identität. Die Ausgabe ist keine APK und keine produktive Freigabe.

## Anschlussprüfung 02.01.2027
- V6 Test-APK Code 81 startet auf dem Android-Gerät laut Eigentümer. Anmeldung und Datenübernahme noch nicht belegt.
- [x] Kandidat-only Anmeldedialog für E-Mail-Bestätigung, Geräte-ID und einmaligen nativen P-256-Nachweis; kein Token im exportierten Nachweis. Sessionwechsel löscht Eingaben. Normale Apps und Piloten unverändert.
- [x] Operator-only Erstadmin-CAS nur auf nachweislich leerem `warehouseV6`; Firebase-Identitätslookup erfordert verifizierte E-Mail; explizite Freigabe bindet UID, Geräte-ID und Nonce. Erstadmin, Android-Gerät, Audit und Read-Gate entstehen atomar. Kein Retry bei Konflikt. Keine öffentliche Bootstrap-Route.
- [ ] CI: tatsächliche Java-Compilation und Host-Suite. Danach separate Freigabe für aktualisierte signierte Test-APK, danach tatsächliche Firebase-Anmeldung, Gerätenachweis, Identitätsprüfung und besonders genehmigte Einrichtung.
- [ ] Produktivdeployment erst nach Gerätetest und bestätigter separater Freigabe.
