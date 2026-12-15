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

# Keep "app isn't responding" dialogs out of the video, and keep the Messages app's own
# notifications out of the shade so only the app's capture notification shows.
adb shell settings put global hide_error_dialogs 1 || true
adb shell pm revoke com.google.android.apps.messaging android.permission.POST_NOTIFICATIONS || true

adb install -r -g "$APK" >/dev/null
# -g grants everything at install; take SMS back so the video shows the real prompt.
adb shell pm revoke "$PKG" android.permission.READ_SMS || true
adb shell pm revoke "$PKG" android.permission.RECEIVE_SMS || true
adb shell pm clear-permission-flags "$PKG" android.permission.READ_SMS user-set user-fixed || true
adb shell pm clear-permission-flags "$PKG" android.permission.RECEIVE_SMS user-set user-fixed || true

node scripts/store/sms-demo/record.mjs signin

# record.mjs starts and stops the screen recording itself.
status=0
node scripts/store/sms-demo/record.mjs scenes || status=$?

adb pull /sdcard/sms-demo.mp4 "$OUT/raw.mp4" >/dev/null || echo "No recording on the emulator"
# The emulator is slower than a phone, so play it back a little faster (SPEED=1 keeps it as is).
SPEED="${SPEED:-1.25}"
if [ -f "$OUT/raw.mp4" ] && ! command -v ffmpeg >/dev/null; then
  echo "ffmpeg not found, keeping the video at real speed"
  mv "$OUT/raw.mp4" "$OUT/sifr-sms-declaration.mp4"
elif [ -f "$OUT/raw.mp4" ]; then
  ffmpeg -loglevel error -y -i "$OUT/raw.mp4" -filter:v "setpts=PTS/${SPEED}" -r 30 -an \
    -c:v libx264 -pix_fmt yuv420p -crf 20 "$OUT/sifr-sms-declaration.mp4"
  rm -f "$OUT/raw.mp4"
  ffprobe -v error -show_entries format=duration -of default=nw=1 "$OUT/sifr-sms-declaration.mp4"
fi
ls -l "$OUT"
exit "$status"
