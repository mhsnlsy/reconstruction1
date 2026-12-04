# Topkapı Tile Scanner — Android app

A thin Android shell around the live scanner page
(`https://mhsnlsy.github.io/reconstruction1/topkapi/tiles/`).

- **Install once:** <https://github.com/mhsnlsy/reconstruction1/releases/latest/download/TopkapiTileScanner.apk>
- **Updates:** scanner code, data and design are loaded from GitHub Pages. The app clears its
  page cache on every cold start, so a change pushed to `main` appears the next time the app is
  opened (after the Pages deploy finishes, usually 1–2 minutes). The downloaded recognition model
  is kept in the page's Cache Storage and is not downloaded again.
- **Rebuilds:** `.github/workflows/android-apk.yml` rebuilds the APK only when `android/` changes.
  The APK is debug-signed by the CI runner; if the shell is ever rebuilt, uninstall the old app
  before installing the new one.
- **Permissions:** Internet and camera. The camera is granted only to pages on `mhsnlsy.github.io`;
  photographs stay on the device, as on the website.
