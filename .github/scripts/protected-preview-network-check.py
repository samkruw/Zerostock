"""Constrain the rehearsal APK to an isolated package, without network access."""
import json
import re
import sys
from pathlib import Path

manifest = Path("android/app/src/main/AndroidManifest.xml")
build = Path("android/app/build.gradle").read_text()
if sys.argv[1:] != ["--upgrade-baseline"]:
    assert not sys.argv[1:]
    stage = json.loads(Path("track-asset-hashes.json").read_text())
    assert stage["variant"] == "warehouse-rehearsal"
assert len(re.findall(r'\bapplicationId\s+"ch\.zerogen\.zerostock\.rehearsal"', build)) == 1
xml = manifest.read_text()
assert 'android:allowBackup="false"' in xml
assert 'android:usesCleartextTraffic="false"' in xml
assert 'xmlns:tools=' not in xml
xml, anchor = re.subn(r'<manifest xmlns:android="http://schemas.android.com/apk/res/android">',
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">', xml)
assert anchor == 1
xml, perm = re.subn(r'<uses-permission android:name="android.permission.INTERNET"\s*/>',
    '<uses-permission android:name="android.permission.INTERNET" tools:node="remove" />', xml)
assert perm == 1
manifest.write_text(xml)
