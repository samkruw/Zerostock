"""Chromium with a local approval service and no external account access."""
import json
import os
from pathlib import Path
import subprocess
from urllib.request import Request, urlopen

from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[2]
origin = "https://zerostock-v6-pilot-sk26.blackwhitereligion.workers.dev"
app = origin + "/browser-pilot/"
server = subprocess.Popen(["node", str(root / "cloud-build/track-gateway/browser-pilot.qa-server.mjs")],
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
        export function initializeAuth(){return {currentUser:null};}
        const user={uid:'staff',getIdToken:async()=> 'staff'};
        export function onAuthStateChanged(auth,cb){
          auth.cb=cb; auth.currentUser=sessionStorage.fixtureAccount?user:null; queueMicrotask(()=>cb(auth.currentUser));
        }
        export async function signInWithEmailAndPassword(auth,email,password){
          if(email!=='test@example.invalid'|| password!=='local-only')throw Error('Fixture identity mismatch');
          sessionStorage.fixtureAccount='staff';auth.currentUser=user;auth.cb(user);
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
        if os.getenv("ZS_WAREHOUSE_QA") == "1":
            expect(page.locator("#warehouseStock")).to_have_text("4")
            page.get_by_label("Menge im Testlager").fill("2")
            page.get_by_role("button", name="Buchung im Testlager speichern").click()
            expect(page.get_by_text("Buchung gespeichert.")).to_be_visible()
            expect(page.locator("#warehouseStock")).to_have_text("6")
            page.get_by_label("Artikel im Testlager").select_option("container")
            page.get_by_label("Seriennummern").fill("0003\n0401")
            page.get_by_role("button", name="Buchung im Testlager speichern").click()
            expect(page.locator("#warehouseStock")).to_have_text("2")
            page.get_by_label("Bewegung im Testlager").select_option("out")
            page.get_by_label("Seriennummern").fill("0003")
            page.get_by_role("button", name="Buchung im Testlager speichern").click()
            expect(page.locator("#warehouseStock")).to_have_text("1")
        else:
            expect(page.locator("#stock")).to_have_text("0")
            page.get_by_label("Menge", exact=True).fill("2")
            page.get_by_role("button", name="Testbuchung ausführen").click()
            expect(page.get_by_text("Testbuchung gespeichert.")).to_be_visible()
            expect(page.locator("#stock")).to_have_text("2")
            page.get_by_label("Bewegung", exact=True).select_option("out")
            page.get_by_label("Menge", exact=True).fill("3")
            page.get_by_role("button", name="Testbuchung ausführen").click()
            expect(page.get_by_text("Nicht genug im Testbestand.")).to_be_visible()
            expect(page.locator("#stock")).to_have_text("2")
        page.get_by_role("button", name="Abmelden").click()
        page.get_by_label("E-Mail").fill("test@example.invalid")
        page.get_by_label("Passwort").fill("local-only")
        page.get_by_role("button", name="Anmelden").click()
        expect(page.get_by_text("Dieser Browser ist freigegeben.")).to_be_visible()
        browser_id = next(d["id"] for d in admin("list")["devices"] if d["platform"] == "browser")
        admin("revoke", {"id": browser_id})
        if os.getenv("ZS_WAREHOUSE_QA") != "1":
            page.get_by_role("button", name="Testbestand aktualisieren").click()
            expect(page.get_by_text("Browser nicht freigegeben. Bitte Status prüfen.")).to_be_visible()
            expect(page.get_by_role("button", name="Testbuchung ausführen")).to_be_disabled()
        page.get_by_role("button", name="Freigabe erneut prüfen").click()
        expect(page.get_by_text("Gerät gesperrt. Bitte Admin kontaktieren.")).to_be_visible()
        assert not issues, issues
        browser.close()
    print("Chromium: Anmeldung, Anfrage, Prüfcode, Reload, Freigabe, erneuter Login, Sperre und geschützte Testbuchung bestätigt (lokal).")
finally:
    server.terminate()
    server.wait(timeout=5)
