#!/usr/bin/env python3
"""Read-only consistency check for the offline V6 candidate. Never deploys."""
import json
import runpy
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
gate = runpy.run_path(Path(__file__).with_name("check-v6-go-live.py"))


def verify_isolation(read):
    checks = (
        (".github/workflows/v6-protected-blank-start-check.yml",
         ["branches: [feat/v6-android-upgrade-gate]", "contents: read", "demo-zerostock-device-approval", "openingBookOption"],
         ["contents: write", "secrets.", "actions/upload-artifact", "workflow_dispatch", "release create"]),
        (".github/workflows/v6-android-upgrade-rehearsal.yml",
         ["branches: [feat/v6-android-upgrade-gate]", "contents: read", "rehearsal", "recovery.cert"],
         ["contents: write", "secrets.", "actions/upload-artifact", "workflow_dispatch", "release create"]),
        (".github/scripts/protected-preview-network-check.py",
         ["ch\\.zerogen\\.zerostock\\.rehearsal", "android.permission.INTERNET", 'tools:node="remove"'],
         []),
        ("cloud-build/stage-android.mjs",
         ["Warehouse rehearsal must not use a live project or endpoint.", "warehouse-staging.zerostock.invalid"],
         []),
    )
    issues = []
    for path, required, forbidden in checks:
        text = read(path)
        issues.extend(f"{path}: fehlt {token}" for token in required if token not in text)
        issues.extend(f"{path}: unerwartet {token}" for token in forbidden if token in text)
    return issues


def main():
    try:
        read = lambda path: (ROOT / path).read_text(encoding="utf-8")
        issues = verify_isolation(read)
        pending = gate["blockers"](json.loads(read("docs/zerostock-v6-startfreigabe.json")))
    except (OSError, ValueError) as error:
        print(f"Prüfung abgebrochen: {error}", file=sys.stderr)
        return 2
    if issues:
        print("Kandidatenprüfung fehlgeschlagen:")
        print("\n".join("- " + x for x in issues))
        return 2
    print("Kandidatenprüfung bestanden: Grenzen der isolierten Testläufe stimmen.")
    if pending:
        print("NICHT UMSTELLEN. Ungeprüft oder ohne Beleg:")
        print("\n".join("- " + x for x in pending))
        return 1
    print("Freigabeliste vollständig. Belege und Freigabe manuell prüfen; nichts wurde bereitgestellt.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
