#!/usr/bin/env bash
# Dedicated preview emulator; retain host observations even if the guest disconnects.
set -euo pipefail
mkdir -p upgrade-debug
adb logcat -v threadtime -b crash -b system -b main -s AndroidRuntime:E ActivityManager:W chromium:E WaterStartup:I Capacitor/Console:E > upgrade-debug/android.log 2>&1 &
logpid=$!
canvas_fixture=0
on_exit() {
  local result=$?
  kill "$logpid" 2>/dev/null || true
  if (( canvas_fixture )); then timeout 5 adb shell rm -f /data/local/tmp/webview-command-line || true; fi
  if (( result )); then
    { free -m; df -h /; cat /sys/fs/cgroup/memory.events 2>/dev/null || true; adb devices -l; sudo -n dmesg 2>/dev/null | grep -Ei "qemu|segfault|out of memory|killed process" | tail -30 || true; } > upgrade-debug/runner.txt 2>&1
  fi
}
trap on_exit EXIT
# sys.boot_completed can precede launcher readiness and WebView installation.
adb shell am wait-for-broadcast-idle
adb shell dumpsys webviewupdate > upgrade-debug/provider.txt
# The hosted SwiftShader guest has exited while the unmodified 0.60 APK
# initializes WebGL. Keep both APKs intact and use the Android WebView Canvas
# fallback for the persistence check only, on the disposable AOSP guest.
if [[ "${GITHUB_ACTIONS:-}" == true && "$(adb shell getprop ro.kernel.qemu)" == 1 && "$(adb shell getprop ro.debuggable)" == 1 ]]; then
  if adb shell test ! -e /data/local/tmp/webview-command-line; then
    adb shell "echo '_ --disable-webgl --disable-webgl2' > /data/local/tmp/webview-command-line"
    canvas_fixture=1
    echo "Requested a Canvas upgrade fixture on the disposable emulator."
  fi
fi
adb shell wm size 540x960
adb shell wm density 200
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
node --import tsx tools/upgrade-60.mts android "$1" "$2" upgrade-result.json
