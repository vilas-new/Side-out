# Sideout · Player profiles and recovery

## Umpires in version 0.7

Run the 0.7 updater from a clean checkout of `a5f1720`. Use `--check` to test a preview, no flag to commit locally or `--publish` to also migrate D1, deploy the web app and Worker, then push main for the Android build. Sign in to Cloudflare before publishing.

1. Under **Me → Umpiring**, register with your existing account. You can keep playing in other matches. Pause the listing to stop new invitations without losing your history.
2. Use **Umpire → Find umpire** in quick match setup, tournament toss and lineups, or the match desk. One person per match. Check their @handle. You can replace or remove them before the final. An umpire cannot also occupy a linked player slot in that match.
3. **Share score online** to send the invitation. You can also enable tournament sharing for all fixtures. Selection stays local until the score is published. Umpires open **Me → Umpiring** and accept or decline. Use Refresh to check for updates. Only accepted, normally completed matches add to the record. Walkovers and abandoned matches do not count.
4. After the final, confirmed players who played a rally can rate in **Me → Rate umpires** or from the shared match. Ratings are optional whole numbers from 1 to 10. Revisions replace your previous rating. Remove rating withdraws it. Closing a completed match retains the umpire record and existing participants' rating access. Re-sharing the same scorecard does not create another duty.
5. Umpires can open **My umpire record** for assignments and results. The active directory shows match counts, rating averages and vote counts. This is self-registration. Sideout does not certify officials.

Run `node tests/umpires.mjs` and, with Playwright installed, `CHROME=/path/to/chromium node tests/umpire-flow.cjs` on a free port 8791.

## Previous release · version 0.6

Run the 0.6 updater in a clean checkout of commit `6242a52` with Node 24.2 or later. The default runs checks and makes a local commit. Use `--check` to preview and test the patch, or `--publish` on main to also apply the additive D1 migration, deploy the Worker and web assets, then push main for the APK build. Use an authenticated Wrangler session. This release does not change WhatsApp secrets. Refresh the web app and update the APK with the same signing key as before.

## Players

- **Home → Find players & compare** opens account search. Tap a player's name for their online career. Turn on visibility under **Me → Online career** to share totals and the last five results with signed-in users. The default is private. Player stats on the home screen still opens your device's local directory.
- Use **Add me** to link yourself. **Find player** adds another account by name or handle to a saved team, match or tournament. Choosing by account keeps the same player together across teams. Typing a matching name alone no longer assigns an account. Editing that name removes the link. Review older associations before reusing saved rosters. For earlier tournaments use **My stats → Update my stats** to select your slot.
- Share the match. A signed-in player opens it and taps **I’m playing**. Selecting their account in advance confirms that slot on check-in. For a typed name, select the correct slot under **Share score online → Confirm players**. The scorer can withdraw confirmation. On older builds, reopen the scoring device and repeat confirmation if needed.
- The top line in **Me** combines linked local and confirmed online matches, including live play. A set counts after one rally on court. Online careers include confirmed finals. Stops and re-shares use the original scorecard ID to avoid duplicates. Stopping sharing retains each confirmed player's completed stats, removes the spectator page and discards in-progress remote stats. Use **Saved finals → Forget** to remove an archived result. Earlier links closed before this migration have no recoverable snapshot. Older totals can lack detailed metrics. Results are scorer-entered.
- Open **Player leaderboard** on a tournament and rank completed matches by points, attacks, blocks or aces. Final scorecards recognise tied top scorers. Individual roster names stay off the public draw.

## Changing devices

Under **Me → Cloud backup & restore**, choose **Back up now** before switching phones. One private snapshot up to 1.5 MB replaces your previous snapshot after confirmation. It includes saved teams, roster names and identifiers, your tournaments, fixtures, scores and logs, including offline and legacy records on this device. Use a trusted device and only include authorised records. Images, video links, drafts, rooms and sharing keys are excluded.

Sign in to the same account on the new phone and choose **Restore missing**. Existing matches, same-name teams and whole existing tournaments are skipped. This is a manual transfer. Stop any existing live sharing on the original device first, then re-share on the new device if needed. Existing spectator links cannot be managed by the restored device. Keep one active scorer per tournament. Use **Delete backup** to erase the online copy.

- Enable **Tournament live scores** to publish fixtures, standings and the bracket. Followers can find the draw under **Following**. Closing a registration room stops new entries. Removing a player releases a place in the room. Neither removal nor deleting the room rewrites previously created draws or results. New registrations need an account. The duplicate check uses the account and a per-room identifier in app storage. Clearing storage can reset the installation identifier. Existing anonymous entries cannot be securely assigned to accounts, and earlier rejections discarded by the old server cannot be recovered.
- Drafts are kept in local storage on this device. Use **Clear draft** before sharing the device. No password fields are stored in drafts.
- Full-number discovery is off by default. A WhatsApp player can opt in under **Me**. Signed-in users may then find that public profile by a complete number. Use 10 digits for Indian mobile numbers or include the international calling code.
- New online accounts still use WhatsApp. Existing password accounts can request a single-use email recovery code if the operator configures Resend. Set the Worker secrets `RESEND_API_KEY` and `RESET_FROM` separately. The email is sent only for a requested legacy account reset. Delivery depends on the email provider. No email provider is needed for WhatsApp.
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
- Run the seven Node checks below. With Playwright and browser binaries installed, run `CHROME=/path/to/chromium node tests/mobile.cjs` and `node tests/iphone.cjs` separately with port 8791 free. Run `node tests/phone-flow.cjs /path/to/chromium` with the Python server on port 8787.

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
node tests/career.mjs
node tests/whatsapp.mjs
```

The club integration test uses the real Worker request handlers and an isolated SQLite database. It exercises phone-account sessions, score publishing, follows, room registration, roster assignment, concurrent squad changes, revocation and sign-out.

For Android build arguments, run `python android/build.py --help`. The build uses JDK 17 and Android SDK 35. Retain the private .local-signing folder for compatible updates and keep .local-club/club.sqlite for the local server's accounts and shared data.
