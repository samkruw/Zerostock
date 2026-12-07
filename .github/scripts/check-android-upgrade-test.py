#!/usr/bin/env python3
import runpy
import unittest
from pathlib import Path

gate = runpy.run_path(Path(__file__).with_name("check-android-upgrade.py"))
PACKAGE = gate["PACKAGE"]
SIGNER = gate["SIGNER"]
BADGING = f"package: name='{PACKAGE}' versionCode='42' versionName='5.3.4'\n"
SIGNED = (
    "Verified using v2 scheme (APK Signature Scheme v2): true\n"
    "Verified using v3 scheme (APK Signature Scheme v3): true\n"
    f"Number of signers: 1\nSigner #1 certificate SHA-256 digest: {SIGNER}\n"
)


class UpdateGateTests(unittest.TestCase):
    def test_read_package_version(self):
        self.assertEqual(gate["package_version"](BADGING), 42)

    def test_refuse_other_packages_and_debug(self):
        for b in (BADGING.replace(PACKAGE, PACKAGE + ".pilot"),
                  BADGING.replace(PACKAGE, PACKAGE + ".rehearsal"),
                  BADGING + "application-debuggable\n", BADGING * 2):
            with self.subTest(b=b), self.assertRaises(ValueError):
                gate["package_version"](b)

    def test_accept_trusted_single_signer(self):
        gate["verify_signature"](SIGNED)

    def test_refuse_untrusted_or_incomplete_signatures(self):
        for s in (SIGNED.replace(SIGNER, "0" * 64),
                  SIGNED.replace("signers: 1", "signers: 2"),
                  SIGNED + f"Signer #2 certificate SHA-256 digest: {'0' * 64}\n",
                  SIGNED.replace("v3): true", "v3): false"), ""):
            with self.subTest(s=s), self.assertRaises(ValueError):
                gate["verify_signature"](s)

    def test_reject_same_version_and_downgrade(self):
        gate["require_upgrade"](63, 64)
        gate["require_upgrade"](70, 71)
        for installed, candidate in ((63, 63), (63, 62), (60, 63), (70, 69)):
            with self.subTest(installed=installed, candidate=candidate), self.assertRaises(ValueError):
                gate["require_upgrade"](installed, candidate)


if __name__ == "__main__":
    unittest.main()
