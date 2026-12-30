# Fichier Clients, Android app

Captures new clients on the road (photo, name, phone, address, keywords) and sends them to the
[PC app](../desktop) over the office Wi-Fi, following [the sync protocol](../docs/sync-protocol.md).
It never shows the clients that are already on the PC. Kotlin and Jetpack Compose, Android 10 or later.

## Build and test

Needs Java 21 and the Android SDK (`ANDROID_HOME`, or `sdk.dir` in `local.properties`).

```sh
./gradlew :app:assembleEssai                                    # test app, installs next to the real one
./gradlew :app:testDebugUnitTest -Proborazzi.test.record=true   # tests, and pictures of every screen in app/build/outputs/screens
./gradlew :app:lintDebug
```

`e2e/run.mjs` tests against the real PC app: it takes a picture of the code on the PC screen, a command
plays the phone, and the script checks that the clients arrived. Build `desktop/` first.

```sh
node e2e/run.mjs ./gradlew :app:testDebugUnitTest --tests '*RealPcTest*' --rerun
node e2e/run.mjs e2e/emulator.sh   # the whole app, on an emulator whose camera sees the code; needs KVM
```

## Release

`./gradlew :app:assembleRelease` signs with `CP_KEYSTORE`, `CP_KEYSTORE_PASSWORD`, `CP_KEY_ALIAS` and
`CP_KEY_PASSWORD`. Keep the keystore out of this public repository, and keep a copy: without the same
key, an update means uninstalling the app, which loses the clients not sent yet.

`essai` builds are signed with the debug key of the machine that built them, so uninstall one before
installing another.

## Choices worth knowing

- **Clients leave the phone only when the PC confirms them.** Once a client may have reached the PC
  (sent without an answer, or exported to a file), an edit takes a new id, because the PC ignores
  changes to an id it knows. The PC then offers to merge the two by phone number.
- **When it sends:** when the app opens, when the Wi-Fi connects while the app is in memory, with
  "Envoyer", and every 15 minutes or so in the background. Android and Samsung may delay the background
  runs, less so once the user allows background activity.
- **Wi-Fi without internet works:** the traffic is bound to the Wi-Fi, even if Android prefers mobile data.
- **targetSdk stays at 36:** from 37 on, Android 17 asks the user for a local network permission.
- **No cloud backup** of the app's data. The key shared with the PC is encrypted with the Android Keystore;
  the waiting clients are in the app's private storage, protected by the phone's own encryption.
