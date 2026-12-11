# Sourced by the disposable hosted-runner rehearsal only.
# The PID must belong to the emulator child launched by the calling shell.
wait_owned_emulator_exit() {
  local child=$1 deadline=$((SECONDS + $2))
  while kill -0 "$child" 2>/dev/null; do
    if (( SECONDS >= deadline )); then return 1; fi
    sleep 0.2
  done
  # Bash has already reaped the child; collect its exit status without blocking.
  wait "$child" 2>/dev/null || true
}

stop_owned_emulator() {
  local adb=$1 serial=$2 child=$3
  echo 'EMULATOR CLEANUP: requesting graceful shutdown'
  if ! timeout --kill-after=2s 10s "$adb" -s "$serial" emu kill >/dev/null 2>&1; then
    echo 'EMULATOR CLEANUP: graceful request failed or timed out' >&2
  fi
  if wait_owned_emulator_exit "$child" 10; then
    echo 'EMULATOR CLEANUP: stopped'
    return 0
  fi
  echo 'EMULATOR CLEANUP: escalating to SIGTERM' >&2
  kill -TERM "$child" 2>/dev/null || true
  if wait_owned_emulator_exit "$child" 5; then
    echo 'EMULATOR CLEANUP: stopped after SIGTERM'
    return 0
  fi
  echo 'EMULATOR CLEANUP: escalating to SIGKILL' >&2
  kill -KILL "$child" 2>/dev/null || true
  if wait_owned_emulator_exit "$child" 5; then
    echo 'EMULATOR CLEANUP: stopped after SIGKILL'
    return 0
  fi
  echo 'EMULATOR CLEANUP FAILED: owned child still alive' >&2
  return 1
}
