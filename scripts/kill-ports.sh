#!/usr/bin/env bash
# Free POC ports so concurrently/tsx can bind. macOS uses lsof; Linux also has lsof.
set -u
PORTS=(3000 4001 4002 4003 4004 4104 2525 2526)

kill_port() {
  local port="$1"
  local pids
  pids="$(lsof -nP -iTCP:"${port}" -sTCP:LISTEN -t 2>/dev/null || true)"
  if [[ -z "${pids}" ]]; then
    return 0
  fi
  echo "prestart: freeing port ${port} (pids: ${pids})"
  # shellcheck disable=SC2086
  kill ${pids} 2>/dev/null || true
}

for port in "${PORTS[@]}"; do
  kill_port "${port}"
done

for _ in 1 2 3 4 5; do
  busy=0
  for port in "${PORTS[@]}"; do
    if lsof -nP -iTCP:"${port}" -sTCP:LISTEN -t >/dev/null 2>&1; then
      busy=1
      break
    fi
  done
  if [[ "${busy}" -eq 0 ]]; then
    echo "prestart: ports are free"
    exit 0
  fi
  sleep 0.2
done

echo "prestart: force-killing remaining listeners"
for port in "${PORTS[@]}"; do
  pids="$(lsof -nP -iTCP:"${port}" -sTCP:LISTEN -t 2>/dev/null || true)"
  if [[ -n "${pids}" ]]; then
    # shellcheck disable=SC2086
    kill -9 ${pids} 2>/dev/null || true
  fi
done
sleep 0.2
echo "prestart: done"
