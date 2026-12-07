"""Give the rebuilt v5 baseline the rehearsal-only package ID."""
import re
from pathlib import Path

gradle = Path("android/app/build.gradle")
updated, count = re.subn(
    r"""(\bapplicationId\s+)(["'])ch\.zerogen\.zerostock\2""",
    r"\1\2ch.zerogen.zerostock.rehearsal\2", gradle.read_text(),
)
if count != 1:
    raise SystemExit("Expected exactly one original ZeroStock application ID")
gradle.write_text(updated)
