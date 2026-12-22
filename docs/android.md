# The Android app

`android/` is a Trusted Web Activity: a small Kotlin app that opens https://pairmodoro.com full
screen in the phone's Chrome, with a home screen widget that follows one room. A site deploy
reaches everyone who installed it; a new store version is only needed when something in `android/`
changes. How the page, the app and the widget talk is in
[architecture](architecture.md#the-android-app).

The project started from the [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap) template
and is now kept by hand. Don't run `bubblewrap update` on it: it would erase the message channel and
the widget.

## Building

You need Java 17 and the Android SDK, in `JAVA_HOME` and `ANDROID_HOME`.

```sh
cd android
./gradlew testDebugUnitTest lintDebug assembleDebug
```

CI (`.github/workflows/android.yml`) runs the tests, lint and an unsigned release build, only when
`android/` or the preview examples in `openapi/fixtures/` change.

## Signing

Google Play signs the app people install. The upload key only proves that the upload is yours. It
stays out of the repository, in `~/pairmodoro-android/upload.keystore`.

1. `pnpm android key` creates the key and adds it to `public/.well-known/assetlinks.json`. Keep a
   copy of the file and its password.
2. `pnpm run deploy` publishes `assetlinks.json`. Until then, the app opens with Chrome's address
   bar and hears nothing from the page.
3. `pnpm android` builds the signed `.aab` (store) and `.apk` (phone).
4. After the first upload, copy the SHA-256 of the *app signing key certificate* from the Play
   Console, then run `pnpm android fingerprint <SHA-256>` and deploy again. Without this step, the
   app installed from the store has the same two problems.

Raise `versionCode` in `android/app/build.gradle.kts` before each upload.

To build the signed bundle on GitHub (Actions, Android, Run workflow), store the key as secrets:

```sh
base64 -i ~/pairmodoro-android/upload.keystore | gh secret set ANDROID_KEYSTORE_BASE64
gh secret set ANDROID_KEYSTORE_PASSWORD
```

## Testing without the key

Chrome can skip the `assetlinks.json` check on an emulator or on a phone with USB debugging:

```sh
adb shell "echo 'chrome --disable-digital-asset-link-verification-for-url=\"https://pairmodoro.com\"' > /data/local/tmp/chrome-command-line"
adb shell am set-debug-app --persistent com.android.chrome
adb shell am force-stop com.android.chrome
adb install android/app/build/outputs/apk/debug/app-debug.apk
```

The room the app is following:

```sh
adb shell run-as com.pairmodoro cat shared_prefs/room.xml
```

To undo it, delete the file and run `adb shell am clear-debug-app`.

## Testing the widget

The debug build has a screen with every state of the widget, drawn for an area in dp. A Pixel gives
a 4x2 widget about 359x222, a 2x2 about 170x222 and a 4x1 about 359x100:

```sh
adb shell am start -n com.pairmodoro/.widget.WidgetGalleryActivity --es size 359x222
```

To follow a room on the local API (`pnpm dev:api`) instead of production, build the debug app with
its address. `10.0.2.2` is how the emulator reaches your computer:

```sh
./gradlew assembleDebug -Ppairmodoro.apiBase=http://10.0.2.2:8787
```

The same screen puts the widget on the home screen without dragging (`--ez pin true`) and makes
every widget ask the server again, as a tap does (`--ez sync true`).
