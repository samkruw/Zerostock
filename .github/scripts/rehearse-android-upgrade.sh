#!/usr/bin/env bash
set -euo pipefail
unset ANDROID_SDK_HOME
export ANDROID_SERIAL=emulator-5554
package=ch.zerogen.zerostock.rehearsal
app="$package/ch.zerogen.zerostock.MainActivity"
baseline="$1"
candidate="$2"
recovery="$3"
adb="$(command -v adb)"
emulator="$(command -v emulator)"
log="$RUNNER_TEMP/zerostock-rehearsal-emulator.log"
marker_name=update-rehearsal-marker.txt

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
  echo 'Cannot access the app-private test file on this isolated emulator.' >&2
  exit 1
fi
"$adb" shell input keyevent 82

assert_started() {
  local launch
  launch=$("$adb" shell am start -W -n "$app")
  printf '%s\n' "$launch"
  grep -q '^Status: ok' <<< "$launch"
  sleep 3
  "$adb" shell pidof "$package"
}

assert_version() {
  local installed
  installed=$("$adb" shell dumpsys package "$package")
  grep -Eq "^[[:space:]]+versionCode=$1([[:space:]]|$)" <<< "$installed"
}

"$adb" install --no-streaming "$baseline"
assert_version 63
assert_started
"$adb" shell am force-stop "$package"
data="/data/user/0/$package"
marker="$data/files/$marker_name"
store_private_marker() {
  local file="$1" value="$2"
  "$adb" shell "test -d '$data' && mkdir -p '$data/files' &&
    uid=\$(stat -c %u '$data') && gid=\$(stat -c %g '$data') &&
    chown \"\$uid:\$gid\" '$data/files' &&
    printf %s '$value' > '$file' &&
    chown \"\$uid:\$gid\" '$file' && chmod 600 '$file' &&
    restorecon '$data/files' '$file'"
  [[ "$("$adb" exec-out cat "$file")" == "$value" ]]
}
sample=$(openssl rand -hex 24)
store_private_marker "$marker" "$sample"
before=$("$adb" shell stat -c %u "$data" | tr -d '\r')

"$adb" install -r --no-streaming "$candidate"
assert_version 64
assert_started
[[ "$("$adb" exec-out cat "$marker")" == "$sample" ]]
[[ "$("$adb" shell stat -c %u "$data" | tr -d '\r')" == "$before" ]]
v6_marker="$data/files/recovery-rehearsal-v6.txt"
v6_sample=$(openssl rand -hex 24)
store_private_marker "$v6_marker" "$v6_sample"
if "$adb" install -r --no-streaming "$baseline" >"$RUNNER_TEMP/zerostock-downgrade.txt" 2>&1; then
  echo 'Unexpected rollback to lower version' >&2
  exit 1
fi
grep -F 'INSTALL_FAILED_VERSION_DOWNGRADE' "$RUNNER_TEMP/zerostock-downgrade.txt"
assert_version 64
[[ "$("$adb" exec-out cat "$marker")" == "$sample" ]]
[[ "$("$adb" exec-out cat "$v6_marker")" == "$v6_sample" ]]

# This APK uses old source but a higher versionCode, not a forced downgrade.
"$adb" install -r --no-streaming "$recovery"
assert_version 65
assert_started
[[ "$("$adb" exec-out cat "$marker")" == "$sample" ]]
[[ "$("$adb" exec-out cat "$v6_marker")" == "$v6_sample" ]]
[[ "$("$adb" shell stat -c %u "$data" | tr -d '\r')" == "$before" ]]
{
  echo 'Offline Android update and recovery rehearsal passed (V5 code 63 → V6 code 64 → V5 source code 65).'
  echo 'Same test signer, both synthetic app-private files retained, direct downgrade rejected.'
  echo 'Does not verify datastore compatibility, production signing, user photos, or online booking.'
} >>"$GITHUB_STEP_SUMMARY"
