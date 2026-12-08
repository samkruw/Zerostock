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
