# Sideout · WhatsApp and match media

## Run in Codespaces

Use Node 24.2 or newer. Run `SIDEOUT_BIND=127.0.0.1 node hosting/local-server.mjs` and open the forwarded port 8791. Offline profiles and scoring work without credentials. Tests use temporary data and simulated messages.

## Activate the live service once

1. Use the existing Cloudflare Worker and D1 database in `hosting/wrangler.jsonc`. Confirm the account, database ID and hostname. The deployment helper assumes the original Sideout database and room tables already exist. For a new database, first apply `hosting/schema.sql` and `cloud/room/schema.sql` to that database. Keep the app's Worker hostname in sync if you change it.
2. Configure a [WhatsApp Business Platform](https://developers.facebook.com/docs/whatsapp/cloud-api/) app with a registered WhatsApp Business sending number. Have its international number, phone number ID, app secret and a random webhook verify token ready. Use a password manager to generate and retain the verify token. Keep secrets out of Git.
3. Sign into Cloudflare from Codespaces. Run `bash hosting/activate-whatsapp.sh` from the project root. This runs the additive D1 migration, publishes the Worker and assets, and prompts separately for the four secrets. Run this during a quiet period. Without WhatsApp configuration, new online registration is disabled. Existing password users can still sign in without email verification. Choosing WhatsApp for the first time creates a separate identity.
4. Set the WhatsApp webhook callback in Meta to `https://sideout-live.vilas-sideout.workers.dev/api/whatsapp`. Use the same verify token and subscribe the app to the business account's **messages** field. Enable production access in Meta before inviting users outside the test group.
5. On a phone, tap **Continue with WhatsApp**, open WhatsApp, send the unchanged message and return to the same browser or app. Never send a sign-in message supplied by another person. A five-minute challenge and separate device proof are checked against the signed webhook. Only the sender number in that callback identifies the account. Sideout sends no outbound OTPs. Check [Meta pricing](https://business.whatsapp.com/products/platform-pricing/) and Cloudflare quotas before launch. The number, data, hosting and storage may have costs.
6. Confirm new registration, closing and reopening, sign-out, and returning login on a real phone. Sessions renew at launch when online and expire after 180 days without renewal. Logout, revocation and cleared app storage require a new login. Local scorecards remain on the scoring device across sign-outs. Use a trusted device.

## Using the update

- Add or remove your photo in the top-right profile menu. Public accounts display photos in player search. Photos are resized and centre-cropped in the app. Local storage is limited, so use smaller images if storage fills up.
- Add a cover and venue at match or tournament creation. Share the match from **Share score online** or enable **Tournament live scores**. Shared fixtures carry the tournament banner, venue and assigned court. The home feed shows up to three public matches with live scores first. Tournaments appear when a fixture is shared. Stopping sharing removes its public image. The separate Python LAN pilot shares over the local network automatically.
- Open **Fixtures → Edit fixtures**. Swap seeds before the first match, or swap unstarted matches within a stage. Court and time stay with the slot. Started matches are locked. Online organisers edit on the original device under their account. Offline and older draws remain device-managed. This is a local editing guard. Devices do not synchronise private draws.
- Run the six Node checks below. With Playwright and browser binaries installed, run `CHROME=/path/to/chromium node tests/mobile.cjs` and `node tests/iphone.cjs` separately with port 8791 free. Run `node tests/phone-flow.cjs /path/to/chromium` with the Python server on port 8787.

## Android

Push to main to trigger the existing GitHub Actions build. Check that SIGNING_P12 and SIGNING_PASS match the previous signing key before installing an update. Download the Sideout-apk artifact. Publishing web assets alone does not update the installed APK.

## Developer checks

Run the following from the project folder with Node:

```text
node tests/rules.cjs
node tests/tournament.cjs
node tests/profiles.cjs
node tests/account.mjs
node tests/club.mjs
node tests/whatsapp.mjs
```

The club integration test uses the real Worker request handlers and an isolated SQLite database. It exercises phone-account sessions, score publishing, follows, room registration, roster assignment, concurrent squad changes, revocation and sign-out.

For Android build arguments, run `python android/build.py --help`. The build uses JDK 17 and Android SDK 35. Retain the private .local-signing folder for compatible updates and keep .local-club/club.sqlite for the local server's accounts and shared data.
