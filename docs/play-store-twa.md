# ConfirmSeats Play Store app (TWA)

ConfirmSeats goes to the Play Store as a Trusted Web Activity (TWA)
around the existing PWA at https://confirmseats.in — no separate
native app. The website stays the single source of truth; app users
always see the live site.

## What is ready in this repo

- PWA manifest: `public/manifest.webmanifest` (name, standalone
  display, 192/384/512/1024 icons plus maskable 192/512, theme
  colour `#0B1F3F` matching `index.html`).
- Service worker: `public/sw.js`, registered at startup from
  `src/main.jsx` (offline shell + background push).
- Bubblewrap config: `twa-manifest.json` at the repo root.
  Package name: `in.confirmseats.app`.
- Digital Asset Links placeholder: `public/assetlinks.json`, served
  at `https://confirmseats.in/.well-known/assetlinks.json` through
  the rewrite in `firebase.json`. The fingerprint value is a clear
  placeholder (`REPLACE_WITH_PLAY_APP_SIGNING_SHA256_FINGERPRINT`)
  and must be replaced with the real Play App Signing SHA-256
  fingerprint before the app can open without a browser bar.
- Store listing text: `docs/play-store-listing.txt`.

## Owner steps (Raghavendra)

1. Create the Google Play developer account (one-time $25 fee) and
   finish identity verification.
2. Build the Android App Bundle with Bubblewrap from
   `twa-manifest.json` (upload keystore stays on the owner's machine,
   never in this repo or in chat; set its real path/alias in a local
   copy of the config, not in the committed placeholders).
3. Upload the AAB to Play Console (internal/closed testing first).
4. Copy the Play App Signing SHA-256 fingerprint from Play Console
   (Setup > App integrity) and replace the placeholder in
   `public/assetlinks.json` through a normal branch + PR, then merge
   so the live `/.well-known/assetlinks.json` serves the real value.
5. Fill the Data safety form honestly (account, phone, location for
   live trip sharing, payment UTR), add screenshots (phone, at least
   2), the 512x512 icon (`public/icons/icon-512.png`) and a feature
   graphic, and paste the listing text from
   `docs/play-store-listing.txt`.
6. New personal developer accounts must run closed testing with at
   least 12 testers opted in for 14 continuous days before applying
   for production access.
7. Privacy policy URL for the listing:
   https://confirmseats.in/privacy-policy

## Notes

- Do not commit the upload keystore, its password, or any signing
  secret. The committed `twa-manifest.json` signing-key values are
  placeholders on purpose.
- Until step 4 is merged and live, the TWA opens with a browser bar
  (Custom Tab fallback). That is expected, not a bug.
- Package name `in.confirmseats.app` cannot be changed after the
  first upload, so confirm it before step 3.
