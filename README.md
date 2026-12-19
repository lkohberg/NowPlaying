# NowPlaying

An iOS-style "Now Playing" visualizer for Spotify. It runs as one static page (`index.html`): album-art ambient background, beat pulse, three styles (Halo / Vinyl / Aura), a full-screen mode, and portrait and landscape layouts with space kept for the Dynamic Island.

## Setup

1. Deploy this repo on Vercel (no build step, just a static site).
2. Open the deployed URL in Safari. The page shows the exact Redirect URI.
3. On developer.spotify.com/dashboard, create an app (the owner needs Spotify Premium). Add that Redirect URI and tick **Web API**.
4. Paste the app's Client ID into the page and tap **Connect Spotify**.
5. Safari → Share → **Add to Home Screen** to run it full-screen.

## Windows app

Download **NowPlaying-Setup.exe** from the latest release: https://github.com/lkohberg/NowPlaying/releases/latest

- Live audio starts by itself: no share picker, no extra setup. The app hears the PC's sound directly (Windows loopback).
- It loads the page from Vercel, so updates to `index.html` show up without reinstalling.
- The installer isn't signed, so Windows may warn: *More info → Run anyway*.
- **Update:** run a newer `NowPlaying-Setup.exe`. It replaces the installed app in place and keeps your login.
- **Uninstall:** Settings → Apps → Installed apps → *Now Playing* → Uninstall.
- **Corner widget:** pick the *Corner widget* look or ••• → Corner widget. The app turns into a small transparent card in the bottom-right corner (drag it anywhere; ••• → On top / Small / Medium / Large / Full player).
- **Desktop record:** ••• → Desktop record. Only the spinning vinyl and its visualizer sit on your desktop, see-through and click-through. Control it from the Now Playing tray icon (bottom right of the taskbar, maybe under ^): position (9 spots), size, screen, keep on top, back to the full player, quit.
- **Spotify login** opens in your normal browser (Google/Apple login don't work inside app windows). Add `http://127.0.0.1:43821/callback` as a second Redirect URI in the Spotify dashboard.
- The source is in `desktop/` (Electron). GitHub Actions builds a new installer whenever `desktop/` changes.

## LG TV (webOS)

Download **NowPlaying-TV.ipk** from https://github.com/lkohberg/NowPlaying/releases/tag/tv-latest and install it once:

1. Create a free account on developer.lge.com (LG Developer).
2. On the TV: LG Content Store → install **Developer Mode** → sign in → turn **Dev Mode Status** on (the TV restarts) → open it again and turn **Key Server** on. Note the passphrase and the TV's IP address.
3. On the PC: install **webOS Dev Manager** (github.com/webosbrew/dev-manager-desktop) → *Add device* with the TV's IP and passphrase → *Apps* → *Install* → pick the .ipk.
4. Open **Now Playing** on the TV, scan the QR code with your phone and sign in there.

Developer Mode has to be renewed before its timer runs out (the app shows it), or the TV removes the app. Dev Manager can renew it for you.

Remote: arrows + OK move around, Back hides the controls / closes panels / leaves the app, ▶ ⏸ ⏭ ⏮ control playback, Red = settings, Green = playlists, Yellow = next style, Blue = vinyl. The app itself loads from Vercel, so updates arrive without reinstalling.

## Windows / desktop in the browser

Open the same URL in Chrome or Edge on Windows. It uses the same Spotify app, so no extra setup.

- **Live audio:** click **Live audio** (or press `L`). Choose **Entire screen** and switch on **Also share system audio**. The visuals then react to the real sound (FFT spectrum, beat detection, live BPM). Nothing is recorded or sent anywhere.
- **Shortcuts:** `Space` play/pause, `←` `→` skip, `F` fullscreen, `L` live audio, `1`–`5` bars/wave/aura/lyrics/nothing, `V` vinyl record, `P` playlists, `S` settings.
- **As an app:** Edge → ⋯ → Apps → *Install this site as an app* (Chrome: ⋮ → Cast, save and share → *Install page as app*).

## Make it yours

On first launch a short setup walks through colours, background, visualizer, layout and extras, with every change showing live. Later: gear icon or `S`.

- **Looks (presets):** Classic, Minimal desk, Neon club, Vinyl lounge, Record & lyrics, OLED night, Karaoke, Corner widget, Gallery
- **Colours:** album cover, Mono, Neon, Sunset, Ocean, Forest, Sakura, Ember, Ice or your own colour; white or tinted title
- **Background:** living cover, gradient, pure black; brightness; motion (still/slow/normal/fast); film grain
- **Visualizer:** cover as album art or vinyl record × under the title Bars / Wave / Aura / Lyrics / Nothing × spectrum ring on/off/auto – every combination works; reaction strength, height, number of bars, record speed
- **Cover:** rounded/square/round, corner roundness, size, glow, reflection, 3D tilt
- **Text:** font, weight, UPPERCASE, title size, left/centred, album name
- **Layout:** auto/stacked/side by side/minimal, overall size (widget), horizontal + vertical position, spacing, text size, glass card
- **Controls:** full/compact/on hover, progress bar style, hide delay, device name
- **Clock:** top/bottom/huge behind, 12/24 h, seconds, date
- **Effects:** floating light + amount, beat rings, dim when paused, power saver

The layout is measured from the visible window, so it stays centred on phones, laptops, 4K, 21:9/32:9 ultrawides, vertical monitors and small windows.

## Lyrics

Pick **Lyrics** under the title (or press `4`); it works with the vinyl record too. Time-synced lyrics come from [LRCLIB](https://lrclib.net), a free, open lyrics database, and follow Spotify's position. Tap a line to jump there (Premium). Songs without synced lyrics show the plain text to scroll; songs LRCLIB doesn't know show a short note.

## Playlists

Click the playlist icon next to the title (or press `P`) to browse your playlists and Liked Songs, then tap a song or **Play** to start it. Accounts that connected before this feature need to tap **Reconnect Spotify** once.

## Notes

- Spotify Development Mode allows up to 5 users. Add each one under *User Management* in the dashboard.
- iOS doesn't let web pages read another app's audio, so the visuals follow a beat you set by tapping, not the waveform. Tap the **BPM** pill along to a song to set its tempo (saved per song).
- Play/pause/skip need Spotify Premium and an active device.
