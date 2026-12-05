"""Compare every packaged public asset with the build-time PWA and Android hashes."""
import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

p = argparse.ArgumentParser()
p.add_argument('src', type=Path)
p.add_argument('apk', type=Path)
args = p.parse_args()
expected = json.loads((args.src / 'track-asset-hashes.json').read_text())
web = {f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in (args.src/'www').iterdir()}
assert web == expected['pwa'] and 'container-track.js' not in web
android = expected['android']
ocr = {
    'tesseract.min.js', 'worker.min.js', 'eng.traineddata.gz',
    'tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js',
    'tesseract-core-lstm.wasm', 'tesseract-core-simd-lstm.wasm',
    'tesseract-LICENSE.md', 'tesseract-core-LICENSE'
}
assert set(android) == set(web) | {'container-track.js'} | {'track-ocr/' + name for name in ocr}
assert {name for name in web if web[name] != android[name]} == {'index.html'}
cordova_empty = hashlib.sha256(b'').hexdigest()
android = {**android,'cordova.js':cordova_empty,'cordova_plugins.js':cordova_empty}
with ZipFile(args.apk) as apk:
    result = {}
    for item in apk.infolist():
        if not item.is_dir() and item.filename.startswith('assets/public/'):
            name = item.filename.removeprefix('assets/public/')
            assert name not in result and name in android, name
            result[name] = hashlib.sha256(apk.read(item)).hexdigest()
assert result == android, 'Final APK public assets differ from tested staging manifest'
print('Verified all signed APK public assets, PWA allowlist and Android-only entry point.')
