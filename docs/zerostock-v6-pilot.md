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

## Getrennter Online-Pilot, ohne Store-Listing

1. Ein neues Firebase-Projekt auf Spark mit Projekt-ID
   `zerostock-v6-pilot-<suffix>` (3–11 Kleinbuchstaben/Ziffern als Suffix) anlegen.
   Darin eine Web-App, E-Mail/Passwort-Anmeldung und eine eigene Realtime Database
   für künstliche Daten einrichten. Das Pilotprojekt separat berechtigen und die
   restriktiven ZeroStock-RTDB-Regeln zuerst dort prüfen. Kein Datenimport aus dem
   Produktivprojekt und kein Wechsel auf Blaze. Die UID jedes Testkontos benötigt
   ein passendes `users/<uid>`-Profil; ein Testadmin kann den Testmitarbeitern
   anschliessend Container-Track-Rechte zuweisen.
2. **Cloudflare Workers Free:** Nur den Pilotzweig als eigenen Worker
   `zerostock-v6-pilot-sk26` bereitstellen. Keine Zahlungsdaten hinterlegen.
   Die Konfiguration liegt in `cloud-build/track-gateway/wrangler.pilot.toml`;
   Build und Laufzeit brauchen keine Node- oder Firebase-Admin-Abhängigkeiten.
   Der Worker nutzt HTTPS zu Googles Token-API und Firebase; konkurrierende
   Änderungen werden mit bedingten RTDB-Schreibzugriffen verarbeitet. Er sperrt
   bei fehlender Berechtigung, und begrenzt den Pilot-Datenzustand auf 1 MiB.
   Die separate Worker-Adresse hat das Format
   `https://<pilotprojekt>.<workspace>.workers.dev/track`. Vorschau-URLs sind aus.
   `GET /healthz` prüft nur die Laufzeit, nicht die Firebase-Verbindung.
   Das dedizierte Dienstkonto muss zum selben Pilotprojekt gehören und braucht
   RTDB-Schreibzugriff und Leserechte für Firebase-Auth-Konten
   (`firebaseauth.users.get`). Seinen Schlüssel ausschliesslich als
   Worker-Secret `TRACK_FIREBASE_SERVICE_ACCOUNT_JSON` hinterlegen. Kein
   Export oder Upload in GitHub, Chat, APK oder normalen Variablenfeldern.
   Die Regeln für Clientzugriffe bleiben unverändert; der direkte Zugriff
   auf `containerTrack` bleibt für Clients gesperrt.
3. Die öffentliche Firebase-Webkonfiguration inkl. `databaseURL` separat als
   JSON speichern. Sie ist **kein** Dienstkontoschlüssel. Quelle wiederherstellen:
   `node cloud-build/restore-source.mjs /absolute/new/pilot-src 6.0.0-beta.4`.
   Im wiederhergestellten Verzeichnis Node-Abhängigkeiten installieren und
   `npm run web:build` ausführen.
4. Pilot für das eigene Projekt stagen:
   `ZEROSTOCK_PILOT_FIREBASE_CONFIG=/absolute/path/pilot-web.json ZEROSTOCK_PILOT_ENDPOINT=https://<pilotprojekt>.<workspace>.workers.dev/track npm run track:android`.
   `ZEROSTOCK_TRACK_ENDPOINT` und `ZEROSTOCK_TRACK_PROJECT_NUMBER` bleiben leer.
   Native Vorbereitung in dieser Reihenfolge: `npx cap add android`,
   `npm run android:configure`, `node android-track/configure-pilot.mjs`,
   `node android-track/media-native/configure.mjs android`,
   `node android-track/pilot-native/configure.mjs`, `npx cap sync android`.
   Bild-Assets und Versionswerte wie im bestehenden Build ergänzen. Separat
   bauen und mit einem ausschliesslich für den Pilot bestimmten Schlüssel
   signieren, Paketname und Signatur kontrollieren. Update-Installationen
   brauchen denselben Pilot-Signierschlüssel. Die bisherige Release-CI bleibt unverändert. Der separate GitHub-Workflow unten ist für die Pilot-APK zuständig.
5. Auf dem Testgerät mit einem Testkonto anmelden. «Gerätecode anzeigen» öffnen.
   Der Pilot-Admin gleicht Person, Testkonto und Code **persönlich** ab. Nur der
   öffentliche Schlüssel, sein Fingerabdruck und die Konto-UID stehen im Code.
   Der Admin speichert den geprüften Code vorübergehend als lokale JSON-Datei und
   führt in seiner Zugangsumgebung mit den Pilotvariablen aus:
   `node cloud-build/track-gateway/pilot-enroll.mjs approve /path/device-code.json`.
   Zum Sperren: gleiches Kommando mit `revoke`. Pro Benutzer auf einem gemeinsam
   genutzten Gerät ist eine eigene Freigabe nötig. Nach Freigabe in der APK
   «Erneut prüfen» wählen. Der Server akzeptiert keine Selbstfreigabe.

Das ist eine manuelle **Pilot-Gerätefreigabe**. Die APK erzeugt und nutzt einen
hardwaregeschützten Android-Keystore-Schlüssel; der Server prüft Besitz und
Freigabe des öffentlichen Schlüssels, nicht eigenständig die Hardware oder
APK-Herkunft. Online gilt ein Widerruf ab der nächsten Anfrage. Ein bereits
offline gespeicherter Zugriff kann bei Netzverlust bis zum Ablauf seiner
maximal achtstündigen Offline-Freigabe bestehen. Das muss mit einem
verlorenen/geteilten Testgerät geprüft werden.

## Abnahme vor Produktion

- Zwei echte Android-Geräte, zwei Testkonten, mindestens eine testweise Sperre,
  nach Kontowechsel keine fremde Galerie, vollständige Synchronisierung durch
  KT-Übergabe in beide Richtungen. Eine bestätigte Retourenbuchung muss genau einen Eingang erzeugen; blosses
  Erfassen oder Synchronisieren darf den Bestand nicht verändern.
- Kamera, Share, Neustart, offline Rückkehr, kalter Worker-Start sowie
  unbeabsichtigte Auth-/Datenzugriffe abnehmen. Keine Produktivbereitstellung,
  bevor Geräteprüfung und Hosting-Schutz separat freigegeben wurden.

## APK über GitHub Actions

Der Workflow **ZeroStock V6 Pilot APK** läuft bei passenden Änderungen
ausschliesslich im Zweig `feat/v6-pilot-kt-sync`. Er schreibt eine geprüfte
Release-APK samt SHA-256-Datei als Actions-Artefakt (kein öffentlicher Release,
keine Bereitstellung und keine Datenbankänderung). Die APK liegt im
abgeschlossenen Lauf unter **Artifacts**.

- **Ohne Online-Freigabe:** `ZeroStock-v6-Installtest.apk` hat eine eigene
  Installations-ID und keine Android-Internetberechtigung. Sie zeigt nur eine
  Startbestätigung; sie ersetzt weder Arbeits-App noch den späteren Online-Pilot.
  Der Signaturschlüssel wird für diesen reinen Installtest pro Lauf neu erzeugt.
  Für einen neuen Installtest die alte **Installtest-App** zuerst entfernen,
  niemals die Arbeits-App.
- **Online-Pilot:** Erst nach Einrichtung des separaten Firebase- und
  Cloudflare-Piloten die GitHub-Repository-Variablen
  `ZEROSTOCK_PILOT_FIREBASE_JSON`, `ZEROSTOCK_PILOT_ENDPOINT`,
  `ZEROSTOCK_PILOT_CERT_SHA256` und `ZEROSTOCK_PILOT_ONLINE=true` setzen.
  Nur `ZEROSTOCK_PILOT_KEYSTORE_BASE64`, `ZEROSTOCK_PILOT_KEY_ALIAS`,
  `ZEROSTOCK_PILOT_KEYSTORE_PASSWORD` und `ZEROSTOCK_PILOT_KEY_PASSWORD`
  gehören in Actions Secrets. Keine Schlüssel in Dateien oder den Chat kopieren.
  Der Workflow prüft den erwarteten Zertifikatsfingerabdruck und verweigert
  das produktive ZeroStock-Zertifikat. Immer denselben separaten Pilot-Schlüssel
  für spätere Pilot-Updates behalten. Nach Konfiguration kann ein erneuter
  Lauf oder ein passender Push auf den Pilotzweig den Online-Build erzeugen.

### Retouren ins Lager einbuchen

Bei einer Retoure sind auch neue Etiketten wie `00235` zulässig. Das Etikett
zuerst übernehmen, den Container fotografieren und dann **Retoure einbuchen**.
Das erhöht den Bestand um genau ein Stück, registriert ein neues Etikett bzw.
holt ein vorhandenes zurück und protokolliert den Eingang unter derselben
KT-Nummer. Ein aktiver, eindeutig zugeordneter Containerartikel und eine
Online-Verbindung sind erforderlich. Ein bereits im Lager stehender Container
wird nicht nochmals gezählt. Wiederholte Übermittlung derselben Retoure
verwendet dieselbe Bewegungskennung. Importierte Altdaten werden nicht gebucht.

Neue Lieferungen und Retouren haben ein Vorgangsdatum. Für neue Vorgänge ist die Kombination aus KT, Vorgangsart, Datum und Referenz eindeutig. Der gleiche Vorgang auf einem zweiten Gerät benutzt dieselbe Kennung; abweichende Offline-Eingaben werden als Konflikt behandelt. Die 360°-Ansicht verknüpft neben der KT-Referenz nur bekannte Paare aus Lagerartikel und Seriennummer.

### Pilot-Nachbesserungen und Geräteabnahme

- Neue Lieferungen und Retouren sind frei datierbar. Für bereits gespeicherte reguläre Vorgänge
  bietet der entsprechend aktualisierte Pilot-Gateway die Online-Aktion **Datum korrigieren**.
  Die Korrektur wird protokolliert und erzeugt keine Lagerbewegung. Altdatum und korrigiertes
  Datum bleiben gegen versehentliche Wiederanlage derselben Referenz gesichert.
- Vor der Migration eine Sicherung der Einzel-App behalten. Der Import erstellt zusätzlich
  eine lokale Kopie, bevor er Pilotdaten speichert. Die Testmigration unterscheidet
  fortsetzbare Entwürfe und Archivvorgänge. Wo keine eindeutige KT-Nummer enthalten ist,
  muss sie zugeordnet und erneut geprüft werden. **Return Number bleibt unverändert.**
  Der Import löst keine Lagerbuchung aus.
- Container Track zeigt den Logger-Countdown und fällige Bestätigungen. OCR aus einem
  aufgenommenen Bild schlägt eindeutige Etiketten vor oder lässt bei mehreren Treffern
  auswählen; die Seriennummer wird erst mit **Etikett übernehmen** gespeichert.
  Der frühere laufende Kamera-Ziffernscan ist damit nicht vollständig ersetzt.
- **Fotos per E-Mail teilen** liefert nummerierte JPGs an Android-Teilen → Outlook.
  Optional erstellt **ZIP-Archiv teilen** eine Datei mit XLSX und KT-/Container-Ordnern.
  Kein OneDrive, kein Foto-Upload und kein automatischer Mailversand.
- Auf echten Android-Geräten prüfen: Standortlicht und Etiketten mit führenden Nullen,
  Logger in Standby und nach Neustart, ZIP öffnen, Outlook-Entwurf mit allen Anhängen,
  Backup-Import mit offenem Vorgang, und zweimalige Retourenübermittlung ohne Doppelbuchung.
