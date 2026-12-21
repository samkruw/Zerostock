#!/usr/bin/env bash
set -euo pipefail
unset ANDROID_SDK_HOME
export ANDROID_SERIAL=emulator-5554
package=ch.zerogen.zerostock.rehearsal
app="$package/ch.zerogen.zerostock.MainActivity"
adb="$(command -v adb)"
emulator="$(command -v emulator)"
log="$RUNNER_TEMP/zerostock-rehearsal-emulator.log"

test -s "$ANDROID_AVD_HOME/zerostock_upgrade.ini"
"$emulator" -list-avds | grep -Fx zerostock_upgrade
"$adb" start-server
"$emulator" -avd zerostock_upgrade -port 5554 -accel on -no-window -no-audio \
  -no-snapshot -no-boot-anim -no-metrics -gpu swiftshader >"$log" 2>&1 &
emu_pid=$!
trap 'code=$?; if (( code != 0 )); then tail -80 "$log"; fi; kill "$emu_pid" 2>/dev/null || true' EXIT
for i in {1..120}; do
  if [[ "$(timeout 5 "$adb" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)" == 1 ]]; then break; fi
  kill -0 "$emu_pid"
  sleep 2
done
[[ "$("$adb" shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]
# On a freshly booted AOSP image the first request can race the
# adbd restart. The UID check, not the request's output, controls success.
for i in {1..30}; do
  if [[ "$(timeout 4 "$adb" shell id -u 2>/dev/null | tr -d '\r' || true)" == 0 ]]; then break; fi
  if (( i % 4 == 1 )); then timeout 5 "$adb" root || true; fi
  kill -0 "$emu_pid"
  sleep 2
done
if [[ "$("$adb" shell id -u | tr -d '\r')" != 0 ]]; then
  echo 'Cannot read the app-private test evidence on this isolated emulator.' >&2
  exit 1
fi
"$adb" shell input keyevent 82


data="/data/user/0/$package"
for phase in baseline candidate recovery; do
  apk="$RUNNER_TEMP/zerostock-$phase.apk"
  case "$phase" in
    baseline) code=76; "$adb" install --no-streaming "$apk";;
    candidate) code=77; "$adb" install -r --no-streaming "$apk";;
    recovery) code=78; "$adb" install -r --no-streaming "$apk";;
  esac
  installed=$("$adb" shell dumpsys package "$package")
  grep -Eq "^[[:space:]]+versionCode=$code([[:space:]]|$)" <<< "$installed"
  launch=$("$adb" shell am start -W -n "$app")
  grep -q '^Status: ok' <<< "$launch"
  proof="$data/files/proof-$phase.txt"
  verdict=''
  for i in {1..40}; do
    verdict=$("$adb" exec-out cat "$proof" 2>/dev/null || true)
    [[ $verdict != "PASS $phase" && $verdict != "FAIL $phase:"* ]] || break
    sleep 2
  done
  printf '%s
' "$verdict"
  if [[ $verdict != "PASS $phase" ]]; then
    "$adb" logcat -d -t 100
    exit 1
  fi
  "$adb" shell am force-stop "$package"
done
printf '%s
' 'Passed: in-place V6 Android update and recovery (76 → 77 → 78).' \
  'Native SQLite and local JPEGs, archive creation, and synthetic pending-event continuity verified.' \
  'No production signing, real Firebase login, camera, Share UI or release tested.' >> "$GITHUB_STEP_SUMMARY"
