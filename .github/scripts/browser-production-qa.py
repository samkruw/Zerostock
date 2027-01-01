"""Chromium with a local approval service and no external account access."""
import json
import os
from pathlib import Path
import subprocess
from urllib.request import Request, urlopen

from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[2]
origin = "https://zerostock-v6-produktiv.blackwhitereligion.workers.dev"
app = origin + "/browser/"
server = subprocess.Popen(["node", str(root / "cloud-build/track-gateway/browser-production.qa-server.mjs")],
                          stdout=subprocess.PIPE, text=True)
try:
    port = int(server.stdout.readline())
    local = f"http://127.0.0.1:{port}"
    def admin(action, data=None):
        request = Request(local + "/__qa/" + action, data=None if data is None else json.dumps(data).encode())
        with urlopen(request, timeout=5) as response:
            return json.load(response)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        context = browser.new_context(service_workers="block")
        context.route("**/*", lambda route: route.abort())
        context.route("https://www.gstatic.com/**/firebase-app.js",
                      lambda route: route.fulfill(content_type="application/javascript", headers={"Access-Control-Allow-Origin": origin},
                                                  body="export const initializeApp=(config)=>({config});"))
        auth_mock = """
        export const browserSessionPersistence={};
        export async function sendPasswordResetEmail(){}
        export function initializeAuth(){return {currentUser:null};}
        const userFor=uid=>({uid,getIdToken:async()=>uid});
        export function onAuthStateChanged(auth,cb){
          auth.cb=cb; auth.currentUser=sessionStorage.fixtureAccount?userFor(sessionStorage.fixtureAccount):null; queueMicrotask(()=>cb(auth.currentUser));
        }
        export async function signInWithEmailAndPassword(auth,email,password){
          if(!['test@example.invalid','customer@example.invalid','admin@example.invalid'].includes(email)|| password!=='local-only')throw Error('Fixture identity mismatch');
          const uid=email.startsWith('customer')?'customer':email.startsWith('admin')?'admin':'staff';sessionStorage.fixtureAccount=uid;auth.currentUser=userFor(uid);auth.cb(auth.currentUser);
        }
        export async function signOut(auth){sessionStorage.removeItem('fixtureAccount');auth.currentUser=null;auth.cb(null);}
        """
        context.route("https://www.gstatic.com/**/firebase-auth.js",
                      lambda route: route.fulfill(content_type="application/javascript", headers={"Access-Control-Allow-Origin": origin},
                                                  body=auth_mock))
        def forward(route):
            headers = {"Origin": origin} if route.request.method == "POST" else {}
            if headers:
                headers |= {k: v for k, v in route.request.all_headers().items() if k in ("authorization","content-type")}
            response = context.request.fetch(route.request.url.replace(origin, local, 1), method=route.request.method,
                                             headers=headers, data=route.request.post_data)
            route.fulfill(response=response)
        context.route(origin + "/**", forward)
        page = context.new_page()
        issues = []
        page.on("pageerror", lambda issue: issues.append(str(issue)))
        page.goto(app)
        page.get_by_label("E-Mail").fill("test@example.invalid")
        page.get_by_label("Passwort").fill("local-only")
        page.get_by_role("button", name="Anmelden").click()
        page.get_by_text("Keine offene Anfrage.").wait_for()
        page.get_by_role("button", name="Freigabe anfragen").click()
        expect(page.get_by_text("Warte auf Freigabe.")).to_be_visible()
        pending = admin("list")["requests"][0]
        expect(page.get_by_text("Prüfcode " + pending["code"])).to_be_visible()
        page.reload()
        expect(page.get_by_text("Prüfcode " + pending["code"])).to_be_visible()
        admin("approve", {"requestId": pending["requestId"]})
        page.get_by_text("Dieser Browser ist freigegeben.").wait_for(timeout=10000)
        expect(page.locator("#warehouseStock")).to_have_text("4")
        page.get_by_label("Menge", exact=True).fill("2")
        page.get_by_role("button", name="Buchung speichern").click()
        expect(page.locator("#warehouseStock")).to_have_text("6")
        page.get_by_role("button", name="EN", exact=True).click()
        expect(page.get_by_role("heading", name="Stock movement")).to_be_visible()
        expect(page.locator("#warehouseStock")).to_have_text("6")
        page.get_by_role("button", name="DE", exact=True).click()
        expect(page.get_by_role("heading", name="Lagerbuchung")).to_be_visible()
        page.get_by_label("Artikel", exact=True).select_option("container")
        page.get_by_label("Seriennummern").fill("0003\n0401")
        page.get_by_role("button", name="Buchung speichern").click()
        expect(page.locator("#warehouseStock")).to_have_text("2")
        page.get_by_label("Bewegung", exact=True).select_option("out")
        page.get_by_label("Seriennummern").fill("0003")
        page.get_by_role("button", name="Buchung speichern").click()
        expect(page.locator("#warehouseStock")).to_have_text("1")
        actual=admin("state")
        assert actual["stock"]==1 and len(actual["movements"])==2
        assert actual["movements"][0]["serialNumbers"]==["0003","0401"]
        # Full production browser workspace: stock inventory, leading-zero
        # serial lookup, planner, journal and manual QR fallback.
        page.locator('[data-web-view="stock"]').click()
        expect(page.locator("#webStockRows")).to_contain_text("400")
        page.locator("#webSearch").fill("0401")
        expect(page.locator("#webStockRows")).to_contain_text("400")
        page.get_by_role("button", name="QR", exact=True).click()
        expect(page.locator("#webLabelDialog")).to_be_visible()
        expect(page.locator("#webLabelCode")).to_contain_text("/browser/#box=container")
        page.locator("#webLabelClose").click()
        page.get_by_role("button", name="Serien", exact=True).click()
        expect(page.locator("#webSerialRows")).to_contain_text("0401")
        page.locator('[data-web-view="scan"]').click()
        page.get_by_label("Code", exact=True).fill("0401")
        page.locator("#webScanForm").get_by_role("button", name="Suchen").click()
        expect(page.locator("#warehouseSerial")).to_have_value("0401")
        page.locator('[data-web-view="config"]').click()
        expect(page.locator("#webConfigRows")).to_contain_text("Packing für Kunde")
        page.locator('[data-web-view="planner"]').click()
        expect(page.locator("#webPlanResult")).to_contain_text("Maximale Kapazität: 3")
        page.locator("#webPlanQty").fill("4")
        expect(page.locator("#webPlanResult")).to_contain_text("Auftrag nicht möglich")
        page.locator('[data-web-view="journal"]').click()
        expect(page.locator("#webJournalRows")).to_contain_text("0003")
        page.locator('[data-web-view="exports"]').click()
        with page.expect_download() as download:
            page.get_by_role("button", name="Excel (alle Tabellen)").click()
        exported = Path(download.value.path()).read_text()
        assert 'ss:Type="String">0401' in exported
        page.get_by_role("button", name="Abmelden").click()
        expect(page.locator("#warehousePanel")).to_be_hidden()
        expect(page.locator("#warehouseStock")).to_have_text("–")
        page.get_by_label("E-Mail").fill("test@example.invalid")
        page.get_by_label("Passwort").fill("local-only")
        page.get_by_role("button", name="Anmelden").click()
        expect(page.get_by_text("Dieser Browser ist freigegeben.")).to_be_visible()
        browser_id = next(d["id"] for d in admin("list")["devices"] if d["platform"] == "browser")
        admin("revoke", {"id": browser_id})
        page.get_by_role("button", name="Freigabe erneut prüfen").click()
        expect(page.get_by_text("Gerät gesperrt. Bitte Admin kontaktieren.")).to_be_visible()
        page.get_by_role("button", name="Abmelden").click()
        customer_routes=[]
        page.on("request",lambda req: customer_routes.append(req.url) if req.url.endswith(("/warehouse","/browser-warehouse","/track")) else None)
        page.get_by_label("E-Mail").fill("customer@example.invalid")
        page.get_by_label("Passwort").fill("local-only")
        page.get_by_role("button", name="Anmelden").click()
        page.get_by_text("Keine offene Anfrage.").wait_for()
        page.get_by_role("button", name="Freigabe anfragen").click()
        expect(page.get_by_text("Warte auf Freigabe.")).to_be_visible()
        pending = admin("list")["requests"][0]
        admin("approve", {"requestId": pending["requestId"]})
        expect(page.locator("#customerPanel")).to_be_visible(timeout=10000)
        expect(page.locator("#customerResult")).to_contain_text("Verfügbar: 3 Packings")
        page.locator("#customerPanel").get_by_label("Anzahl", exact=True).fill("4")
        expect(page.locator("#customerResult")).to_contain_text("Auftrag nicht möglich")
        expect(page.locator("#warehousePanel")).to_be_hidden()
        assert not customer_routes, customer_routes
        browser_id=next(d["id"] for d in admin("list")["devices"] if d["platform"]=="browser" and d["user"]!="Admin")
        admin("revoke", {"id":browser_id})
        page.get_by_role("button", name="Freigabe erneut prüfen").click()
        expect(page.get_by_text("Gerät gesperrt. Bitte Admin kontaktieren.")).to_be_visible()
        expect(page.locator("#customerPanel")).to_be_hidden()
        # A separately approved browser admin can manage master data, but
        # customer and staff sessions never see the controls.
        page.get_by_role("button", name="Abmelden").click()
        page.get_by_label("E-Mail").fill("admin@example.invalid")
        page.get_by_label("Passwort").fill("local-only")
        page.get_by_role("button", name="Anmelden").click()
        page.get_by_text("Keine offene Anfrage.").wait_for()
        page.get_by_role("button", name="Freigabe anfragen").click()
        expect(page.get_by_text("Warte auf Freigabe.")).to_be_visible()
        pending = admin("list")["requests"][0]
        admin("approve", {"requestId": pending["requestId"]})
        expect(page.locator("#warehousePanel")).to_be_visible(timeout=10000)
        page.locator('[data-web-view="stock"]').click()
        expect(page.locator("#webAddArticle")).to_be_visible()
        page.locator("#webAddArticle").click()
        page.locator("#webArticleNumber").fill("0099")
        page.locator("#webArticleName").fill("Neuer Testartikel")
        page.locator("#webArticleLocation").fill("TEST")
        page.locator("#webArticleWarn").fill("1")
        page.locator("#webCatalogSave").click()
        expect(page.locator("#webCatalogDialog")).to_be_hidden()
        expect(page.locator("#webStockRows")).to_contain_text("0099")
        page.locator('[data-web-view="config"]').click()
        page.locator("#webAddInstruction").click()
        page.locator("#webInstructionName").fill("Test-Packing")
        page.locator("#webMaterialRows select").select_option("0099")
        page.locator("#webCatalogSave").click()
        expect(page.locator("#webCatalogDialog")).to_be_hidden()
        expect(page.locator("#webConfigRows")).to_contain_text("Test-Packing")
        page.locator('[data-web-view="exports"]').click()
        expect(page.locator('[data-export="backup"]')).to_be_visible()
        assert not issues, issues
        browser.close()
    print("Chromium: Anmeldung, Anfrage, Prüfcode, Reload, Freigabe, erneuter Login, Sperre und geschützte Lagerbuchung bestätigt (synthetische Daten, lokaler Worker).")
finally:
    server.terminate()
    server.wait(timeout=5)
