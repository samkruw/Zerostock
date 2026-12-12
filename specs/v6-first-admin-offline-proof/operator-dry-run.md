# Erstes Admin-Gerät: Betreiber-Probelauf (nur Testdaten)

## Constitution / Specify / Clarify
CHF 0; keine Zugangsdaten, keine Cloud- oder Lager-Schreibzugriffe. Der Probelauf kann weder Konten erzeugen noch Rechte erteilen. Ein gültiger Demo-Nachweis zeigt nur, welche Bedingungen später auf dem richtigen Admin-Handy überprüft werden müssen.

## Plan / Tasks / Analyse
- Der Probelauf akzeptiert ausschliesslich künstliche Projektdaten. Projekt und UID aus der lokal ausgestellten Anfrage werden gegen aktives, E-Mail-verifiziertes Testkonto und den persönlich verglichenen Gerätefingerabdruck geprüft.
- Ein bestehendes Profil, irgendein aktives oder gesperrtes Gerät, offene Freigabe oder früherer Erstfreigabe-Audit stoppen den Vorgang. Es gibt keine automatische Übernahme eines bestehenden Admins. Ein zweiter Durchlauf ändert nichts.
- Plan umfasst genau Profil, Android-Geräteeintrag und einmaligen Audit-Marker, jeweils im neuen Lagerzweig. Es werden keine Lagerdaten gelesen, keine Schlüssel oder IDs ausgegeben und keine Schreibbefehle erzeugt.
- Vor einer echten Freigabe: passende produktive APK mit ihrem eigenen hardwaregeschützten Geräteschlüssel und der tatsächlichen, verifizierten Firebase-Identität prüfen. Nur separat genehmigt und atomar mit einem ETag des Zielzweigs schreiben und neu prüfen; den Einmal-Marker zusammen mit Profil und Gerät speichern. Der Produktiv-Worker bleibt bis zu einer gesonderten Freigabe gesperrt. Die Demo-APK ist nicht für die Freigabe verwendbar.

## Validate
Mit Node lokal: `node --test specs/v6-first-admin-offline-proof/{proof,operator-dry-run}.test.mjs`. Nur synthetische Daten und temporäre Schlüssel; keine Firebase-Verbindung. Zusätzlich darf der Live-Worker nur über die bestehenden öffentlichen Statuspfade beobachtet werden. Ein grünes Resultat ist keine Aussage über live eingerichtete Benutzer oder Rollen.
