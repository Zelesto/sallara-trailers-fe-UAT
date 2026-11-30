# Trailers Driver

Expo Go companion app for driver clock-in/out, assigned trip start/end, incident
reporting, and proof-of-delivery photo uploads.

## Configure and run

1. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_BASE_URL` to the
   confirmed development backend URL, including `/api`.
2. From this directory, install dependencies with `npm install`.
3. Run `npx expo install --fix` to align native modules with the installed Expo SDK.
4. Start the preview with `npx expo start` and scan the QR code in Expo Go.

The app stores the authentication token in the device secure store and selects
the driver profile linked to the signed-in user. It does not allow choosing a
different driver's profile.
