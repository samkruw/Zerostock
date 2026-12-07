#!/usr/bin/env python3
"""Review a release evidence register. Never deploys or authorizes deployment."""
import json
import sys
from pathlib import Path

CHECKS = {
    "offline_upgrade": "Offline-Update im Emulator",
    "protected_local_booking": "geschützte Buchung im lokalen Test",
    "opening_stock_rehearsal": "Erstaufnahme im isolierten Android-/Firebase-Test",
    "synthetic_capacity_and_reconnect": "Bestandsgrenzen und Netzabbruch mit synthetischen Daten",
    "android_recovery_rehearsal": "Android-Rückfall ohne Deinstallation im Emulator",
    "production_backend": "Produktivkonfiguration getrennt und ohne Tarifwechsel geprüft",
    "production_signed_apk": "V6-APK mit Arbeits-App-Signatur und höherem Versionscode geprüft",
    "data_retention_on_test_phone": "Update und Erhalt lokaler Daten auf einem Testhandy geprüft",
    "protected_two_phone_sync": "geschützte Synchronisation und Buchungen auf zwei Handys abgenommen",
    "server_device_and_browser_access": "Geräte- und Browserzugriff sowie Sperren serverseitig abgenommen",
    "admin_recovery": "Erstfreigabe und Ausweich-Admin geprüft",
    "opening_stock": "echter Nullstart und reguläre Erstaufnahme ohne Alt-/Testdaten abgenommen",
    "capacity_and_offline_policy": "Bestandsumfang und Verhalten bei Netzverlust abgenommen",
    "rollback": "Rückfall ohne Löschung oder Fremdbuchungen geprüft",
    "owner_go_live": "ausdrückliche Freigabe zum Produktivwechsel dokumentiert",
}


def blockers(register):
    if not isinstance(register, dict) or type(register.get("schema_version")) is not int or register["schema_version"] != 1 or register.get("environment") != "production":
        raise ValueError("Falsche Version oder Umgebung der Freigabeliste.")
    checks = register.get("checks")
    if not isinstance(checks, dict) or not checks.keys() <= CHECKS.keys():
        raise ValueError("Ungültige oder unbekannte Freigabepunkte.")
    missing = []
    for key, label in CHECKS.items():
        check = checks.get(key, {})
        if not isinstance(check, dict) or check.get("status", "open") not in ("passed", "open"):
            raise ValueError(f"Ungültiger Status: {key}.")
        if check.get("status") != "passed":
            missing.append(label)
            continue
        evidence = check.get("evidence")
        if not isinstance(evidence, str) or not evidence.strip():
            missing.append(f"{label} (Beleg fehlt)")
    return missing


def main():
    if len(sys.argv) != 2:
        print("Aufruf: check-v6-go-live.py FREIGABELISTE.json", file=sys.stderr)
        return 2
    try:
        pending = blockers(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")))
    except (OSError, ValueError) as error:
        print(f"Nicht freigeben: {error}", file=sys.stderr)
        return 2
    if pending:
        print("NICHT UMSTELLEN. Offen:")
        for label in pending:
            print("- " + label)
        return 1
    print("Freigabeliste vollständig. Belege und Freigabe vor Aktionen manuell verifizieren.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
