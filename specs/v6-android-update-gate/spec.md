# ZeroStock V6: Prüfschranke vor einem Android-Update

## Constitution
Nur isolierte Prüfungen; keine Schlüssel, Geräte- oder Admin-Freigaben, Bestandsdaten, Produktiv-Deployments oder Veröffentlichungen.

## Specify / Clarify
Eine spätere APK soll 5.3.4 ohne Deinstallation ablösen und einen vorwärts signierten Rückfall erlauben. Ein formal passender APK-Satz ist Voraussetzung, keine Freigabe und kein Test der tatsächlichen Datenübernahme.

## Plan / Tasks / Analyze
- [x] Originale Arbeits-APK und Pilot-APK prüfen. 5.3.4 trägt VersionCode 63.
- [x] Auch nicht als GitHub Release veröffentlichte, signierte Builds berücksichtigen. [GitHub Actions #75](https://github.com/samkruw/Zerostock/actions/runs/46859925840) hat den damaligen V6-Testbuild mit Arbeitspaket und Originalsignatur als Artifact bereitgestellt. Teilnahme einzelner Geräte unbekannt, daher Code 75 als Minimalgrenze behandeln.
- [x] Kandidat und Rückfall lokal mit offiziellen APK-Werkzeugen prüfen. Eine höhere bekannte oder auf dem Zielgerät installierte Version ist als zusätzlicher Wert zu berücksichtigen.
- [ ] Den produktiven Gerätenachweis nativ anschliessen. Die bestehende App nutzt Firebase Auth im WebView. Die native Signierfreigabe darf keinesfalls eine vom WebView gelieferte UID als unabhängigen Identitätsnachweis akzeptieren.
- [ ] Isolierte Builds und Update/Rückfall auf einem Testgerät mit synthetischen Aufträgen, Fotos und Warteschlange prüfen; erst nach separater Freigabe produktiv umstellen.

## Validate
Schranke prüft Paket, APK-Signatur, Versionsfolge, Rückfall-Versionsname und fehlendes Debug-Flag. Sie ist kein Nachweis für Datenübernahme, Backend-Ziel oder Funktionsfähigkeit des Rückfalls.
