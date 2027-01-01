# Produktionskandidat – vollständiger nativer APK-Buildcheck

## CONSTITUTION
Kein produktiver Signierschlüssel, keine echte Firebase-Konfiguration, keine Nutzer- oder Produktivdaten, keine Auslieferung. Kein Internet im Buildcheck-APK. CHF0 (public GitHub Actions Standardrunner).

## SPECIFY / CLARIFY
Die isolierte Source-Only-Prüfung allein beweist nicht, dass der komplette native V6-Host als Android APK kompiliert. Buildcheck soll die echte Ziel-Paketkennung ch.zerogen.zerostock und einen reservierten Prüfversionscode 80 (>75) verwenden, tatsächliche native TrackProductionDevice- und TrackMedia-Plugins registrieren, aber bewusst keine installierbare oder produktive APK veröffentlichen. Release-Versionierung vor Signierung erneut mit bestehenden Auslieferungen vergleichen.

## PLAN / TASKS / ANALYZE
- [x] Echte bisherige ZeroStock-Quelle wiederherstellen und Source-Only-Host in separates Verzeichnis erzeugen; nur explicit unsigned check darf ihn kopieren; Fake-Konfiguration fest prüfen.
- [x] Native Plattform hinzufügen, Sicherheitsmanifest (kein Backup/Klartext und INTERNET auch bei Manifest-Merge entfernen), echte ProductionDevice- und Media-Bridge registrieren, kein Pilot-Gerätesigner.
- [x] Lokale Capacitor-Quellvorbereitung, Versionskonfiguration und Sync erfolgreich. 
- [x] GitHub Gradle tatsächlich vollständig, apk badging/appID/code, nicht debuggable, ohne Internet und ohne Signatur. Kein Artefakt-Upload.
- [ ] Nach grünem Buildcheck separat echte öffentliche Firebase-Clientkonfiguration und produktionsfähige Stage prüfen; reale Freigabe zur Nutzung des bestehenden release signer und zur Test-APK für ein separates Gerät einholen. Erstadministrator, echte Anmeldung, physischer V5-Update-/Foto-/Rückfalltest, kein Live-Datenverlust, CHF0.

## VALIDATE
Neuer Workflow v6-production-unsigned-check; der lokale Rechner hat kein Android SDK. GitHub CI 53139339680 erfolgreich: vollständige unsignierte APK kompiliert, Paket/Code/Bridge/kein INTERNET/keine Signatur bestätigt, kein APK-Upload.

## Signierter Testkandidat (separat freigegeben am 01.01.2027)
- [x] Eigentümer hat Nutzung des bestehenden Signierschlüssels ausschliesslich für eine V6-Test-APK freigegeben.
- [x] Lokale Staging-Probe mit synthetischer öffentlicher Firebase-Clientkonfiguration: Native Bridge und Media-Plugin registriert; Capacitor Sync erfolgreich. Keine echte Firebase-Anmeldung.
- [ ] GitHub Buildtest auf explizitem Marker-Commit, öffentliche Firebase-SDK-Konfiguration aus GitHub Secret, keinerlei Dienstkontoschlüssel. Vergleich Pinned Certificate, Version 81, INTERNET und nicht debuggable; kein Release/Deployment.
- [ ] Physischer Test auf separatem Gerät oder mit verifizierter Datensicherung. Erstadmin, echte Freigabe, Produktivstart separat.
