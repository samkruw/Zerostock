// Browser-only DE/EN. Original ZeroStock terminology; no translations of
// inventory/customer data, identifiers, references or user-entered text.
let language='de';
const en={
 'Lagerverwaltung':'Warehouse management','Bestand, Container und Packplanung':'Inventory, containers and packing planning','ZeroStock im Browser':'ZeroStock in your browser',
 'Melde dich mit deinem Konto an. Ein Admin bestätigt dieses Browserprofil einmalig auf seinem Handy.':'Sign in with your account. An admin approves this browser profile once on their phone.',
 'Anmeldung wird geladen …':'Loading login …','E-Mail':'Email','Passwort':'Password','Anmelden':'Sign in','Abmelden':'Sign out','Passwort vergessen?':'Forgot password?',
 'Bestand':'Inventory','QR scannen':'Scan QR','Konfigurationen':'Configurations','Planner':'Planner','Bewegungen':'Transactions','Aufgaben':'Tasks','Export':'Export',
 'Geschütztes Browserprofil':'Approved browser profile','Geräteverwaltung und Erstaufnahme am Admin-Handy':'Device administration and opening stock on admin phone',
 'Lagerverwaltung · Web-App':'Warehouse management · Web app','Im Lager buchen':'Post warehouse movements','Bestand, Seriennummern und Packplanung auf einen Blick.':'Inventory, serial numbers and packing planning at a glance.',
 'Artikel':'Article','Bestand OK':'Stock OK','Warnung':'Warning','Kritisch':'Critical','Lagerbuchung':'Stock movement','Einmalig und gerätegeprüft':'Exactly once and device checked',
 'Bestand:':'Stock:','Bewegung':'Movement','Eingang':'Stock in','Abgang':'Stock out','Schwund':'Shrinkage','Menge':'Quantity','Seriennummern (eine pro Zeile)':'Serial numbers (one per line)',
 'Auftrag / Referenz':'Order / reference','Gegenstelle':'Partner','Grund':'Reason','Notiz':'Note','Buchung speichern':'Save movement','Letzte Bewegungen':'Recent transactions','Aus dem Buchungsjournal':'From the transaction journal',
 'Artikelbestand':'Inventory','Kartons, Plates und Container':'Cartons, plates and containers','Artikel, Lagerplatz, Seriennummer':'Article, location, serial number','Bestand suchen':'Search inventory',
 'Bezeichnung':'Description','Lagerplatz':'Location','Status':'Status','Aktion':'Action','Seriennummern':'Serial numbers','Container auswählen':'Select container','Regalschild / Container scannen':'Scan shelf label / container',
 'Kamera öffnen':'Start camera','Kamera schliessen':'Stop camera','Alternativ die Artikel- oder Seriennummer eingeben.':'Alternatively, enter the article or serial number.','Code':'Code','Suchen':'Search',
 'Aktive und inaktive Packing-/Container-Konfigurationen':'Active and inactive packing/container configurations','Packing Planner':'Packing planner','Konfiguration':'Configuration','Anzahl':'Quantity',
 'Buchungsjournal':'Transaction journal','Letzte 200 bestätigte Bewegungen':'Last 200 confirmed transactions','Artikel oder Referenz suchen':'Search article or reference','Bewegungen suchen':'Search transactions',
 'Zeit':'Time','Artikel / Serien':'Article / serials','Art':'Type','Bestand danach':'Stock after','Referenz':'Reference','Benutzer':'User','Bestandswarnungen':'Stock warnings',
 'Manuelle Lieferungs-/Retourenaufgaben und Fotos bleiben in der Android-App lokal.':'Manual delivery/return tasks and photos stay local in the Android app.',
 'Lokaler Export':'Local export','Bestand CSV':'Inventory CSV','Serien CSV':'Serials CSV','Bewegungen CSV':'Transactions CSV','Excel (alle Tabellen)':'Excel (all sheets)',
 'Snapshot-Sicherung JSON':'Snapshot backup JSON','Geladene Daten; kein Cloud-Upload. Excel führt Artikel- und Seriennummern als Text. Journal: maximal die letzten 200 geladenen Bewegungen.':'Loaded data; no cloud upload. Excel keeps article and serial numbers as text. Journal: last 200 loaded transactions at most.',
 'Kundenplaner':'Customer planner','Verfügbare Packings und Container':'Available packings and containers','Auftrag / Referenz (optional)':'Order / reference (optional)',
 'Dieser Browser ist freigegeben.':'This browser is approved.','Freigabe erneut prüfen':'Check approval again','Regalschild':'Shelf label','Schliessen':'Close','Drucken':'Print','QR herunterladen':'Download QR',
 '+ Artikel':'+ Article','+ Konfiguration':'+ Configuration','Stammdaten':'Master data','Artikelnummer':'Article number','Artikelart':'Article type','Karton':'Carton','Container':'Container','Plate':'Plate',
 'Externe Referenz':'External reference','Mindestbestand':'Minimum stock','Warnbestand':'Warning stock','Neue Artikel beginnen bei null. Bestand wird separat gebucht.':'New articles start at zero. Post stock separately.',
 'Name':'Name','Packing':'Packing','Version':'Version','Beschreibung':'Description','Aktiv':'Active','+ Material':'+ Material','Speichern':'Save','Archivieren':'Archive',
 'Artikel bearbeiten':'Edit article','Artikel anlegen':'Create article','Konfiguration bearbeiten':'Edit configuration','Konfiguration anlegen':'Create configuration','Konfiguration duplizieren':'Duplicate configuration',
 'Material':'Material','Menge pro Einheit':'Quantity per unit','Material entfernen':'Remove material','Bearbeiten':'Edit','Duplizieren':'Duplicate','Buchen':'Post','Serien':'Serials','QR':'QR',
 'Im Lager':'In stock','Ausgeliefert':'Dispatched','Keine Artikel':'No articles','Keine Seriennummern geladen.':'No serial numbers loaded.','Keine aktive Konfiguration.':'No active configuration.','Auftrag möglich':'Order possible','Auftrag nicht möglich':'Order not possible',
 'Maximale Kapazität:':'Maximum capacity:','benötigt':'required','verfügbar':'available','fehlt':'missing','aktiv':'active','inaktiv':'inactive',
 'Noch keine Bewegungen.':'No transactions yet.','Keine Bestandswarnungen.':'No stock warnings.','Passenden Artikel auswählen.':'Select the matching article.','Unbekannter Code. Neue Seriennummer beim Eingang erfassen.':'Unknown code. Register a new serial on receipt.',
 'Dieser Browser unterstützt keinen direkten Scan. Bitte Code manuell eingeben.':'This browser does not support direct scanning. Enter the code manually.',
 'Kamera nicht verfügbar. Code manuell eingeben.':'Camera unavailable. Enter the code manually.','Online · Gerätefreigabe geprüft':'Online · device approval verified',
 'Lagerdaten werden nach Online-Geräteprüfung angezeigt.':'Inventory appears after online device approval.',
 'Lager derzeit nicht verfügbar.':'Inventory unavailable.','Lager/Freigabe derzeit nicht verfügbar.':'Inventory or approval unavailable.',
 'Geräteprüfung abgelaufen.':'Device check expired.','Lager wird erst nach Online-Geräteprüfung angezeigt.':'Inventory appears only after online device verification.',
 'Gleiche Buchung erneut prüfen':'Retry the same movement','Bitte gültige Menge oder Seriennummern eingeben.':'Enter a valid quantity or serial numbers.',
 'Buchung konnte nicht lokal gesichert werden.':'Movement could not be saved locally.','Buchung wird geprüft …':'Checking movement …','Buchung gespeichert.':'Movement saved.','Buchung war bereits gespeichert.':'Movement was already saved.',
 'Nicht genügend Bestand.':'Insufficient stock.','Artikel ist nicht mehr verfügbar.':'Article no longer available.','Seriennummern oder Lagerstatus prüfen.':'Check serial numbers or stock status.',
 'Buchungskennung widerspricht dem Journal.':'Movement ID conflicts with the journal.','Buchung nicht möglich.':'Movement not possible.',
 'Liste konnte nicht aktualisiert werden.':'List could not be refreshed.','Ergebnis unklar. Bitte dieselbe Buchung erneut prüfen.':'Outcome unclear. Retry the same movement.',
 'Gerätefreigabe fehlt. Ausstehende Buchung bleibt gespeichert.':'Device approval missing. Pending movement remains saved.',
 'Planer wird geprüft …':'Checking planner …','Planer derzeit nicht verfügbar.':'Planner unavailable.','Planer muss erneut geprüft werden.':'Planner must be checked again.',
 'Aktueller Planer':'Current planner','Keine aktiven Konfigurationen.':'No active configurations.','Verfügbar:':'Available:',
 'Packings':'Packings','Gerät freigeben':'Approve device','Bitte einen Admin, das neue Gerät in ZeroStock freizugeben.':'Ask an administrator to approve the new device in ZeroStock.',
 'Freigabe anfragen':'Request approval','Warte auf Freigabe.':'Waiting for approval.','Prüfcode':'Verification code','Gerät freigegeben.':'Device approved.',
 'Gerät gesperrt. Bitte Admin kontaktieren.':'Device revoked. Contact an administrator.','Keine offene Anfrage.':'No pending request.',
 'Freigabe konnte nicht geprüft werden. Bitte erneut versuchen.':'Approval could not be checked. Try again.','Verbindung wird erneut geprüft.':'Checking connection again.',
 'Die Freigabe benötigt einen Browser mit sicherem lokalem Speicher.':'Approval requires a browser with secure local storage.',
 'Die Anmeldung konnte nicht geprüft werden.':'Login could not be checked.','Anmeldung nicht möglich. Prüfe E-Mail und Passwort.':'Login failed. Check email and password.',
 'Keine Verbindung. Bitte erneut versuchen.':'No connection. Try again.','Zuerst E-Mail eingeben.':'Enter your email first.',
 'Falls das Konto existiert, wird eine E-Mail versendet.':'If the account exists, a reset email will be sent.',
 'Passwort-Reset derzeit nicht möglich.':'Password reset unavailable.','Abmelden fehlgeschlagen. Bitte Tab schliessen.':'Sign-out failed. Please close the tab.','ZeroStock ist gerade nicht verfügbar.':'ZeroStock is unavailable.'
};
export const t=text=>language==='en'?(en[text]||text):text;
export function setupBrowserLanguage(doc){
 const win=doc.defaultView;try{language=win.localStorage.getItem('zs-web-language')==='en'?'en':'de';}catch{}
 const walker=doc.createTreeWalker(doc.body,win.NodeFilter.SHOW_TEXT);const nodes=[];let node;
 while((node=walker.nextNode())){const content=node.nodeValue.trim();if(en[content]&&!['SCRIPT','STYLE'].includes(node.parentElement?.tagName))nodes.push([node,node.nodeValue,content]);}
 const attrs=[];for(const el of doc.querySelectorAll('[aria-label],[placeholder],[title]'))for(const attr of ['aria-label','placeholder','title']){const original=el.getAttribute(attr);if(en[original])attrs.push([el,attr,original]);}
 function apply(notify){
  doc.documentElement.lang=language;
  for(const [n,original,key] of nodes)if(n.isConnected)n.nodeValue=original.replace(key,t(key));
  for(const [el,attr,key] of attrs)if(el.isConnected)el.setAttribute(attr,t(key));
  for(const b of doc.querySelectorAll('[data-web-lang]')){b.classList.toggle('active',b.dataset.webLang===language);b.setAttribute('aria-pressed',String(b.dataset.webLang===language));}
  if(notify)win.dispatchEvent(new win.Event('zerostock-language'));
 }
 for(const b of doc.querySelectorAll('[data-web-lang]'))b.onclick=()=>{language=b.dataset.webLang==='en'?'en':'de';try{win.localStorage.setItem('zs-web-language',language);}catch{}apply(true);};
 apply(false);
}
