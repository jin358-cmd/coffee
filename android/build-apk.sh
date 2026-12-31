#!/usr/bin/env bash
set -euo pipefail

app_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
: "${ANDROID_SDK_ROOT:?Set ANDROID_SDK_ROOT to your Android SDK directory}"
: "${JIAEN_ANDROID_KEYSTORE:?Set JIAEN_ANDROID_KEYSTORE to your test signing key}"
: "${JIAEN_ANDROID_KEY_PASSWORD:?Set JIAEN_ANDROID_KEY_PASSWORD for the test signing key}"
platform_dir="$ANDROID_SDK_ROOT/platforms/android-35"
platform="$platform_dir/android.jar"
tools="$ANDROID_SDK_ROOT/build-tools/35.0.0"
output=${1:-"$app_dir/build/jiaen-coffee-android-test.apk"}
mkdir -p "$(dirname "$output")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/classes" "$work/dex"

sources=("$app_dir"/src/tw/jiaen/coffee/*.java)
compiler=(javac)
if [[ -n ${JIAEN_ECJ_JAR:-} ]]; then
    compiler=(java -jar "$JIAEN_ECJ_JAR" -proc:none)
fi
"${compiler[@]}" -source 8 -target 8 -bootclasspath "$platform:$platform_dir/core-for-system-modules.jar" -d "$work/classes" "${sources[@]}"
(cd "$work/classes" && zip -qr "$work/classes.jar" .)
"$tools/d8" --min-api 30 --lib "$platform" --output "$work/dex" "$work/classes.jar"
"$tools/aapt2" compile --dir "$app_dir/res" -o "$work/resources.zip"
"$tools/aapt2" link -I "$platform" --manifest "$app_dir/AndroidManifest.xml" -o "$work/unsigned.apk" "$work/resources.zip"
(cd "$work/dex" && zip -q "$work/unsigned.apk" classes.dex)
"$tools/zipalign" -p -f 4 "$work/unsigned.apk" "$work/aligned.apk"
"$tools/apksigner" sign --ks "$JIAEN_ANDROID_KEYSTORE" --ks-key-alias jiaen-test \
    --ks-pass env:JIAEN_ANDROID_KEY_PASSWORD --out "$output" "$work/aligned.apk"
"$tools/apksigner" verify --verbose --print-certs "$output"
rm -f "$output.idsig"
