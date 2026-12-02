# Kostenlose Testhosting-Option zur Freigabe

Render Free ist als Kandidat für einen ersten Gateway-Test vorbereitet. Das offizielle Node-Beispiel des Anbieters verwendet einen Webservice mit `runtime: node`, `plan: free` und einer öffentlichen HTTPS-Adresse. Die offizielle CLI führt den Free-Plan ebenfalls auf. Die Vorlage liegt in render.review.yaml. [Offizielles Node-Beispiel](https://github.com/render-examples/express-hello-world/tree/039c34770852fb07cef7f9f0f8534c5de408b207) · [Offizielle Plan-Definition](https://github.com/render-oss/cli/blob/b2aeaec661f8fe97a866aa811eef8e9d3924f036/pkg/client/plans_gen.go)

Die Vorlage zeigt auf den V6-Entwicklungsbranch und setzt automatische Deployments auf false. Ein Render-Konto, ein Service und eine Freigabe der Konfiguration stehen aus. Der Gatewaydienst wird ausschließlich nach einer ausdrücklichen Anwendung dieser Vorlage eingerichtet.

## Vor dem Anlegen prüfen

- Im Anbieter-Dialog muss der gewählte Plan als kostenlos ausgewiesen sein. Die aktuellen Preis-, Laufzeit-, Speicher- und Nutzungslimits sowie mögliche Ruhezeiten sind zu bestätigen. Die Render-Dokumentationsseiten waren aus dieser Cloud-Umgebung mit HTTP 403 gesperrt. Verifiziert wurden das öffentliche Anbieterbeispiel und die Plan-Definition der CLI.
- Die Eignung für einen dauerhaft verfügbaren Firmenbetrieb ist gesondert zu prüfen. Vor dem Wechsel auf einen kostenpflichtigen Plan ist eine Freigabe erforderlich.
- Firebase bleibt für Auftragsmetadaten zuständig. Eine Änderung des Firebase-Abrechnungsplans ist in der mit dieser Vorlage vorgesehenen Arbeit nicht enthalten.

## Zugangsdaten am Server binden

Der Server verwendet Google Application Default Credentials. Das erforderliche Credential-Dokument wird über die Secret-Verwaltung des Anbieters eingebunden. GOOGLE_APPLICATION_CREDENTIALS enthält danach ausschließlich den dort angezeigten Dateipfad. Ein freigegebenes Workload-Identity-Verfahren kann ebenfalls verwendet werden. Die konkrete Bindung ist vor dem Start zu prüfen.

Die benötigten Rechte umfassen die Firebase-Tokenprüfung, Zugriff auf die bestehende Realtime Database und Google Play Integrity. Die neue private Datenstruktur ist containerTrack. Der bereitgestellte Dienst schreibt ausschließlich dort. Seine Admin-Credentials sind technisch privilegiert und müssen entsprechend geschützt werden.

## Nach einer Hosting-Freigabe

Zuerst sind Testkonten, die tatsächlich verwendete APK-Signatur und der Play-Integrity-Nachweis auf einem Android-Gerät zu prüfen. Erst danach werden die öffentliche HTTPS-Adresse und die Google-Cloud-Projektnummer als ZEROSTOCK_TRACK_ENDPOINT und ZEROSTOCK_TRACK_PROJECT_NUMBER für den Android-Testbuild gesetzt. Eine produktive Datenfreigabe bleibt an die Abnahme gebunden.

Die europäischen Firebase-Adressen sind im Server-Konfigurationstest abgedeckt. Foto-Dateien bleiben für Android-Teilen lokal. Der Gatewaydienst synchronisiert die zugehörigen Auftrags- und Foto-Metadaten.
