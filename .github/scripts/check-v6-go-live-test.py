#!/usr/bin/env python3
import copy
import json
import runpy
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
gate = runpy.run_path(HERE / "check-v6-go-live.py")
actual = json.loads((HERE.parent.parent / "docs/zerostock-v6-startfreigabe.json").read_text())
complete = {"schema_version": 1, "environment": "production",
    "checks": {key: {"status": "passed", "evidence": f"Testbeleg {key}"} for key in gate["CHECKS"]}}


class ReleaseReviewTests(unittest.TestCase):
    def test_actual_offline_only_evidence_cannot_release(self):
        waiting = gate["blockers"](actual)
        self.assertIn(gate["CHECKS"]["production_signed_apk"], waiting)
        self.assertIn(gate["CHECKS"]["protected_two_phone_sync"], waiting)
        self.assertIn(gate["CHECKS"]["owner_go_live"], waiting)
        self.assertNotIn(gate["CHECKS"]["offline_upgrade"], waiting)

    def test_no_evidence_or_missing_owner_stays_blocked(self):
        sample = copy.deepcopy(complete)
        sample["checks"].pop("owner_go_live")
        sample["checks"]["production_signed_apk"].pop("evidence")
        self.assertEqual(len(gate["blockers"](sample)), 2)

    def test_wrong_environment_and_status_rejected(self):
        for key, value in [("environment", "pilot"), ("schema_version", 2)]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                gate["blockers"]({**complete, key: value})
        sample = copy.deepcopy(complete)
        sample["checks"]["owner_go_live"]["status"] = "assumed"
        with self.assertRaises(ValueError):
            gate["blockers"](sample)

    def test_complete_synthetic_checklist_is_valid(self):
        self.assertEqual(gate["blockers"](complete), [])


if __name__ == "__main__":
    unittest.main()
