# NowPlaying

An iOS-style "Now Playing" visualizer for Spotify. It runs as one static page (`index.html`): album-art ambient background, beat pulse, three styles (Halo / Vinyl / Aura), a full-screen mode, and portrait and landscape layouts with space kept for the Dynamic Island.

## Setup

1. Deploy this repo on Vercel (no build step, just a static site).
2. Open the deployed URL in Safari. The page shows the exact Redirect URI.
3. On developer.spotify.com/dashboard, create an app (the owner needs Spotify Premium). Add that Redirect URI and tick **Web API**.
4. Paste the app's Client ID into the page and tap **Connect Spotify**.
5. Safari → Share → **Add to Home Screen** to run it full-screen.

## Notes

- Spotify Development Mode allows up to 5 users. Add each one under *User Management* in the dashboard.
- iOS doesn't let web pages read another app's audio, so the visuals follow a beat you set by tapping, not the waveform. Tap the **BPM** pill along to a song to set its tempo (saved per song).
- Play/pause/skip need Spotify Premium and an active device.
