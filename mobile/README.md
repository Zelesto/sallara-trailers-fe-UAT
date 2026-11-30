# Trailers Driver

Expo app for drivers to view assigned trips, clock in and out, update trip
progress, report incidents, submit fuel slips and money requests, request leave,
view recent timesheets, and capture proof-of-delivery photos. Queued actions and
trip data are stored locally for offline use and synced when the device
reconnects.

## Configure and run

1. Copy `.env.example` to `.env` for local development. The example is set to the
   confirmed UAT API; keep `/api` at the end of the URL.
2. From this directory, run `npm ci`.
3. Run `npm run typecheck` and `npm test`.
4. Start a local preview with `npx expo start` and scan the QR code in Expo Go.

## Internal builds and updates

The EAS `preview` profile builds an Android APK and embeds the confirmed UAT API
URL. The `production` profile is intentionally not tied to that UAT endpoint.
Before building or publishing updates, link this app to the authorized EAS
project and configure its update URL. An Apple Developer account and registered
device identifiers are also required for ad-hoc iOS distribution.

The authentication token is stored in the device secure store. The app resolves
the driver associated with the signed-in user and does not allow selecting a
different driver's profile. Pending money requests are submitted as requests
for review; the app does not issue payments.
