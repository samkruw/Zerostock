import importlib.util
import unittest
from pathlib import Path
from unittest.mock import patch

here = Path(__file__).resolve()
spec = importlib.util.spec_from_file_location("gate", here.parents[2] / ".github/scripts/check-android-update-set.py")
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)

class UpdateGateTests(unittest.TestCase):
    baseline = (gate.PACKAGE, 63, "5.3.4", gate.SIGNER, False)
    candidate = (gate.PACKAGE, 76, "6.0.0-rc.1", gate.SIGNER, False)
    recovery = (gate.PACKAGE, 77, "5.3.4", gate.SIGNER, False)

    def verify(self, candidate=None, recovery=None, minimum=75, baseline=None):
        with patch.object(gate, "inspect", side_effect=[baseline or self.baseline, candidate or self.candidate, recovery or self.recovery]):
            return gate.validate(None, None, None, None, minimum)

    def test_forward_update_and_recovery_order(self):
        self.assertEqual(self.verify(), (63, 76, 77))

    def test_earlier_signed_v6_build_blocks_equal_version(self):
        with self.assertRaisesRegex(ValueError, "höher als 75"):
            self.verify(candidate=(gate.PACKAGE, 75, "6.0.0-rc.1", gate.SIGNER, False))

    def test_higher_observed_code_extends_floor(self):
        with self.assertRaisesRegex(ValueError, "höher als 80"):
            self.verify(minimum=80)

    def test_cannot_lower_known_floor(self):
        with self.assertRaisesRegex(ValueError, "höher als 75"):
            self.verify(candidate=(gate.PACKAGE, 66, "6.0.0-rc.1", gate.SIGNER, False), minimum=63)

    def test_wrong_package_signer_or_debug(self):
        for index, replacement, match in [(0, gate.PACKAGE + ".pilot", "Paket"), (3, "0"*64, "Zertifikat"), (4, True, "Debug")]:
            broken = list(self.candidate)
            broken[index] = replacement
            with self.subTest(match=match), self.assertRaisesRegex(ValueError, match):
                self.verify(candidate=tuple(broken))

    def test_recovery_must_move_forward(self):
        with self.assertRaisesRegex(ValueError, "Rückfall.*höher"):
            self.verify(recovery=(gate.PACKAGE, 76, "5.3.4", gate.SIGNER, False))

    def test_baseline_and_recovery_must_be_v534(self):
        with self.assertRaisesRegex(ValueError, "Referenz"):
            self.verify(baseline=(gate.PACKAGE, 62, "5.3.3", gate.SIGNER, False))
        with self.assertRaisesRegex(ValueError, "Rückfall.*5.3.4"):
            self.verify(recovery=(gate.PACKAGE, 77, "6.0.0-rc.1", gate.SIGNER, False))

    def test_confirmation_requires_one_signer_and_both_schemes(self):
        prefix = "Signer #1 certificate SHA-256 digest: " + gate.SIGNER
        schemes = "\nVerified using v2 scheme (APK Signature Scheme v2): true\nVerified using v3 scheme (APK Signature Scheme v3): true"
        self.assertEqual(gate.get_signer(prefix + "\nNumber of signers: 1" + schemes), gate.SIGNER)
        self.assertEqual(gate.get_signer(prefix.replace("Signer #1", "V3 Signer") + "\nNumber of signers: 1" + schemes), gate.SIGNER)
        combined = prefix + "\n" + prefix.replace("Signer #1", "V2 Signer")
        self.assertEqual(gate.get_signer(combined + "\nNumber of signers: 1" + schemes), gate.SIGNER)
        for report in (combined.replace(gate.SIGNER, "0"*64, 1) + "\nNumber of signers: 1" + schemes, prefix + schemes, prefix + "\nNumber of signers: 2" + schemes,
                       prefix + "\nNumber of signers: 1", prefix + "\n" + prefix + "\nNumber of signers: 1" + schemes):
            with self.assertRaises(ValueError):
                gate.get_signer(report)

if __name__ == "__main__":
    unittest.main()
