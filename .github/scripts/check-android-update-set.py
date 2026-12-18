#!/usr/bin/env python3
"""Read-only preflight for an already signed ZeroStock APK update set."""

import argparse
import hashlib
from pathlib import Path
import re
import subprocess
import sys

PACKAGE = "ch.zerogen.zerostock"
SIGNER = "ea278794174af099e57faae01bc8c209a0fbc4fd95dfb3b702d8fa75a9436f8a"
BASELINE_SHA256 = "39b8cd826d19a1d4fc246f82133082c14823fbe7273c3cb34f43b71b9268ac3d"
KNOWN_FLOOR = 75  # Original-signed V6 test artifact, Android APK workflow run #75.


def report(tool, *args):
    return subprocess.run([str(tool.resolve()), *args], check=True, capture_output=True, text=True, timeout=60).stdout


def get_signer(signature):
    lines = signature.splitlines()
    if [line for line in lines if line.startswith("Number of signers:")] != ["Number of signers: 1"]:
        raise ValueError("Genau ein APK-Signer ist erforderlich.")
    for version in (2, 3):
        if f"Verified using v{version} scheme (APK Signature Scheme v{version}): true" not in lines:
            raise ValueError(f"APK-Signaturschema v{version} fehlt oder ist ungültig.")
    # Recent apksigner releases may label certificates per signature scheme.
    rows = re.findall(r"^(Signer #1|V[0-9.]+ Signer) certificate SHA-256 digest: ([0-9a-f]{64})$",
                      signature, re.MULTILINE)
    labels = {label for label, digest in rows}
    digests = {digest for label, digest in rows}
    if len(digests) != 1 or len(labels) != len(rows):
        raise ValueError("APK-Zertifikat konnte nicht eindeutig ermittelt werden.")
    return next(iter(digests))


def inspect(tools, apk):
    apk = str(apk.resolve(strict=True))
    signer = get_signer(report(tools / "apksigner", "verify", "--verbose", "--print-certs", apk))
    lines = report(tools / "aapt", "dump", "badging", apk).splitlines()
    first = lines[0] if lines else ""
    fields = re.match(r"^package: name='([^']+)' versionCode='([0-9]{1,10})' versionName='([^']+)'(?: |$)", first)
    if not fields or not 0 < int(fields[2]) <= 2_100_000_000:
        raise ValueError("APK-Paket oder Buildnummer ist nicht lesbar.")
    return fields[1], int(fields[2]), fields[3], signer, "application-debuggable" in lines


def validate(tools, baseline, candidate, recovery, observed_floor):
    if not 0 <= observed_floor <= 2_100_000_000:
        raise ValueError("Ungültige zusätzlich beobachtete Buildnummer.")
    floor = max(KNOWN_FLOOR, observed_floor)
    def checked(label, path):
        package, code, version, signer, debug = inspect(tools, path)
        if package != PACKAGE:
            raise ValueError(f"{label}: falsches Paket.")
        if signer != SIGNER:
            raise ValueError(f"{label}: falsches Zertifikat.")
        if debug:
            raise ValueError(f"{label}: Debug-APK nicht zugelassen.")
        return code, version

    base_code, base_version = checked("Referenz", baseline)
    if (base_code, base_version) != (63, "5.3.4"):
        raise ValueError("Referenz ist nicht die veröffentlichte V5.3.4.")
    new_code, new_version = checked("Kandidat", candidate)
    if new_code <= floor:
        raise ValueError(f"Kandidat: Buildnummer muss höher als {floor} sein.")
    if not re.fullmatch(r"6\.[0-9]+\.[0-9]+(?:-(?:beta|rc)\.[1-9][0-9]*)?", new_version):
        raise ValueError("Kandidat: keine unterstützte V6-Versionsbezeichnung.")
    recovery_code, recovery_version = checked("Rückfall", recovery)
    if recovery_code <= new_code:
        raise ValueError(f"Rückfall: Buildnummer muss höher als {new_code} sein.")
    if recovery_version != "5.3.4":
        raise ValueError("Rückfall: Versionsbezeichnung 5.3.4 erforderlich.")
    return base_code, new_code, recovery_code


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build-tools", required=True, type=Path)
    parser.add_argument("--observed-floor", type=int, required=True,
                        help="Highest known original-signed code across artifacts and the target device.")
    parser.add_argument("baseline", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("recovery", type=Path)
    args = parser.parse_args()
    try:
        with args.baseline.open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != BASELINE_SHA256:
                raise ValueError("Referenz-APK stimmt nicht mit dem veröffentlichten Download überein.")
        baseline, candidate, recovery = validate(args.build_tools, args.baseline,
                                                  args.candidate, args.recovery, args.observed_floor)
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        print(f"Update blockiert: {exc}", file=sys.stderr)
        return 1
    print(f"APK-Metadaten gültig: {baseline} → {candidate} → {recovery}. Kein Geräte- oder Freigabetest.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
