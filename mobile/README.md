# Labirent Tank for Android

The phone version of the game: no computer needed. One phone opens a room, the others join over the same
Wi-Fi or hotspot. **In development**: the app currently contains only the connection test.

## Install

1. Download `LabirentTank.apk` from the `mobile-latest` pre-release on the repository's Releases page.
2. Open it on the phone and allow installing from this source.
3. All phones in a room need the same build. Test builds are signed with a temporary key: if Android refuses
   an update, uninstall the old build first.

## How it works

| Part | What it does |
|---|---|
| `web/index.html` | The page every phone shows (a WebView inside the app) |
| `web/host.js` | Web Worker on the host's phone; the simulation will run here. For now it sends test messages |
| `android/…/Relay.java` | WebSocket server on the host's phone; passes messages between `host.js` and the players |
| `android/…/Discovery.java` | Finds rooms on the network (UDP broadcast, port 38381) |
| `android/…/MainActivity.java` | WebView, full screen, Wi-Fi handling, the `LT` bridge used by the page |
| `test/test.js` | Tests of the relay and discovery: `node mobile/test/test.js` (Java 17+, Node 22+) |

The APK is built by `.github/workflows/android.yml`; nothing has to be installed to build it.
