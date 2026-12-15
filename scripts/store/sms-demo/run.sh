#!/usr/bin/env bash
# Runs inside the emulator (see .github/workflows/sms-demo-video.yml): installs the Play
# debug APK, signs in, records the SMS flow and pulls the video into store/out/sms-demo.
set -euo pipefail

APK="${1:?path to the play debug APK}"
OUT="store/out/sms-demo"
PKG="com.silsilalabs.budget"
mkdir -p "$OUT"

adb wait-for-device
until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = "1" ]; do sleep 2; done
adb shell settings put global window_animation_scale 1
adb shell settings put system screen_off_timeout 1800000
adb shell svc power stayon true
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard || true

adb install -r -g "$APK" >/dev/null
# -g grants everything at install; take SMS back so the video shows the real prompt.
adb shell pm revoke "$PKG" android.permission.READ_SMS || true
adb shell pm revoke "$PKG" android.permission.RECEIVE_SMS || true
adb shell pm clear-permission-flags "$PKG" android.permission.READ_SMS user-set user-fixed || true
adb shell pm clear-permission-flags "$PKG" android.permission.RECEIVE_SMS user-set user-fixed || true

node scripts/store/sms-demo/record.mjs signin

adb shell rm -f /sdcard/sms-demo.mp4
adb shell screenrecord --bit-rate 6000000 --time-limit 175 /sdcard/sms-demo.mp4 &
REC=$!
sleep 2

status=0
node scripts/store/sms-demo/record.mjs scenes || status=$?

adb shell pkill -INT screenrecord || true
wait "$REC" || true
sleep 2
adb pull /sdcard/sms-demo.mp4 "$OUT/sifr-sms-declaration.mp4" >/dev/null
ls -l "$OUT"
exit "$status"
