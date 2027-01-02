#!/usr/bin/env bash
# Dedicated preview emulator; retain host observations even if the guest disconnects.
set -euo pipefail
mkdir -p upgrade-debug
adb logcat -v threadtime -b crash -b system -b main -s AndroidRuntime:E ActivityManager:W chromium:E WaterStartup:I Capacitor/Console:E > upgrade-debug/android.log 2>&1 &
logpid=$!
# Record guest liveness without attaching to, or modifying, the game.
(
  while true; do
    date -u
    ps -eo pid,etimes,rss,stat,comm | grep -E 'qemu-system|emulator' || true
    timeout 4 adb get-state || true
    sleep 3
  done
) > upgrade-debug/guest.txt 2>&1 &
watchpid=$!
on_exit() {
  local result=$?
  kill "$logpid" "$watchpid" 2>/dev/null || true
  if (( result )); then
    { free -m; df -h /; cat /sys/fs/cgroup/memory.events 2>/dev/null || true; adb devices -l; sudo -n dmesg 2>/dev/null | grep -Ei "qemu|segfault|out of memory|killed process" | tail -30 || true; } > upgrade-debug/runner.txt 2>&1
  fi
}
trap on_exit EXIT
# sys.boot_completed can precede launcher readiness and WebView installation.
adb shell am wait-for-broadcast-idle
adb shell dumpsys webviewupdate > upgrade-debug/provider.txt
# Leave the Pixel 6 display and WebView graphics flags at their defaults.
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb shell wm size
adb shell wm density
cat upgrade-debug/provider.txt
node --import tsx tools/upgrade-60.mts android "$1" "$2" upgrade-result.json "${3:-60}"
