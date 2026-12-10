#!/usr/bin/env bash
set -euo pipefail

# Hosted runner images may provide the SDK without exporting it or adding
# command-line tools to PATH. Do not reinstall a complete SDK.
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
if [[ ! -d "$sdk" ]]; then
  echo "Android SDK directory not found: $sdk" >&2
  exit 1
fi
export ANDROID_HOME="$sdk" ANDROID_SDK_ROOT="$sdk"

sdk_ready() {
  [[ -s "$sdk/platforms/android-36/android.jar" &&
     -x "$sdk/build-tools/36.0.0/aapt" &&
     -x "$sdk/build-tools/36.0.0/aapt2" &&
     -x "$sdk/build-tools/36.0.0/apksigner" ]]
}

if ! sdk_ready; then
  manager="$sdk/cmdline-tools/latest/bin/sdkmanager"
  if [[ ! -x "$manager" ]]; then
    manager=''
    for candidate in "$sdk"/cmdline-tools/*/bin/sdkmanager; do
      if [[ -x "$candidate" ]]; then manager="$candidate"; break; fi
    done
  fi
  if [[ -z "$manager" ]]; then
    echo "Android SDK 36 incomplete and sdkmanager not found under $sdk/cmdline-tools" >&2
    exit 1
  fi
  "$manager" --sdk_root="$sdk" --install 'platforms;android-36' 'build-tools;36.0.0'
fi
if ! sdk_ready; then
  echo "Android SDK 36 or Build Tools 36.0.0 incomplete after preparation: $sdk" >&2
  exit 1
fi

# GitHub Actions applies these variables to all following steps, including
# Gradle and the APK identity check. Keep both names consistent.
if [[ -n "${GITHUB_ENV:-}" ]]; then
  printf 'ANDROID_HOME=%s\nANDROID_SDK_ROOT=%s\n' "$sdk" "$sdk" >> "$GITHUB_ENV"
fi
echo "Android SDK 36 and Build Tools 36.0.0 ready: $sdk"
