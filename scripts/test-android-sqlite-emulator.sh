#!/usr/bin/env bash
set -euo pipefail

# Never target the owner's local computer, an attached phone or a shared runner.
if [[ "${GITHUB_ACTIONS:-}" != true || "${RUNNER_ENVIRONMENT:-}" != github-hosted || "${RUNNER_OS:-}" != Linux ]]; then
  echo 'Android rehearsal requires a disposable GitHub-hosted Linux runner' >&2; exit 1
fi
sdk=${ANDROID_HOME:?SDK preparation must run first}
work=$(mktemp -d "${RUNNER_TEMP:?}/simpul-android-rehearsal.XXXXXX")
export ANDROID_AVD_HOME="$work/avd"
mkdir -p "$ANDROID_AVD_HOME"
serial=emulator-5580
adb="$sdk/platform-tools/adb"
emulator="$sdk/emulator/emulator"
pid=''
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
source "$script_dir/android-emulator-cleanup.sh"
cleanup() {
  local status=$? stopped=true
  trap - EXIT
  if [[ -n "$pid" ]] && ! stop_owned_emulator "$adb" "$serial" "$pid"; then
    stopped=false
    if [[ "$status" == 0 ]]; then status=1; fi
  fi
  if [[ "$status" != 0 && -f "$work/emulator.log" ]]; then tail -n 100 "$work/emulator.log" >&2 || true; fi
  if [[ "$stopped" == true ]]; then
    if ! rm -rf -- "$work"; then
      echo 'EMULATOR CLEANUP FAILED: temporary directory removal' >&2
      if [[ "$status" == 0 ]]; then status=1; fi
    fi
  else
    echo 'EMULATOR CLEANUP: retaining disposable runner directory for diagnostics' >&2
  fi
  exit "$status"
}
trap cleanup EXIT
timeout --kill-after=2s 90s bash "$script_dir/test-android-emulator-cleanup.sh"
mkdir -p "$work/jvm-classes" "$work/jvm-staging"
javac --release 8 -d "$work/jvm-classes" android/app/src/main/java/id/simpul/fieldbook/NativeTransferStaging.java
javac -cp "$work/jvm-classes" -d "$work/jvm-classes" tests/native-jvm/Probe.java
timeout --kill-after=2s 30s java -cp "$work/jvm-classes" id.simpul.fieldbook.Probe parent "$work/jvm-staging"
mkdir -p "$work/jvm-recovery"
javac --release 8 -d "$work/jvm-classes" android/app/src/main/java/id/simpul/fieldbook/NativeRecoveryFiles.java
javac -cp "$work/jvm-classes" -d "$work/jvm-classes" tests/native-jvm/RecoveryProbe.java
timeout --kill-after=2s 30s java -cp "$work/jvm-classes" id.simpul.fieldbook.RecoveryProbe "$work/jvm-recovery"

image='system-images;android-36;google_apis;x86_64'
manager=''
for candidate in "$sdk/cmdline-tools/latest/bin/sdkmanager" "$sdk"/cmdline-tools/*/bin/sdkmanager; do
  if [[ -x "$candidate" && -x "$(dirname "$candidate")/avdmanager" ]]; then manager="$candidate"; break; fi
done
[[ -n "$manager" ]] || { echo 'SDK command-line tools missing' >&2; exit 1; }
avdmanager="$(dirname "$manager")/avdmanager"
packages=()
[[ -x "$adb" ]] || packages+=('platform-tools')
[[ -x "$emulator" ]] || packages+=('emulator')
[[ -s "$sdk/system-images/android-36/google_apis/x86_64/system.img" ]] || packages+=("$image")
if (( ${#packages[@]} )); then "$manager" --sdk_root="$sdk" --install "${packages[@]}"; fi
[[ -x "$adb" && -x "$emulator" ]]
[[ -c /dev/kvm ]] || { echo 'Hosted runner has no KVM acceleration device' >&2; exit 1; }
# Permission change is restricted to this disposable hosted VM.
if [[ ! -r /dev/kvm || ! -w /dev/kvm ]]; then sudo chmod a+rw /dev/kvm; fi
"$emulator" -accel-check
"$adb" start-server
if "$adb" devices | grep -q "^$serial[[:space:]]"; then echo 'Reserved emulator serial already in use' >&2; exit 1; fi
printf 'no\n' | "$avdmanager" create avd -n simpul-rehearsal -k "$image" -p "$ANDROID_AVD_HOME/device.avd"
"$emulator" -avd simpul-rehearsal -port 5580 -accel on -gpu swiftshader -no-window -no-audio -no-boot-anim -no-snapshot -memory 2048 -cores 2 >"$work/emulator.log" 2>&1 &
pid=$!
timeout 240 "$adb" -s "$serial" wait-for-device
deadline=$((SECONDS+300))
until [[ "$(timeout 10 "$adb" -s "$serial" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)" == 1 ]]; do
  kill -0 "$pid" || { echo 'Emulator exited before boot' >&2; exit 1; }
  (( SECONDS < deadline )) || { echo 'Emulator boot timeout' >&2; exit 1; }
  sleep 3
done
[[ "$("$adb" -s "$serial" shell getprop ro.build.version.sdk | tr -d '\r')" == 36 ]]
timeout 120 "$adb" -s "$serial" install android/app/build/outputs/apk/debug/app-debug.apk
timeout 120 "$adb" -s "$serial" install -t android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
timeout 180 "$adb" -s "$serial" shell am instrument -w -r -e class id.simpul.fieldbook.ScopedRecordDatabaseTest,id.simpul.fieldbook.NativeSessionWorkerTest,id.simpul.fieldbook.NativeSessionOwnerTest,id.simpul.fieldbook.NativeGrantResolverTest,id.simpul.fieldbook.NativeCapacitorBridgeTest,id.simpul.fieldbook.NativeTransferStagingTest,id.simpul.fieldbook.NativeRecoveryTest id.simpul.fieldbook.test/androidx.test.runner.AndroidJUnitRunner | tr -d '\r' | tee "$work/test.log"
grep -Eq '^OK \(29 tests\)' "$work/test.log"
grep -Fx 'INSTRUMENTATION_CODE: -1' "$work/test.log"
if grep -Eq 'FAILURES!!!|INSTRUMENTATION_FAILED|INSTRUMENTATION_ABORTED' "$work/test.log"; then exit 1; fi
echo 'ANDROID SQLITE EMULATOR REHEARSAL PASS (synthetic native database only)'
