#!/usr/bin/env bash
set -euo pipefail
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
prepare="$(cd "$(dirname "$0")/.." && pwd)/scripts/prepare-android-sdk.sh"
export GITHUB_ENV="$root/github-env"
unset ANDROID_HOME ANDROID_SDK_ROOT

complete_sdk() {
  mkdir -p "$1/platforms/android-36" "$1/build-tools/36.0.0"
  printf 'fake jar\n' > "$1/platforms/android-36/android.jar"
  for tool in aapt aapt2 apksigner; do
    printf '#!/usr/bin/env bash\nexit 0\n' > "$1/build-tools/36.0.0/$tool"
    chmod +x "$1/build-tools/36.0.0/$tool"
  done
}

# Complete SDK, no sdkmanager at all: must not require it.
complete_sdk "$root/preinstalled sdk"
ANDROID_HOME="$root/preinstalled sdk" bash "$prepare"
grep -Fx "ANDROID_HOME=$root/preinstalled sdk" "$GITHUB_ENV"
grep -Fx "ANDROID_SDK_ROOT=$root/preinstalled sdk" "$GITHUB_ENV"

# Versioned command-line tools outside PATH; SDK_ROOT-only environment.
export ANDROID_SDK_ROOT="$root/incomplete"
mkdir -p "$ANDROID_SDK_ROOT/cmdline-tools/20.0/bin"
manager="$ANDROID_SDK_ROOT/cmdline-tools/20.0/bin/sdkmanager"
cat > "$manager" <<'FAKE'
#!/usr/bin/env bash
set -euo pipefail
[[ "$1" == "--sdk_root=$ANDROID_HOME" && "$2" == --install &&
   "$3" == 'platforms;android-36' && "$4" == 'build-tools;36.0.0' ]]
mkdir -p "$ANDROID_HOME/platforms/android-36" "$ANDROID_HOME/build-tools/36.0.0"
printf 'fake jar\n' > "$ANDROID_HOME/platforms/android-36/android.jar"
for tool in aapt aapt2 apksigner; do
  printf '#!/usr/bin/env bash\nexit 0\n' > "$ANDROID_HOME/build-tools/36.0.0/$tool"
  chmod +x "$ANDROID_HOME/build-tools/36.0.0/$tool"
done
FAKE
chmod +x "$manager"
bash "$prepare"
grep -Fx "ANDROID_HOME=$ANDROID_SDK_ROOT" "$GITHUB_ENV"

# Missing SDK or manager must fail; successful installer without files
# must also fail, rather than letting Gradle run with an incomplete SDK.
mkdir -p "$root/no-manager" "$root/no-files/cmdline-tools/latest/bin"
printf '#!/usr/bin/env bash\nexit 0\n' > "$root/no-files/cmdline-tools/latest/bin/sdkmanager"
chmod +x "$root/no-files/cmdline-tools/latest/bin/sdkmanager"
for invalid in missing no-manager no-files; do
  if ANDROID_HOME="$root/$invalid" bash "$prepare" > "$root/error" 2>&1; then
    echo "Unexpected preparation success for $invalid" >&2; exit 1
  fi
  grep -E 'not found|incomplete' "$root/error"
done
echo 'ANDROID SDK PREPARATION TEST PASS (synthetic files only)'
