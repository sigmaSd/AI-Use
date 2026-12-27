# AI Usage

Your Claude, ChatGPT and OpenCode Go limits in one window: how much is used, when it resets, what you spent. For Linux,
Windows, macOS and Android.

**[Download](https://github.com/sigmaSd/AI-Use/releases/latest)**

![The three accounts side by side: usage bars, the time left before each reset, free resets and renewal dates](docs/screenshots/usage-dark.png)

| | |
|---|---|
| ![The same window in the light theme](docs/screenshots/usage-light.png) | ![The connect screen: a sign-in button for each provider](docs/screenshots/connect-dark.png) |

*Sample data.*

## What it does

- **Limits at a glance**: the 5-hour, weekly and monthly windows, each with a countdown to its reset.
- **Free resets**: how many Claude and ChatGPT gave you, when each expires, and whether now is a good time to use one.
- **Spend and renewal**: monthly allowance, extra usage, credits, and the day your subscription renews.
- **Sign in on the provider's own page**, in a window of the app. Signing in with Google works once for all three.
- **To your phone**: a QR code passes your connections over your Wi-Fi.
- **Private**: your sessions stay on your device, and are only sent to the provider they belong to.

## Install

- **Linux**: the `.AppImage`, `.deb` or `.rpm`.
- **Windows**: `-setup.exe`, then *More info → Run anyway* (it isn't signed).
- **macOS**: the `.dmg`; the first time, right-click the app and choose *Open*.
- **Android**: the `.apk`.

The Windows and macOS versions are built but nobody has tried them yet:
[tell me how they do](https://github.com/sigmaSd/AI-Use/issues).

## Build

Node 24, pnpm and [Vite+](https://viteplus.dev) (`vp`):

```bash
vp install && vp run dev
```

Packages, the Android app and releases: [docs/packaging.md](docs/packaging.md).

## License

MIT
