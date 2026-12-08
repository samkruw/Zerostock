# ZeroStock V6: getrennte Cloud-Anbindung

Dieser Stand ist eine geprüfte Server-Vorbereitung, keine Rollout-Freigabe. Die neue
Firebase-Datenbank bleibt für direkte Clients gesperrt. Der vorhandene Pilot und
der alte Arbeitsbestand werden weder gelesen noch migriert. Fotos bleiben auf Android.

- Der eigene Worker ist fest an das neue Spark-Projekt, seine belgische Datenbank
  und seinen eigenen HTTPS-Host gebunden. Der Standardmodus ist **locked**.
- Buchungen, Freigaben und Container-Track-Daten verwenden einen abgegrenzten
  Bereich. Rollen- und Geräteprüfungen laufen in der gleichen geschützten
  Transaktion wie die Buchungsdaten. Keine Pilot- oder Browser-Buchungsseite wird
  in dieser ersten Worker-Konfiguration veröffentlicht.
- Diese Fassung wurde mit simulierten Firebase-Antworten geprüft. Das separate
  Dienstkonto und sein Cloudflare-Secret sind nicht eingerichtet. Es gibt kein
  öffentliches Setup für den ersten Admin. Der Android-Build ist noch nicht angebunden.

## Dienstkonto vorbereiten, ohne einen Schlüssel auszugeben

1. In der [Google-Cloud-Konsole](https://console.cloud.google.com/iam-admin/serviceaccounts/project?authuser=0&project=zerostock-v6-produktiv&hl=de) das Projekt **ZeroStock V6 Produktiv** (`zerostock-v6-produktiv`) kontrollieren. Zuerst muss die Dienstkontenliste erreichbar sein. HTTP 403 an dieser Stelle ist kein Fehler beim Anlegen eines Kontos oder Schlüssels.
2. Nur wenn das richtige Projekt offen ist und kein Upgrade verlangt wird: Dienstkonto **ZeroStock V6 Gateway** mit der ID `zerostock-v6-gateway` anlegen. Ist es bereits vorhanden, kein zweites Konto erstellen. Weder ein Pilot-Konto noch das Standardkonto des Firebase Admin SDK verwenden.
3. Die [Firebase-Rollen](https://firebase.google.com/docs/projects/iam/roles-predefined-product) ausschliesslich in diesem Projekt zuweisen: **Firebase Realtime Database Admin** (`roles/firebasedatabase.admin`) für die atomaren Buchungen und **Firebase Authentication Viewer** (`roles/firebaseauth.viewer`) für die serverseitige Prüfung des Anmeldestatus. Keine Projektinhaber-/Editorrechte vergeben. Nach der Anlage zunächst ohne Schlüssel stoppen.
4. Falls die Konsole blockiert, nur die betroffene Aktion und die nicht vertrauliche Fehlermeldung festhalten. Keine privaten Schlüssel oder Zugangsdaten im Chat, Repository oder in der APK. Bei der späteren Verbindung gehört ein benötigtes Geheimnis ausschliesslich in eine [verschlüsselte Worker-Secret-Bindung](https://developers.cloudflare.com/workers/configuration/secrets/).

## Vor öffentlicher Freigabe

1. Den tatsächlichen Cloudflare-Tarif im Konto und das Spark-Projekt prüfen.
   Kein Upgrade, keine Zahlungsdaten. Den Worker nicht über den Pilot veröffentlichen.
2. Nur das dedizierte Dienstkonto des neuen Projekts mit minimal notwendigen
   Berechtigungen verwenden. Keine Schlüssel in GitHub-Quelltext, APK oder Chat.
   Ersten Admin per überprüftem, nicht öffentlichem Verfahren einrichten.
3. Android an die neue Umgebung anschliessen, Produktionssignatur prüfen und
   die Gerätefreigabe, Erstaufnahme, Lieferung/Retoure sowie Wiederholungen mit
   synthetischen Daten auf echten Geräten prüfen. Browserbetrieb benötigt eine
   separat geprüfte Anbindung, falls er Teil der Freigabe ist.
4. Datenvolumen mit realistischen synthetischen Beständen und Parallelzugriffen
   prüfen. Der jetzige Adapter lädt pro Transaktion den abgegrenzten Zustand
   (max. 2 MiB) und schreibt ihn bedingt zurück, auch bei manchen Lesefunktionen.
   Das ist kein Nachweis, dass der Gratis-Tarif bei praxisüblicher Last ausreicht.
   Bei zu hohem Verbrauch zuerst den Datenaustausch verkleinern, nicht upgraden.
5. Freigabeliste abarbeiten; echten Bestand neu aufnehmen, nicht aus Pilot oder
   Vorversion übernehmen.

## Begrenzter Cloudflare-Zugang

Cloudflare sieht das freigegebene Repository `samkruw/Zerostock`. Nicht den automatischen Build-Token anlegen: Das Formular weist ihm auch Schreibrechte für Speicher, Queues und weitere hier nicht benötigte Dienste zu. Stattdessen einen kurzlebigen, auf das richtige Cloudflare-Konto beschränkten Token für die Worker-Bereitstellung verwenden und nicht in Chat, Repository oder Runtime-Variablen kopieren. Firebase-Zugang und Cloudflare-Deployment-Zugang strikt getrennt halten.

Nur den geprüften Commit und `wrangler.production.toml` für den eigenen Worker verwenden. Keine Builds aus `main` oder Vorschauen automatisch aktivieren. Erst im gesperrten Modus ohne Firebase-Secret bereitstellen, dann `/healthz` und die geschlossen bleibenden Buchungsrouten prüfen. Das ist noch kein Arbeitsbetrieb.
