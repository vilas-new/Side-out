# Sideout · Player stats, rooms and tournament draws

## Updating an existing installation

Use Node 24.2+ in the Codespace. From the project root run the supplied updater with `--publish` to check, commit, update the configured D1 database, deploy the Worker with its web assets and push main for the APK build. Without flags it checks, patches, tests and commits locally. The database changes in `hosting/update.sql` are additive. The updater leaves existing WhatsApp secrets in place. After the build, install the signed APK on each Android device. Web users should refresh, then reopen the updated app before scoring.

- For new tournaments, use **Add me** on your team. A unique matching name also links to your current profile if the slot is free. For earlier matches on the scoring phone, open the tournament, expand **My stats**, select your team and roster slot, then choose **Update my stats**. A player must be on court for a rally to count a set.
- For stats on another device, publish the match. The player opens the live match while signed in and taps **I’m playing**. The scorer opens **Share score online → Confirm players**, checks the lineup slot and confirms the handle. For old approvals, repeat the confirmation once after opening the updated app on the scoring device. Scores include undo corrections. Remote totals in **Me** require connectivity and active sharing. Revoking the link or check-in removes its remote contribution. The scorer's own linked slot syncs when published while signed in. The comparison directory remains local.
- Enable **Tournament live scores** to publish fixtures, standings and the bracket. Followers can find the draw under **Following**. Closing a registration room stops new entries. Removing a player releases a place in the room. Neither removal nor deleting the room rewrites previously created draws or results. New registrations need an account. The duplicate check uses the account and a per-room identifier in app storage. Clearing storage can reset the installation identifier. Existing anonymous entries cannot be securely assigned to accounts, and earlier rejections discarded by the old server cannot be recovered.
- Drafts are kept in local storage on this device. Use **Clear draft** before sharing the device. No password fields are stored in drafts.
- Full-number discovery is off by default. A WhatsApp player can opt in under **Me**. Signed-in users may then find that public profile by a complete number. Use 10 digits for Indian mobile numbers or include the international calling code.
- New online accounts still use WhatsApp. Existing password accounts can request a single-use email recovery code if the operator configures Resend. Run the updater with `--publish --email-reset` and enter a Resend API key and a verified sender address at the prompts, or set the Worker secrets `RESEND_API_KEY` and `RESET_FROM` separately. The email is sent only for a requested legacy account reset. Delivery depends on the email provider. No email provider is needed for WhatsApp.
- Additional mobile checks are in `tests/regressions.cjs`. Run with Playwright, Chromium, `CHROME` set to the executable, and port 8791 free.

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
- Add a cover and venue at match or tournament creation. Share the match from **Share score online** or enable **Tournament live scores**. Shared fixtures carry the tournament banner, venue and assigned court. The home feed shows up to three public matches with live scores first. Shared tournament draws appear in Discover before a fixture starts. Stopping sharing removes its public image. The separate Python LAN pilot shares over the local network automatically.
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
