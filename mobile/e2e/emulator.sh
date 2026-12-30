#!/usr/bin/env bash
# Runs FullFlowTest on an emulator whose camera shows $CP_QR_IMAGE. Called by e2e/run.mjs, needs KVM.
set -euo pipefail
cd "$(dirname "$0")/.."
sdk="$ANDROID_HOME"
app=io.github.som401.clientportfolio
out=build/e2e/phone
mkdir -p "$out"

echo no | "$sdk/cmdline-tools/latest/bin/avdmanager" create avd --force --name e2e --device pixel_6 --package "${CP_SYSTEM_IMAGE:?}"
"$sdk/emulator/emulator" -avd e2e -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect \
  -camera-back "imagefile:$CP_QR_IMAGE" >"$out/emulator.log" 2>&1 &
emulator=$!
trap 'adb exec-out screencap -p >"$out/last-screen.png" || true; adb pull "/sdcard/Android/data/$app/files/e2e" "$out/" || true; adb logcat -d >"$out/logcat.txt" || true; kill $emulator || true' EXIT

# The code on the PC is valid for 10 minutes: a slow start fails here, not later.
timeout 300 adb wait-for-device shell 'until [ "$(getprop sys.boot_completed)" = 1 ]; do sleep 1; done'
adb shell settings put global window_animation_scale 0
adb install app/build/outputs/apk/debug/app-debug.apk
adb install app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
timeout 300 adb shell am instrument -w "$app.test/androidx.test.runner.AndroidJUnitRunner" | tee "$out/result.txt"
# "am instrument" ends with 0 even when a test fails.
grep -q '^OK (' "$out/result.txt"
