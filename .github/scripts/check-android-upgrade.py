#!/usr/bin/env python3
"""Read-only production upgrade gate. Never signs, installs, or publishes."""
import argparse
import re
import subprocess
from pathlib import Path

PACKAGE = "ch.zerogen.zerostock"
PUBLISHED_VERSION_CODE = 63  # ZeroStock v5.3.4, the verified public reference
SIGNER = "ea278794174af099e57faae01bc8c209a0fbc4fd95dfb3b702d8fa75a9436f8a"
SIGNER_LINE = re.compile(r"(?:Signer #[0-9]+|V[0-9.]+ Signer:) certificate SHA-256 digest: ([0-9a-fA-F]{64})")
PACKAGE_LINE = re.compile(r"^package: name='([^']+)' versionCode='([1-9][0-9]*)'", re.M)


def package_version(report):
    matches = PACKAGE_LINE.findall(report)
    if len(matches) != 1 or matches[0][0] != PACKAGE:
        raise ValueError("not the production ZeroStock app ID")
    if re.search(r"^application-debuggable(?:\s|$)", report, re.M):
        raise ValueError("debuggable APK")
    return int(matches[0][1])


def verify_signature(report):
    lines = report.splitlines()
    digests = {m[1].lower() for line in lines if (m := SIGNER_LINE.fullmatch(line))}
    if digests != {SIGNER} or lines.count("Number of signers: 1") != 1:
        raise ValueError("APK does not have the one trusted production signer")
    for scheme in (2, 3):
        if f"Verified using v{scheme} scheme (APK Signature Scheme v{scheme}): true" not in lines:
            raise ValueError(f"verified APK signature v{scheme} is required")


def inspect(apk, build_tools):
    apk = apk.resolve(strict=True)
    if not apk.is_file():
        raise ValueError("APK must be a regular file")
    def sdk(*args):
        return subprocess.run(
            [str(build_tools / args[0]), *args[1:], str(apk)],
            check=True, capture_output=True, text=True, timeout=60,
        ).stdout
    verify_signature(sdk("apksigner", "verify", "--verbose", "--print-certs"))
    return package_version(sdk("aapt", "dump", "badging"))


def require_upgrade(installed_version, candidate_version):
    if candidate_version <= max(installed_version, PUBLISHED_VERSION_CODE):
        raise ValueError("candidate versionCode must exceed the installed and published versionCodes")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build-tools", type=Path, required=True)
    parser.add_argument("installed_apk", type=Path)
    parser.add_argument("candidate_apk", type=Path)
    args = parser.parse_args()
    versions = {}
    for label, apk in (("installed reference", args.installed_apk), ("candidate", args.candidate_apk)):
        try:
            versions[label] = inspect(apk, args.build_tools.resolve(strict=True))
        except (OSError, subprocess.SubprocessError, ValueError) as error:
            parser.exit(1, f"{label}: {error}\n")
    try:
        require_upgrade(versions["installed reference"], versions["candidate"])
    except ValueError as error:
        parser.exit(1, f"{error}\n")
    print(f"APK identity and increasing version verified: {versions['installed reference']} -> {versions['candidate']}")
    print("This does not verify app-data retention, installation, or server readiness.")


if __name__ == "__main__":
    main()
