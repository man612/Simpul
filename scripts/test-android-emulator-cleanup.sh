#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/android-emulator-cleanup.sh"
work=$(mktemp -d)
child=''
cleanup_test() {
  if [[ -n "$child" ]]; then kill -KILL "$child" 2>/dev/null || true; wait "$child" 2>/dev/null || true; fi
  rm -rf -- "$work"
}
trap cleanup_test EXIT
cat > "$work/adb" <<'MOCK'
#!/usr/bin/env bash
[[ "$*" == '-s emulator-test emu kill' ]] || exit 2
case "$MODE" in
  graceful) kill -TERM "$CHILD" ;;
  stalled) trap '' TERM; exec sleep 120 ;;
  ignored) exit 0 ;;
  *) exit 2 ;;
esac
MOCK
chmod +x "$work/adb"
run_case() {
  export MODE=$1
  if [[ "$MODE" == ignored ]]; then
    bash -c 'trap "" TERM; printf ready > "$1"; exec sleep 120' bash "$work/ready" &
  else
    bash -c 'printf ready > "$1"; exec sleep 120' bash "$work/ready" &
  fi
  child=$!
  export CHILD=$child
  local deadline=$((SECONDS + 5)) start=$SECONDS
  until [[ -s "$work/ready" ]]; do
    (( SECONDS < deadline )) || return 1
    sleep 0.1
  done
  stop_owned_emulator "$work/adb" emulator-test "$child" > "$work/result" 2>&1
  cat "$work/result"
  if kill -0 "$child" 2>/dev/null; then return 1; fi
  child=''
  (( SECONDS - start < 40 ))
  case "$MODE" in
    graceful) grep -Fx 'EMULATOR CLEANUP: stopped' "$work/result" ;;
    stalled) grep -Fx 'EMULATOR CLEANUP: graceful request failed or timed out' "$work/result"; grep -Fx 'EMULATOR CLEANUP: stopped after SIGTERM' "$work/result" ;;
    ignored) grep -Fx 'EMULATOR CLEANUP: stopped after SIGKILL' "$work/result" ;;
  esac
  rm -f "$work/ready"
}
run_case graceful
run_case stalled
run_case ignored
echo 'EMULATOR CLEANUP REGRESSION PASS (synthetic child processes only)'
