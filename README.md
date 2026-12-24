# Sideout phone pilot

## Install the Android update

Copy [Sideout-test.apk](dist/Sideout-test.apk) to your phone, open it and tap **Update**. Keep the existing Sideout installation to preserve matches and rosters. The signed APK supports Android 8 and newer. An Android App Bundle (.aab) is a store submission artifact; use the APK for this pilot.

## Score a match without the PC

1. Enter your name and optional position. On the next screen select **Play offline**. Later, open **Me** to edit your profile or connect an account.
2. From **Home**, start a match. Choose a saved team or enter each player's name in its own field. Set the match length, target score and rotation mode.
3. Score rallies and use undo to correct mistakes. For a short rehearsal, play one set to three, win by two. Close and reopen the app during play to check that your score resumes.
4. From the final scorecard, choose a rematch to reuse both rosters. You can change players or rules before the next serve. **Matches** also lists past games.
5. Open **Tournaments** to schedule league, knockout or group play, reuse squads and score fixtures. Standings and leaderboards update from the match results. Use **Me** for player stats and comparisons.

The installed scorer works away from Wi-Fi. Matches and tournament records stay in the app on this phone. Signing in on another device gives access to the online profile and follows. It does not transfer private local scorecards.

## Try live scores and registration on a private network

Start [Start-Sideout-Club.cmd](Start-Sideout-Club.cmd) on the Windows PC (Node 24.2+ with node:sqlite, or Node 26). Keep the PC awake while testing shared features. Connect test phones to the same private Wi-Fi. Open the printed port 8791 address in Safari or Chrome. The Android build also uses the club service at its configured LAN address. If that PC address changes, use the printed URL in the browser. Browser and APK scorecards use separate storage.

- **Sign in.** Use a test mobile number with country code and a test-only password of at least 15 characters. Public player accounts are for adults; this local pilot uses HTTP and sends no SMS. No service address or publishing code is required in the app.
- **Publish.** Open a scorecard, expand **Share score online**, select **Publish live score**, and share the spectator link. A spectator can read the score without signing in. The scorer can revoke the link using **Stop sharing**. If the scoring phone disconnects, continue scoring locally and reconnect to send the latest score.
- **Follow.** From **Players**, find another public player and follow them. A player opens the published match and selects **I’m playing**. The scorer confirms participation from the sharing panel. The following feed then includes the match. Spectators can also follow individual matches or tournaments.
- **Register teams.** Open tournament registration and create a room. Share the player invitation; players submit their names. The organiser approves registrations, assigns players to teams and selects **Use teams for fixtures**. Each team needs at least one player. Manual tournament setup on one phone is also available offline.
- **Watch video.** Attach an existing YouTube Live link to a match. Open the link to watch on a connected device. The scorer keeps recording points if video stops.

This pilot runs on your devices and private network. There is no public club service or app-store release. On iPhone use Safari for the local test; offline reopening of the web app requires a secure origin.

## Developer checks

Run the following from the project folder with Node:

```text
node tests/rules.cjs
node tests/tournament.cjs
node tests/profiles.cjs
node tests/account.mjs
node tests/club.mjs
```

The club integration test uses the real Worker request handlers and an isolated SQLite database. It exercises phone-account sessions, score publishing, follows, room registration, roster assignment, concurrent squad changes, revocation and sign-out.

For Android build arguments, run `python android/build.py --help`. The build uses JDK 17 and Android SDK 35. Retain the private .local-signing folder for compatible updates and keep .local-club/club.sqlite for the local server's accounts and shared data.
