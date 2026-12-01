#!/bin/bash
set -euo pipefail

if [[ $# -ne 1 ]]; then
    echo "Usage: bash tools/build_app.sh /path/to/output-directory" >&2
    exit 2
fi

project_directory="$(cd "$(dirname "$0")/.." && pwd -P)"
output_directory="$(cd "$1" && pwd -P)"
bundle_name="MyMediaLibrary.app"
app_path="$output_directory/$bundle_name"
if [[ -e "$app_path" || -L "$app_path" ]]; then
    echo "Destination already exists: $app_path" >&2
    exit 1
fi

build_directory="$(mktemp -d "$output_directory/.media-library-build.XXXXXXXX")"
trap 'rm -rf -- "$build_directory"' EXIT

staged_app="$build_directory/$bundle_name"
mkdir -p "$staged_app/Contents/MacOS" "$staged_app/Contents/Resources"
sdk="$(xcrun --sdk macosx --show-sdk-path)"
architecture="$(uname -m)"
module_cache="$project_directory/.build/build-app-module-cache"
mkdir -p "$module_cache"
xcrun --sdk macosx swiftc -target "$architecture-apple-macosx14.0" -sdk "$sdk" \
    -module-name MediaLibrary -swift-version 5 -O -whole-module-optimization \
    -module-cache-path "$module_cache" -Xfrontend -disable-sandbox \
    "$project_directory"/Sources/MediaLibrary/*.swift \
    -o "$staged_app/Contents/MacOS/MediaLibrary"
install -m 0644 "$project_directory/tools/Info.plist" "$staged_app/Contents/Info.plist"
swift -module-cache-path "$module_cache" "$project_directory/tools/make_icon.swift" "$staged_app/Contents/Resources/AppIcon.icns"
codesign --force --sign - --entitlements "$project_directory/tools/MediaLibrary.entitlements" "$staged_app"
codesign --verify --deep --strict --verbose=1 "$staged_app"
mv -n "$staged_app" "$app_path"
if [[ -e "$staged_app" ]]; then
    echo "Destination appeared during build: $app_path" >&2
    exit 1
fi
printf '%s\n' "$app_path"
