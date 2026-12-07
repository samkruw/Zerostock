#!/usr/bin/env python3
import runpy
import unittest
from pathlib import Path

review = runpy.run_path(Path(__file__).with_name("review-v6-candidate.py"))
ROOT = review["ROOT"]
real_read = lambda name: (ROOT / name).read_text(encoding="utf-8")


class IsolationReviewTests(unittest.TestCase):
    def test_expected_artifacts_are_local_only(self):
        self.assertEqual(review["verify_isolation"](real_read), [])

    def test_added_workflow_push_or_artifact_is_not_silently_accepted(self):
        path = ".github/workflows/v6-protected-blank-start-check.yml"
        def altered(name):
            text = real_read(name)
            if name == path:
                return text.replace("contents: read", "contents: write") + " actions/upload-artifact@v4"
            return text
        issues = review["verify_isolation"](altered)
        self.assertTrue(any("contents: write" in issue for issue in issues))
        self.assertTrue(any("upload-artifact" in issue for issue in issues))

    def test_missing_network_isolation_is_reported(self):
        def altered(name):
            text = real_read(name)
            return text.replace('tools:node="remove"', 'tools:node="merge"')
        self.assertTrue(any("tools:node" in issue for issue in review["verify_isolation"](altered)))


if __name__ == "__main__":
    unittest.main()
