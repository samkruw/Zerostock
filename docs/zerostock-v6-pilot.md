# ZeroStock V6 Android-Pilot

Diese Änderung ist noch **kein Online-Rollout**. Der Pilot verwendet eine eigene
Android-App-ID (`ch.zerogen.zerostock.pilot`), den Namen «ZeroStock Pilot» und ein
getrenntes Firebase-Projekt. Die unveränderte reguläre APK darf nicht für den
Pilot über die Arbeits-App installiert werden. Keine Produktionsdaten,
Produktionsregeln, Signierschlüssel oder API-Dienstkonten in der Testumgebung.

## Übergabe zwischen den Modulen

1. Bei einem ZeroStock-Container den fiktiven KT-Auftrag `KT0007` und die
   Seriennummer `0003` erfassen. Der Test muss auch `KT7` mit anderer
   Zuordnung enthalten. Führende Nullen sind Teil der Nummer.
2. In Container Track denselben KT-Auftrag und einen Vorgang öffnen, bei
   «Container aus ZeroStock wählen» die Seriennummer wählen und übernehmen.
   Es werden nur Bezüge aus den geladenen Lagerdaten und dem geladenen
   Journal angeboten. Ältere Lagerbewegungen ausserhalb des geladenen
   Fensters können fehlen.
3. Nach Synchronisierung im ZeroStock-Planner `KT0007` eingeben und
   berechnen. Die Seriennummer und der Dokumentationsstatus erscheinen nur
   bei gültiger Container-Track-Lesefreigabe. Keine Lagerbuchung wird
   ausgelöst, und Fotos werden nicht im Planner angezeigt.
4. Auf einem zweiten Testgerät wiederholen. Offline-Änderungen,
   Kontowechsel und eine widerrufene Gerätefreigabe separat prüfen.

## Isolierte Build-Vorbereitung (kein Hosting)

- In einem getrennten Firebase-Spark-Projekt mit der ID
  `zerostock-v6-pilot-<suffix>` (3–11 Kleinbuchstaben/Ziffern als Suffix)
  eine Web-App und eine eigene Realtime Database für künstliche Testdaten
  anlegen. Keinen Blaze-Plan aktivieren. Die öffentliche Web-App-Konfiguration
  als JSON mit `databaseURL` speichern. Das ist **kein** Dienstkontoschlüssel.
- Aus dem Checkout:
  `node cloud-build/restore-source.mjs /absolute/new/pilot-src 6.0.0-beta.1`.
  Im wiederhergestellten Verzeichnis Abhängigkeiten installieren und
  `npm run web:build` ausführen.
- Nur mit separater Konfiguration stagen:
  `ZEROSTOCK_PILOT_FIREBASE_CONFIG=/absolute/path/pilot-web.json npm run track:android`.
  Setze dabei weder `ZEROSTOCK_TRACK_ENDPOINT` noch
  `ZEROSTOCK_TRACK_PROJECT_NUMBER`. Der Pilot lehnt den bisherigen
  Play-Integrity-Gateway ab und der Cloud-Zugriff von Container Track bleibt
  bis zur Implementierung der neuen Gerätefreigabe geschlossen.
- `npx cap add android`, `npm run android:configure`,
  `node android-track/media-native/configure.mjs android`, `npx cap sync android`,
  dann `node android-track/configure-pilot.mjs`. Der letzte Schritt ersetzt
  die Anwendungs-ID und Launcher-Labels, lässt den Java-Namespace aber stehen.
  Nur in der separaten Build-Ausgabe bauen/signieren. Vor Verteilen den
  APK-Paketnamen und die Signatur prüfen. Die bestehende Release-CI erzeugt
  **keine** isolierte Pilot-APK; nicht den alten APK-Artefaktlink verwenden.

## Noch offen

Gerätefreigabe ohne Store-Nachweis, separater Testserver, ein signierter
Pilot-APK-Build und der Test auf zwei Android-Geräten. Keine Freischaltung
produktiver Daten, bevor diese Abnahme abgeschlossen ist.
