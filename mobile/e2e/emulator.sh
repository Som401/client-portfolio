#!/usr/bin/env bash
# Runs FullFlowTest on an emulator whose camera shows $CP_CAMERA_IMAGE. Called by e2e/run.mjs, needs KVM.
set -euo pipefail
cd "$(dirname "$0")/.."
sdk="$ANDROID_HOME"
app=io.github.som401.clientportfolio
out=build/e2e/phone
mkdir -p "$out"
# Set here, so that avdmanager and the emulator use the same folder on any machine.
export ANDROID_AVD_HOME="$PWD/build/avd"
mkdir -p "$ANDROID_AVD_HOME"

echo no | "$sdk/cmdline-tools/latest/bin/avdmanager" create avd --force --name e2e --device pixel_6 --package "${CP_SYSTEM_IMAGE:?}"
"$sdk/emulator/emulator" -avd e2e -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect \
  -camera-back "imagefile:$CP_CAMERA_IMAGE" >"$out/emulator.log" 2>&1 &
emulator=$!
finish() {
  status=$?
  # adb waits forever for a phone that is gone.
  timeout 20 adb exec-out screencap -p >"$out/last-screen.png" || true
  timeout 60 adb pull "/sdcard/Android/data/$app/files/e2e" "$out/" || true
  timeout 20 adb logcat -d >"$out/logcat.txt" || true
  if [ "$status" != 0 ]; then
    tail -40 "$out/emulator.log"
    grep -E 'AndroidRuntime|CameraX|Camera2' "$out/logcat.txt" | grep -E ' [WEF] ' | tail -30 || true
    echo 'The phone showed:'
    base64 -w0 "$out/e2e/failure.png" || true
    echo
  fi
  kill "$emulator" || true
}
trap finish EXIT

# The code on the PC is valid for 10 minutes: a slow start fails here, not later.
for _ in $(seq 150); do
  kill -0 "$emulator"
  [ "$(timeout 5 adb shell getprop sys.boot_completed 2>/dev/null)" = 1 ] && break
  sleep 2
done
[ "$(timeout 5 adb shell getprop sys.boot_completed)" = 1 ]
adb shell settings put global window_animation_scale 0
adb install app/build/outputs/apk/debug/app-debug.apk
adb install app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
timeout 300 adb shell am instrument -w "$app.test/androidx.test.runner.AndroidJUnitRunner" | tee "$out/result.txt"
# "am instrument" ends with 0 even when a test fails.
grep -q '^OK (' "$out/result.txt"
