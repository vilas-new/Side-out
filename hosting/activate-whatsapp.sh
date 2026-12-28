#!/usr/bin/env bash
# Run separately when ready to publish to the configured Cloudflare account.
set -euo pipefail
cd "$(dirname "$0")"
wrangler=(npx --yes wrangler@4)
"${wrangler[@]}" whoami
echo 'This updates the sideout-live D1 database and publishes the Worker and web app.'
read -r -p 'Type sideout-live to deploy: ' name
[[ "$name" == sideout-live ]] || exit 1
"${wrangler[@]}" d1 execute sideout-live --remote --file=update.sql
"${wrangler[@]}" deploy
echo 'Enter the WhatsApp Business number, with country code, digits only (e.g. 91 followed by ten digits).'
"${wrangler[@]}" secret put WA_NUMBER
echo 'Enter the Meta phone number ID, which differs from the phone number.'
"${wrangler[@]}" secret put WA_PHONE_ID
echo 'Enter the Meta app secret.'
"${wrangler[@]}" secret put WA_APP_SECRET
echo 'Enter a long random webhook verification token. Save it for Meta.'
"${wrangler[@]}" secret put WA_VERIFY_TOKEN
echo 'Configure Meta with https://sideout-live.vilas-sideout.workers.dev/api/whatsapp and the same verify token. Subscribe to messages.'
