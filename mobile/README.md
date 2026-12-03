# Trailers Driver

Expo app for drivers to view assigned trips, clock in and out, update trip
progress, report incidents, submit fuel slips and money requests, request leave,
view recent timesheets, and capture proof-of-delivery photos. Queued actions and
trip data are stored locally for offline use and synced when the device
reconnects.

Drivers must allow foreground location and obtain a GPS fix before signing in
or recording clock-in, breaks, and clock-out. Signing in does not clock a
driver in. A queued punch remains unconfirmed until it syncs; the clock screen
shows when its server status is unavailable.

Fuel slips synced from the app remain in the office notification list until
verified against the physical copy. POD photos remain queued on the device if
upload fails and can be verified during office debrief after upload. Earlier
PODs reported as uploaded without a stored document must be captured again.
Deploy the backend migration before the new mobile build; location support
requires a new native APK/IPA, not only an OTA update.

Backend migration V16 reconciles sequence counters with existing trip, load,
reference, POD, and expense numbers. Check for duplicate `(table_name, year)`
rows in the existing `sequence` table before deployment; duplicates cause the
migration to stop without deleting them. Stop older backend writers during the
migration and rollout so they cannot allocate numbers using the old logic.

## Configure and run

1. Copy `.env.example` to `.env` for local development. The example is set to the
   confirmed UAT API; keep `/api` at the end of the URL.
2. From this directory, run `npm ci`.
3. Run `npm run typecheck` and `npm test`.
4. Start a local preview with `npx expo start` and scan the QR code in Expo Go.

## Internal builds and updates

The app is linked to the team-owned EAS project. The `preview` profile builds an
internal Android APK and embeds the confirmed UAT API URL. Publish JavaScript
and asset updates to that preview channel with:

```powershell
npx eas-cli@latest update --channel preview --environment preview --platform android --message "Describe the update"
```

Use `ios` after the ad-hoc iOS build is available. Only publish after testing the
change. OTA updates do not replace native builds; changes to native dependencies
or permissions require a new APK/IPA. The `production` profile is not configured
for the UAT API. An Apple Developer account and registered device identifiers
are required for ad-hoc iOS distribution.

The authentication token is stored in the device secure store. The app resolves
the driver associated with the signed-in user and does not allow selecting a
different driver's profile. Pending money requests are submitted as requests
for review; the app does not issue payments.
