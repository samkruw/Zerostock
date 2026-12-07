# ZeroStock V6: Ablauf für den Starttag

**Stand: noch nicht umstellen.** Der bestehende Online-Pilot bleibt im Einsatz. Der neue Arbeitsbestand startet leer. Alte Bestände, Pilotbuchungen und Fotos werden nicht automatisch übernommen oder gelöscht. Es kommt kein kostenpflichtiger Tarif hinzu. WLAN-Handytest und neue Cloud-Dienste wurden nicht beauftragt.

## Was vor dem Start feststehen muss

| Prüfen | Wann es reicht |
| --- | --- |
| Produktivverbindung | Das Ziel ist eindeutig vom Pilot und vom bisherigen Bestand getrennt. Der Server prüft Rolle und Gerätefreigabe für Android und Browser; kein direkter Lager-Schreibzugriff. |
| Android-Update | GitHub baut die neue APK mit der Arbeits-App-Signatur und höherer Versionsnummer. Auf einem Testhandy lässt sie sich ohne Deinstallation installieren. Vorhandene lokale Daten und Fotos wurden geprüft. |
| Buchungen und Geräte | Zwei freigegebene Handys sehen dieselbe Ausbuchung und Retoure genau einmal. Ein gesperrtes Gerät kann nicht mehr lesen oder buchen. Der Browser sieht nur die für seine Rolle freigegebenen Daten. |
| Erstaufnahme | Die erste **reguläre** Einbuchung in einen leeren Testbestand ist geprüft. Eine Erstaufnahme wird nicht als erfundene Retoure erfasst. Nullstart und Rückfall sind nachgewiesen. |
| Freigabe | Erst nach einem ausdrücklichen Ja zum Produktivwechsel wird ein Startzeitpunkt festgelegt. |

## Bestand für die Erstaufnahme vorbereiten

Die physische Aufnahme kann vor der Umstellung vorbereitet werden. Entsteht dazwischen eine Warenbewegung, zählt die Menge zum vereinbarten Stichtag, nicht die frühere Zahl. Die Liste ist eine Zählhilfe, kein Import und keine Buchung.

| Artikel / Containertyp | Seriennummer (Text) | Menge | Lagerort | Gezählt am |
| --- | --- | --- | --- | --- |
| | | | | |

- Pro Container eine Zeile mit einer Seriennummer und Menge **1**. Führende Nullen erhalten, z. B. `0401`; in Excel Artikel und Seriennummer vor der Eingabe als **Text** formatieren.
- Kartons oder Platten ohne Seriennummer nach Artikel und Lagerort zählen. Keine unbekannte Seriennummer erraten und keine Pilot-/Beispielwerte kopieren.
- Am Starttag erst Artikel anlegen, dann den physischen Bestand regulär einbuchen. Seriennummern und Summen pro Lagerort mit der Liste vergleichen. Die erste echte Lieferung und Retoure mit einem freigegebenen zweiten Gerät gegenprüfen.
- Fotos bleiben auf dem Aufnahmegerät und können über Outlook geteilt werden. Kein OneDrive-Upload. Vor einem späteren APK-Wechsel die benötigten lokalen Dateien sichern, ohne die App zu deinstallieren.

## Wenn etwas nicht stimmt

Neue Buchungen anhalten. Zeitpunkt, Vorgang, Artikel und Seriennummer festhalten. Nicht auf beiden Systemen parallel nachbuchen. Die bisherige Umgebung unverändert lassen; Rückfall und etwaige Nachbuchungen gezielt abgleichen. Ein niedrigerer APK-Versionscode ist kein Rückfallplan.

Für die technische Kontrolle: [Freigabeliste](zerostock-v6-startfreigabe.json). Ein bestandener Offline-Test ersetzt weder die Handy-Probe noch die Freigabe des Produktivwechsels.
