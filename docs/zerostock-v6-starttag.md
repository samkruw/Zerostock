# ZeroStock V6: Ablauf für den Starttag

**Stand: noch nicht umstellen.** Der bestehende Online-Pilot bleibt im Einsatz. Der neue Arbeitsbestand startet leer. Alte Bestände, Pilotbuchungen und Fotos werden nicht automatisch übernommen oder gelöscht. Es kommt kein kostenpflichtiger Tarif hinzu. Firebase Spark und Cloudflare Workers Free bleiben Voraussetzung. Das separate Spark-Projekt und die Standard-Anmeldung sind eingerichtet; der Worker ist noch nicht mit der Datenbank verbunden.

## Was vor dem Start feststehen muss

| Prüfen | Wann es reicht |
| --- | --- |
| Produktivverbindung | Das Ziel ist eindeutig vom Pilot und vom bisherigen Bestand getrennt. Der Server prüft Rolle und Gerätefreigabe für Android und Browser; kein direkter Lager-Schreibzugriff. |
| Android-Update | GitHub baut die neue APK mit der Arbeits-App-Signatur und höherer Versionsnummer. Auf einem Testhandy lässt sie sich ohne Deinstallation installieren. Vorhandene lokale Daten und Fotos wurden geprüft. |
| Buchungen und Geräte | Zwei freigegebene Handys sehen dieselbe Ausbuchung und Retoure genau einmal. Ein gesperrtes Gerät kann nicht mehr lesen oder buchen. Der Browser sieht nur die für seine Rolle freigegebenen Daten. |
| Kontowechsel auf demselben Handy | Im ohnehin geplanten Gerätecheck mit zwei künstlichen Konten: Nach der Abmeldung braucht das zweite Konto seine eigene Gerätefreigabe und sieht nur Daten seiner Rolle. Fotos, Freigabe, Exportansicht und offene Buchungen des ersten Kontos werden nicht übernommen. Nach erneuter Anmeldung als erstes Konto ist dessen lokales Foto noch vorhanden. |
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

## Stand der Erstaufnahme in der Vorschau

Im geschützten Android-Bestand hat die Buchungsmaske eine eigene Auswahl **Erstaufnahme**. Nur freigegebene Admin-Geräte können sie online buchen. Container werden zur Vorschau in Gruppen von bis zu 40 Seriennummern erfasst; für Artikel ohne Seriennummer ist es eine Zählbuchung je Artikel. Die Seriennummern bleiben Text. Eine Wiederholung mit derselben Buchungs-ID erhöht den Bestand nicht erneut. Nach einer normalen Lagerbewegung ist die Erstaufnahme für diesen Artikel geschlossen. Im Journal ist sie als **Erstaufnahme** gekennzeichnet, ohne Liefer- oder Retourenauftrag.

Die Funktion wurde lokal mit Testdaten geprüft. Die produktive Erstaufnahme und die Abnahme auf einem echten Arbeitsgerät bleiben offen.

## Wiederholbare Selbstkontrolle

`python3 .github/scripts/review-v6-candidate.py` prüft die erwarteten Grenzen der isolierten GitHub-Tests und zeigt die noch offenen Freigaben. Die Prüfung liest nur Dateien. Abschluss bedeutet nicht, dass sie eine Bereitstellung auslösen oder einen Online-Gerätetest ersetzen kann.

Die Vorschau hat feste Grenzen: maximal 250 Artikel, 2'000 Seriennummern je Artikel, 200 zuletzt angezeigte Journalzeilen und eine begrenzte Antwortgrösse. Der heutige Pilot liest für einzelne Operationen zudem den gemeinsamen Firebase-Wurzelknoten. Darum vor Freigabe den erwarteten Bestand und Netzverlust mit realistischen Testdaten abnehmen, nicht bloss mit Artikel 400. Bei Netzverlust werden geschützte Buchungen in der Vorschau nicht als erfolgreich angezeigt.

Der technische Grössentest prüft mit künstlichen Daten 250 Artikel und 2'000 Seriennummern pro Artikel. Der erste Datensatz darüber sowie zu grosse Gesamtantworten werden abgewiesen statt abgeschnitten. Lange Seriennummern werden ebenfalls dargestellt. Der Netztest trennt «gar nicht gesendet» von «gebucht, Antwort verloren»: Nur im zweiten Fall war der Bestand bereits erhöht; die Wiederholung mit derselben ID verdoppelt ihn nicht. Die Abnahme mit der erwarteten Lagergrösse und echten Handys bleibt offen.

## Isolierte Online-Abnahme und Gratisgrenzen

Vor der ersten Testbuchung den isolierten Speicher für Testprofile, Gerätefreigaben, Journal und Wiederholungsschutz nachweisen. Keine zweite Datenbank im gleichen Spark-Projekt einplanen und keine Testdaten in den künftigen Arbeitsbestand schreiben. Den Firebase-Downloadverbrauch bei einem Kaltstart und mehreren üblichen Buchungen mit plausiblen Testdaten messen und auf die erwartete Nutzung hochrechnen; die Grösse der Antwort an das Handy allein genügt nicht. Die [Firebase-Nutzungsanzeige](https://firebase.google.com/docs/database/usage/monitor-usage) zählt auch Protokoll-Overhead. Bei zu hohem Verbrauch den Datentransfer verkleinern, nicht den Tarif wechseln.

## Grenze zur echten Freigabe

**Offline verifiziert:** Der [Android-Rückfalltest](https://github.com/samkruw/Zerostock/actions/runs/47911903932) spielte den V5-Quellstand als neu nummeriertes Update über V6 ein, ohne zu deinstallieren. Zwei künstliche Dateien blieben erhalten. Das beweist nicht, dass V5 eine später geänderte lokale Datenbank oder Buchungen aus V6 lesen kann. [Erstaufnahme, Lagergrenzen und verlorene Antwort](https://github.com/samkruw/Zerostock/actions/runs/47912474179) sind mit künstlichen Daten geprüft.

**Online vorerst nicht freigeben:** Der Kandidat kennt für die geschützten Buchungen nur die reservierte Demo-Adresse. Der eingesetzte Pilot-Worker akzeptiert nur sein eigenes Pilotprojekt. Der [Test des separaten Workers](https://github.com/samkruw/Zerostock/actions/runs/48030967200) ist bestanden, belegt aber nur die Testumgebung; der separate Worker ist weder veröffentlicht noch an Firebase angebunden. Ein alleiniger URL-Wechsel reicht daher nicht. Für eine echte Freigabe müssen der freigegebene HTTPS-Server und das passende Firebase-Projekt zusammen konfiguriert sein; alle Buchungen, Rollen- und Geräteprüfungen müssen über denselben geschützten Weg laufen. Weder der bestehende Pilot noch sein Datenstamm sind ein isolierter Ersatz für die offene Abnahme.

**Android vorerst nicht verteilen:** Nach dem Einrichten des geschützten Servers eine APK aus genau diesem Kandidaten bauen und gegen App-ID, tatsächlich verwendetes Arbeits-App-Zertifikat und höheren Android-Versionscode prüfen. Erst dann auf separaten Testhandys Datenerhalt und geschützte Buchungen abnehmen. Keine Freigabe-Tags, keine Rücksetzung des alten Bestands und kein Wechsel bei ungeklärter oder kostenpflichtiger Testumgebung.
