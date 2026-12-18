#!/usr/bin/env bash
# This build is for iOS Simulator only. It never installs to a device.
set -euo pipefail
cd "$(dirname "$0")"
dest="$PWD/../build/ios"
mkdir -p "$dest"
xcodebuild -project OpenFitness.xcodeproj -scheme OpenFitness -configuration Release \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$dest/DerivedData" \
  CODE_SIGNING_ALLOWED=NO COMPILER_INDEX_STORE_ENABLE=NO build
built="$dest/DerivedData/Build/Products/Release-iphonesimulator/OpenFitness.app"
test -f "$built/web/index.html"
test -f "$built/web/config.json"
# Replace the previous result, including any assets removed since the previous build.
stage=$(mktemp -d "$dest/.stage.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
ditto "$built" "$stage/OpenFitness.app"
# Drop local object-file paths from the simulator Mach-O. Use an ad-hoc
# signature so this copy is portable without a developer identity.
xcrun strip -S -x "$stage/OpenFitness.app/OpenFitness"
codesign --force --sign - --timestamp=none "$stage/OpenFitness.app"
codesign --verify --strict "$stage/OpenFitness.app"
if [[ -e "$dest/OpenFitness.app" ]]; then mv "$dest/OpenFitness.app" "$stage/previous"; fi
mv "$stage/OpenFitness.app" "$dest/OpenFitness.app"
printf 'iOS Simulator app: %s/OpenFitness.app\n' "$dest"
