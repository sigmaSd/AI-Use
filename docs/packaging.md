# Packaging and releasing AI Usage

The desktop app is Electron around a small local server (`src/server.ts`), which the window shows; the Android app is
the same server on the phone, packed by [nodeapk](https://github.com/sigmaSd/nodeapk). `shell/electron/` and
`shell/android/` hold what differs.

## Building

```bash
vp run dist
```

builds this system's packages into `dist/packages/`: on Linux the AppImage, .deb and .rpm, with `latest-linux.yml` (what
installed apps read to find a new version). The .rpm needs `rpm-build` and `libxcrypt-compat`; the command says so when
they're missing.

- `vp run install-app` builds the AppImage and installs it for the current user.
- `vp run install-dev` makes the menu entry run this checkout, rebuilt at every launch.
- A built .rpm must hold no `/usr/lib/.build-id` links, or it conflicts with other Electron apps:
  `rpm -qlp dist/packages/aiuse-*.rpm | grep -c build-id` says 0.

## Trying it without your accounts

`node tools/sample-providers.ts` answers in the providers' place with invented usage, and prints the `AIUSE_UPSTREAM` to
set. `AIUSE_USERDATA` moves everything the app keeps to another folder. `tools/screenshots.ts` uses both.

## Android

```bash
vp run android-dev
```

builds and installs "AI Usage Dev", beside the released app, on the phone connected with adb. A release APK is signed with
the app's own key, which is kept out of the repository:

```bash
NODEAPK_KEYSTORE_PASSWORD=… vp run apk --keystore <aiuse.keystore>
```

Every APK must be signed with that same key: phones refuse an update signed with another.

## Releasing

1. Raise `version` in `package.json`, and write `docs/releases/v<version>.md` with its screenshots
   (`docs/releases/images/`), for the people who use the app. `vp test` fails while the notes are missing. Check that
   `vp outdated` and `vp pm audit` are clean.
2. Commit, push, and wait for Check to pass on Linux, Windows and macOS.
3. Tag `v<version>` and push the tag. The release workflow makes a draft with the notes, builds every system and the APK,
   uploads them with the update files, and publishes the release once all of them passed. A flaky job:
   `gh run rerun <id> --failed`.

The APK needs two repository secrets, `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`; without them that job
fails, and the release stays a draft.

Always upload a `latest*.yml` together with the packages it describes: it carries their hashes, and an update whose hash
doesn't match is refused.

## What has been tried

Tried on Fedora: the AppImage. On a phone (Android 16): the app and signing in. Built only, never started: the
.deb, the .rpm, Windows and macOS. No package is signed with a developer certificate.
