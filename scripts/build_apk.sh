#!/bin/sh
# 需要 x86_64 Linux + JDK17 + Android SDK(platform 35 / build-tools 35.0.0)
# 本机为 arm64 时 Gradle 的 aapt2(x86_64) 无法执行，改走 .github/workflows/apk.yml
set -e
ARCH=$(uname -m)
if [ "$ARCH" != "x86_64" ]; then
  echo "ARCH=$ARCH：aapt2 只有 x86_64 版，本机出不了 APK。"
  echo "→ 推到 GitHub 跑 .github/workflows/apk.yml，下载 artifact novelforge-debug"
  exit 2
fi

SDK=${ANDROID_HOME:-/opt/android-sdk}
if [ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]; then
  mkdir -p "$SDK/cmdline-tools"
  curl -fsSL -o /tmp/cmdline.zip "https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip"
  unzip -q -o /tmp/cmdline.zip -d "$SDK/cmdline-tools"
  mv "$SDK/cmdline-tools/cmdline-tools" "$SDK/cmdline-tools/latest" 2>/dev/null || true
fi
export ANDROID_HOME="$SDK" ANDROID_SDK_ROOT="$SDK"
export PATH="$SDK/cmdline-tools/latest/bin:$SDK/platform-tools:$PATH"

yes | sdkmanager --licenses >/dev/null 2>&1 || true
sdkmanager "platform-tools" "platforms;android-35" "build-tools;35.0.0" >/dev/null

npm run build
npx cap sync android
cd android && ./gradlew assembleDebug --no-daemon
ls -lh app/build/outputs/apk/debug/app-debug.apk
